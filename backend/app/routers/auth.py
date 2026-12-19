import re
import secrets
from fastapi import APIRouter, Cookie, Depends, HTTPException, Response, status
from sqlalchemy import column as sa_column, inspect as sa_inspect, or_, table as sa_table
from sqlalchemy.orm import Session, joinedload

from app.config import get_settings
from app.database import get_db
from app.microsoft_auth import (
    MS_STATE_COOKIE_NAME,
    build_microsoft_authorize_url,
    exchange_code_for_tokens,
    verify_id_token_claims,
    verify_state_cookie,
)
from app.models import User, UserPreference, UserRole, utcnow
from app.schemas import (
    AuthConfigResponse,
    AuthResponse,
    LoginRequest,
    MicrosoftCallbackRequest,
    PreferencesResponse,
    RegisterRequest,
    UserMe,
    VerifyAccountRequest,
)
from app.security import (
    create_access_token,
    ensure_user_preferences,
    generate_verification_code,
    get_current_user,
    hash_password,
    verify_password,
)

router = APIRouter(prefix="/api/auth", tags=["auth"])


_schema_0003_cache: dict[int, bool] = {}


def _has_0003_schema(db: Session) -> bool:
    bind = db.get_bind()
    key = id(bind)
    if key not in _schema_0003_cache:
        insp = sa_inspect(bind)
        user_cols = {c["name"] for c in insp.get_columns("users")}
        _schema_0003_cache[key] = (
            "microsoft_oid" in user_cols
            and "account_status" in user_cols
            and insp.has_table("user_roles")
        )
    return _schema_0003_cache[key]


def _get_user_role_names(db: Session, user_id: int) -> list[str]:
    if not _has_0003_schema(db):
        return ["STUDENT"]
    rows = (
        db.query(UserRole)
        .options(joinedload(UserRole.role))
        .filter(UserRole.user_id == user_id, UserRole.is_active.is_(True))
        .all()
    )
    names = [r.role.name for r in rows if r.role]
    return names if names else ["STUDENT"]


def _build_user_me(user: User, prefs: UserPreference, db: Session | None = None) -> UserMe:
    has_0003 = _has_0003_schema(db) if db is not None else False
    roles = _get_user_role_names(db, user.id) if has_0003 else ["STUDENT"]
    account_status = (getattr(user, "account_status", "active") or "active") if has_0003 else "active"
    microsoft_linked = bool(getattr(user, "microsoft_oid", None)) if has_0003 else False
    return UserMe(
        id=user.id,
        username=user.username,
        email=user.email,
        full_name=user.full_name,
        university=user.university,
        major=user.major,
        graduation_year=user.graduation_year,
        bio=user.bio,
        avatar_url=user.avatar_url or "",
        website_url=user.website_url or "",
        is_verified=user.is_verified,
        account_status=account_status,
        microsoft_linked=microsoft_linked,
        roles=roles,
        created_at=user.created_at,
        preferences=PreferencesResponse.model_validate(prefs),
    )


def _generate_unique_username(db: Session, email: str) -> str:
    local = re.sub(r"[^a-zA-Z0-9_]", "_", email.split("@")[0].lower()).strip("_")
    base = (local[:24] if len(local) >= 3 else f"student_{local}") or "student"
    candidate = base
    suffix = 1
    while db.query(User.id).filter(User.username == candidate).first() is not None:
        candidate = f"{base[:26]}_{suffix}"
        suffix += 1
    return candidate


@router.get("/config", response_model=AuthConfigResponse)
def auth_config():
    settings = get_settings()
    return AuthConfigResponse(
        microsoft_enabled=settings.microsoft_auth_configured,
        legacy_login_enabled=settings.allow_legacy_password_login,
        registration_enabled=settings.allow_public_registration,
    )


@router.get("/microsoft/login")
def microsoft_login(response: Response):
    settings = get_settings()
    authorize_url, state_cookie = build_microsoft_authorize_url(settings)
    response.set_cookie(
        key=MS_STATE_COOKIE_NAME,
        value=state_cookie,
        httponly=True,
        samesite="lax",
        max_age=600,
        path="/",
    )
    return {"authorize_url": authorize_url}


@router.post("/microsoft/callback", response_model=AuthResponse)
def microsoft_callback(
    payload: MicrosoftCallbackRequest,
    response: Response,
    db: Session = Depends(get_db),
    cc_ms_auth_state: str | None = Cookie(default=None),
):
    if not _has_0003_schema(db):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database migration 0003_rbac_microsoft_audit must be applied before Microsoft sign-in.",
        )
    settings = get_settings()
    state_data = verify_state_cookie(payload.state, cc_ms_auth_state, settings)
    tokens = exchange_code_for_tokens(payload.code, str(state_data["code_verifier"]), settings)
    identity = verify_id_token_claims(tokens["id_token"], str(state_data["nonce"]), settings)

    response.delete_cookie(key=MS_STATE_COOKIE_NAME, path="/")

    user = (
        db.query(User)
        .options(joinedload(User.preferences))
        .filter(User.microsoft_oid == identity["oid"])
        .first()
    )

    if user is None:
        by_email = (
            db.query(User)
            .options(joinedload(User.preferences))
            .filter(User.email == identity["email"])
            .first()
        )
        if by_email is not None:
            if by_email.microsoft_oid and by_email.microsoft_oid != identity["oid"]:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="This email is already linked to another Microsoft identity.",
                )
            by_email.microsoft_oid = identity["oid"]
            by_email.microsoft_tid = identity["tid"]
            by_email.is_verified = True
            user = by_email
        else:
            user = User(
                username=_generate_unique_username(db, identity["email"]),
                email=identity["email"],
                password_hash=hash_password(secrets.token_urlsafe(32)),
                full_name=identity["full_name"],
                university="The Apollo University",
                major="",
                graduation_year=None,
                bio="",
                microsoft_oid=identity["oid"],
                microsoft_tid=identity["tid"],
                account_status="active",
                is_verified=True,
                verification_code=None,
            )
            db.add(user)
            db.flush()

    acct_status = getattr(user, "account_status", "active") or "active"
    if acct_status == "suspended":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account has been suspended. Contact a university administrator.",
        )
    if acct_status == "deactivated":
        user.account_status = "active"

    user.last_login_at = utcnow()
    db.commit()
    db.refresh(user)

    prefs = user.preferences or ensure_user_preferences(db, user.id)
    token = create_access_token(user.id)
    return AuthResponse(
        access_token=token,
        user=_build_user_me(user, prefs, db),
        verification_code_hint=None,
    )


