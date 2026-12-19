from datetime import datetime, timedelta, timezone
from typing import Optional
import secrets

import bcrypt
import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy import inspect as sa_inspect
from sqlalchemy.orm import Session, joinedload

from app.config import get_settings
from app.database import get_db
from app.models import User, UserPreference

settings = get_settings()
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login")


def hash_password(password: str) -> str:
    salt = bcrypt.gensalt(rounds=12)
    return bcrypt.hashpw(password.encode("utf-8"), salt).decode("utf-8")


def verify_password(plain_password: str, password_hash: str) -> bool:
    try:
        return bcrypt.checkpw(
            plain_password.encode("utf-8"), password_hash.encode("utf-8")
        )
    except ValueError:
        return False


def generate_verification_code() -> str:
    return f"{secrets.randbelow(900000) + 100000}"


def create_access_token(user_id: int) -> str:
    now = datetime.now(timezone.utc)
    expire = now + timedelta(minutes=settings.access_token_expire_minutes)
    payload = {
        "sub": str(user_id),
        "iat": int(now.timestamp()),
        "exp": int(expire.timestamp()),
    }
    return jwt.encode(payload, settings.secret_key, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str) -> Optional[int]:
    try:
        payload = jwt.decode(
            token, settings.secret_key, algorithms=[settings.jwt_algorithm]
        )
        sub = payload.get("sub")
        return int(sub) if sub is not None else None
    except (jwt.PyJWTError, ValueError):
        return None


def ensure_user_preferences(db: Session, user_id: int) -> UserPreference:
    prefs = (
        db.query(UserPreference)
        .filter(UserPreference.user_id == user_id)
        .first()
    )
    if prefs is None:
        prefs = UserPreference(
            user_id=user_id,
            accent_color="#D4AF37",
            theme_mode="light",
            onboarding_completed=True,
        )
        db.add(prefs)
        db.commit()
        db.refresh(prefs)
    return prefs


_account_status_col_cache: dict[int, bool] = {}


def has_account_status_column(db: Session) -> bool:
    bind = db.get_bind()
    key = id(bind)
    if key not in _account_status_col_cache:
        user_cols = {c["name"] for c in sa_inspect(bind).get_columns("users")}
        _account_status_col_cache[key] = "account_status" in user_cols
    return _account_status_col_cache[key]


def get_current_user(
    token: str = Depends(oauth2_scheme), db: Session = Depends(get_db)
) -> User:
    credentials_exc = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    user_id = decode_access_token(token)
    if user_id is None:
        raise credentials_exc

    user = (
        db.query(User)
        .options(joinedload(User.preferences))
        .filter(User.id == user_id)
        .first()
    )
    if user is None:
        raise credentials_exc
    if has_account_status_column(db):
        acct_status = getattr(user, "account_status", "active") or "active"
        if acct_status == "deactivated":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Your account is deactivated. Log in again to reactivate it.",
            )
        if acct_status == "suspended":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Your account has been suspended. Contact a university administrator.",
            )
    if user.preferences is None:
        user.preferences = ensure_user_preferences(db, user.id)
    return user


def get_verified_user(current_user: User = Depends(get_current_user)) -> User:
    if not current_user.is_verified:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account email verification required",
        )
    return current_user
