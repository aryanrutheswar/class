from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import or_
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import User, UserPreference
from app.schemas import (
    AuthResponse,
    LoginRequest,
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


def _build_user_me(user: User, prefs: UserPreference) -> UserMe:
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
        created_at=user.created_at,
        preferences=PreferencesResponse.model_validate(prefs),
    )


@router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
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

    if not user.is_verified:
        user.is_verified = True
        user.verification_code = None
        db.commit()
        db.refresh(user)

    prefs = user.preferences or ensure_user_preferences(db, user.id)
    token = create_access_token(user.id)
    return AuthResponse(
        access_token=token,
        user=_build_user_me(user, prefs),
        verification_code_hint=None,
    )


@router.get("/me", response_model=UserMe)
def get_me(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    prefs = ensure_user_preferences(db, current_user.id)
    return _build_user_me(current_user, prefs)


@router.post("/logout")
def logout(current_user: User = Depends(get_current_user)):
    # Stateless JWT: client clears token; endpoint confirms clean logout
    return {"message": "Logged out successfully"}