@router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    if not get_settings().allow_public_registration:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Public registration is disabled. Sign in with your Apollo University Microsoft account.",
        )
    email_norm = payload.email.strip().lower()
    existing = (
        db.query(User)
        .filter(or_(User.email == email_norm, User.username == payload.username))
        .first()
    )
    if existing:
        if existing.email == email_norm:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="An account with this email already exists",
            )
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This username is already taken",
        )

    if _has_0003_schema(db):
        user = User(
            username=payload.username,
            email=email_norm,
            password_hash=hash_password(payload.password),
            full_name=payload.full_name.strip(),
            university=payload.university.strip(),
            major=payload.major.strip(),
            graduation_year=payload.graduation_year,
            bio="",
            is_verified=True,
            verification_code=None,
        )
        db.add(user)
        db.flush()
    else:
        now_ts = utcnow()
        legacy_users = sa_table(
            "users",
            sa_column("username"),
            sa_column("email"),
            sa_column("password_hash"),
            sa_column("full_name"),
            sa_column("bio"),
            sa_column("avatar_url"),
            sa_column("website_url"),
            sa_column("university"),
            sa_column("major"),
            sa_column("graduation_year"),
            sa_column("is_verified"),
            sa_column("verification_code"),
            sa_column("created_at"),
            sa_column("updated_at"),
        )
        db.execute(
            legacy_users.insert().values(
                username=payload.username,
                email=email_norm,
                password_hash=hash_password(payload.password),
                full_name=payload.full_name.strip(),
                bio="",
                avatar_url="",
                website_url="",
                university=payload.university.strip(),
                major=payload.major.strip(),
                graduation_year=payload.graduation_year,
                is_verified=True,
                verification_code=None,
                created_at=now_ts,
                updated_at=now_ts,
            )
        )
        db.flush()
        user = db.query(User).filter(User.email == email_norm).first()

    prefs = UserPreference(
        user_id=user.id,
        accent_color="#D4AF37",
        theme_mode="light",
        onboarding_completed=True,
    )
    db.add(prefs)
    db.commit()
    db.refresh(user)
    db.refresh(prefs)

    token = create_access_token(user.id)
    return AuthResponse(
        access_token=token,
        user=_build_user_me(user, prefs),
        verification_code_hint=None,
    )


@router.post("/verify", response_model=UserMe)
def verify_account(
    payload: VerifyAccountRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    prefs = ensure_user_preferences(db, current_user.id)
    if current_user.is_verified:
        return _build_user_me(current_user, prefs)

    if not current_user.verification_code or payload.code.strip() != current_user.verification_code:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid verification code",
        )

    current_user.is_verified = True
    current_user.verification_code = None
    db.commit()
    db.refresh(current_user)
    return _build_user_me(current_user, prefs)


@router.post("/resend-verification")
def resend_verification(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if current_user.is_verified:
        return {"message": "Account already verified", "verification_code_hint": None}
    code = generate_verification_code()
    current_user.verification_code = code
    db.commit()
    return {
        "message": "Verification code regenerated",
        "verification_code_hint": code,
    }


@router.post("/login", response_model=AuthResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    if not get_settings().allow_legacy_password_login:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Password login is disabled. Sign in with your Apollo University Microsoft account.",
        )
    ident = payload.identifier.strip().lower()
    user = (
        db.query(User)
        .options(joinedload(User.preferences))
        .filter(or_(User.email == ident, User.username == ident))
        .first()
    )
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email/username or password",
        )

    if _has_0003_schema(db):
        acct_status = getattr(user, "account_status", "active") or "active"
        if acct_status == "suspended":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Your account has been suspended. Contact a university administrator.",
            )
        if acct_status == "deactivated":
            user.account_status = "active"
        user.last_login_at = utcnow()
    if not user.is_verified:
        user.is_verified = True
        user.verification_code = None
    db.commit()
    db.refresh(user)

    prefs = user.preferences or ensure_user_preferences(db, user.id)
    token = create_access_token(user.id)
    return AuthResponse(
        access_token=token,
        user=_build_user_me(user, prefs, db),
        verification_code_hint=None,
    )


@router.get("/me", response_model=UserMe)
def get_me(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    prefs = ensure_user_preferences(db, current_user.id)
    return _build_user_me(current_user, prefs, db)


@router.post("/logout")
def logout(current_user: User = Depends(get_current_user)):
    # Stateless JWT: client clears token; endpoint confirms clean logout
    return {"message": "Logged out successfully"}
