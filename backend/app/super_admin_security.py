import hashlib
import hmac
import json
import secrets
from datetime import timedelta
from typing import Any, Optional

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError
from fastapi import Depends, HTTPException, Request, Response, status
from sqlalchemy.orm import Session

from app.config import Settings, get_settings
from app.database import get_db
from app.models import (
    AdminActivityLog,
    SecurityAuditLog,
    SuperAdminLoginAttempt,
    SuperAdminSession,
    utcnow,
)

_argon2_hasher = PasswordHasher(time_cost=3, memory_cost=65536, parallelism=4)

# Pre-computed dummy hash so unknown-email login attempts still perform Argon2id verification work
_DUMMY_ARGON2_HASH = _argon2_hasher.hash("dummy-timing-shield-never-used-as-a-password-2026!")


def hash_super_admin_password(plain_password: str) -> str:
    return _argon2_hasher.hash(plain_password)


def verify_super_admin_password(plain_password: str, stored_hash: str) -> bool:
    if not stored_hash or not stored_hash.startswith("$argon2id$"):
        return False
    try:
        return bool(_argon2_hasher.verify(stored_hash, plain_password))
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def sha256_hex(raw: str) -> str:
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def get_client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for", "").strip()
    if forwarded:
        return forwarded.split(",")[0].strip()[:64]
    if request.client and request.client.host:
        return request.client.host[:64]
    return "unknown"


def get_user_agent(request: Request) -> str:
    return (request.headers.get("user-agent") or "")[:255]


def _make_attempt_key(prefix: str, value: str) -> str:
    return sha256_hex(f"{prefix}:{value.strip().lower()}")


def is_cookie_secure(request: Request, settings: Settings) -> bool:
    if settings.super_admin_cookie_secure is not None:
        return settings.super_admin_cookie_secure
    proto = (request.headers.get("x-forwarded-proto") or request.url.scheme or "").lower()
    if proto == "https":
        return True
    host = (request.url.hostname or "").lower()
    if host in ("127.0.0.1", "localhost"):
        return False
    return True


def record_security_event(
    db: Session,
    event_type: str,
    *,
    actor_type: str = "anonymous",
    actor_id: Optional[int] = None,
    actor_email: Optional[str] = None,
    target_type: str = "",
    target_id: Optional[str] = None,
    metadata: Optional[dict[str, Any]] = None,
    request: Optional[Request] = None,
) -> None:
    # Ensure no sensitive keys ever end up in audit logs
    safe_meta: dict[str, Any] = {}
    for k, v in (metadata or {}).items():
        if any(s in k.lower() for s in ("password", "secret", "hash", "token", "cookie")):
            continue
        safe_meta[k] = v

    db.add(
        SecurityAuditLog(
            event_type=event_type[:64],
            actor_type=actor_type[:24],
            actor_id=actor_id,
            actor_email=actor_email[:255] if actor_email else None,
            target_type=target_type[:40],
            target_id=str(target_id)[:64] if target_id is not None else None,
            metadata_json=json.dumps(safe_meta, default=str),
            ip_address=get_client_ip(request) if request else None,
            user_agent=get_user_agent(request) if request else None,
        )
    )
    db.commit()


def record_admin_activity(
    db: Session,
    action: str,
    *,
    target_type: str = "",
    target_id: Optional[str] = None,
    metadata: Optional[dict[str, Any]] = None,
    request: Optional[Request] = None,
) -> None:
    safe_meta: dict[str, Any] = {}
    for k, v in (metadata or {}).items():
        if any(s in k.lower() for s in ("password", "secret", "hash", "token", "cookie")):
            continue
        safe_meta[k] = v

    db.add(
        AdminActivityLog(
            actor_id=None,
            action=action[:64],
            target_type=target_type[:40],
            target_id=str(target_id)[:64] if target_id is not None else None,
            metadata_json=json.dumps(safe_meta, default=str),
            ip_address=get_client_ip(request) if request else None,
            user_agent=get_user_agent(request) if request else None,
        )
    )
    db.commit()


def check_login_lockout(db: Session, ip: str, email: str, settings: Settings) -> Optional[int]:
    now = utcnow()
    keys = [_make_attempt_key("ip", ip), _make_attempt_key("email", email)]
    rows = (
        db.query(SuperAdminLoginAttempt)
        .filter(SuperAdminLoginAttempt.attempt_key.in_(keys))
        .all()
    )
    max_remaining = 0
    for row in rows:
        if row.locked_until and row.locked_until > now:
            remaining = int((row.locked_until - now).total_seconds()) + 1
            if remaining > max_remaining:
                max_remaining = remaining
    return max_remaining if max_remaining > 0 else None


def record_failed_login(db: Session, ip: str, email: str, settings: Settings) -> bool:
    now = utcnow()
    window = timedelta(minutes=settings.super_admin_lockout_minutes)
    locked_now = False
    for prefix, value in (("ip", ip), ("email", email)):
        key = _make_attempt_key(prefix, value)
        row = (
            db.query(SuperAdminLoginAttempt)
            .filter(SuperAdminLoginAttempt.attempt_key == key)
            .first()
        )
        if row is None:
            row = SuperAdminLoginAttempt(
                attempt_key=key,
                failed_attempts=1,
                window_started_at=now,
                locked_until=None,
                updated_at=now,
            )
            db.add(row)
        else:
            if row.window_started_at + window < now:
                row.failed_attempts = 1
                row.window_started_at = now
                row.locked_until = None
            else:
                row.failed_attempts += 1
            row.updated_at = now
        if row.failed_attempts >= settings.super_admin_max_failed_attempts:
            row.locked_until = now + window
            locked_now = True
    db.commit()
    return locked_now


def clear_login_attempts(db: Session, ip: str, email: str) -> None:
    keys = [_make_attempt_key("ip", ip), _make_attempt_key("email", email)]
    db.query(SuperAdminLoginAttempt).filter(
        SuperAdminLoginAttempt.attempt_key.in_(keys)
    ).delete(synchronize_session=False)
    db.commit()


def validate_origin(request: Request, settings: Settings) -> None:
    origin = (request.headers.get("origin") or "").strip().rstrip("/")
    if not origin:
        referer = (request.headers.get("referer") or "").strip()
        if referer:
            parts = referer.split("/", 3)
            if len(parts) >= 3:
                origin = f"{parts[0]}//{parts[2]}".rstrip("/")
    if not origin:
        return
    allowed = {o.rstrip("/").lower() for o in settings.cors_origin_list}
    # Also allow same-origin host
    host = (request.headers.get("host") or "").strip().lower()
    if host:
        allowed.add(f"http://{host}")
        allowed.add(f"https://{host}")
    if origin.lower() not in allowed:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Cross-origin request rejected",
        )


def verify_super_admin_credentials(email: str, password: str, settings: Settings) -> bool:
    expected_email = settings.super_admin_email.strip().lower()
    provided_email = email.strip().lower()
    email_match = hmac.compare_digest(provided_email.encode("utf-8"), expected_email.encode("utf-8"))
    if not email_match:
        # Still run Argon2id verification against dummy hash to reduce timing side-channel
        verify_super_admin_password(password, _DUMMY_ARGON2_HASH)
        return False
    return verify_super_admin_password(password, settings.super_admin_password_hash.strip())


def issue_super_admin_session(
    db: Session,
    response: Response,
    request: Request,
    admin_email: str,
    settings: Settings,
) -> SuperAdminSession:
    raw_token = secrets.token_urlsafe(48)
    raw_csrf = secrets.token_urlsafe(32)
    now = utcnow()
    expires_at = now + timedelta(minutes=settings.super_admin_session_ttl_minutes)

    session = SuperAdminSession(
        token_hash=sha256_hex(raw_token),
        csrf_token_hash=sha256_hex(raw_csrf),
        admin_email=admin_email.strip().lower(),
        ip_address=get_client_ip(request),
        user_agent=get_user_agent(request),
        created_at=now,
        last_seen_at=now,
        expires_at=expires_at,
    )
    db.add(session)
    db.commit()
    db.refresh(session)

    secure_flag = is_cookie_secure(request, settings)
    max_age = settings.super_admin_session_ttl_minutes * 60

    response.set_cookie(
        key=settings.super_admin_cookie_name,
        value=raw_token,
        httponly=True,
        secure=secure_flag,
        samesite="strict",
        max_age=max_age,
        path="/api/super-admin",
    )
    response.set_cookie(
        key=settings.super_admin_csrf_cookie_name,
        value=raw_csrf,
        httponly=False,
        secure=secure_flag,
        samesite="strict",
        max_age=max_age,
        path="/",
    )
    return session


def clear_super_admin_cookies(response: Response, request: Request, settings: Settings) -> None:
    secure_flag = is_cookie_secure(request, settings)
    response.delete_cookie(
        key=settings.super_admin_cookie_name,
        path="/api/super-admin",
        secure=secure_flag,
        httponly=True,
        samesite="strict",
    )
    response.delete_cookie(
        key=settings.super_admin_csrf_cookie_name,
        path="/",
        secure=secure_flag,
        httponly=False,
        samesite="strict",
    )


def require_super_admin(
    request: Request,
    db: Session = Depends(get_db),
) -> SuperAdminSession:
    settings = get_settings()
    if not settings.super_admin_configured:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Not found",
        )

    raw_token = request.cookies.get(settings.super_admin_cookie_name, "")
    if not raw_token:
        # Distinguish a normal user trying to hit Super Admin routes with a Bearer token
        auth_header = request.headers.get("authorization", "")
        if auth_header.lower().startswith("bearer "):
            record_security_event(
                db,
                "unauthorized_admin_access",
                actor_type="user",
                target_type="endpoint",
                target_id=request.url.path,
                metadata={"method": request.method, "reason": "bearer_token_not_allowed"},
                request=request,
            )
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Super Admin session required",
            )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Super Admin authentication required",
        )

    now = utcnow()
    session = (
        db.query(SuperAdminSession)
        .filter(
            SuperAdminSession.token_hash == sha256_hex(raw_token),
            SuperAdminSession.revoked_at.is_(None),
            SuperAdminSession.expires_at > now,
        )
        .first()
    )
    if not session:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Super Admin session expired or invalid",
        )

    # Enforce Origin + double-submit CSRF token on state-changing requests
    if request.method in ("POST", "PUT", "PATCH", "DELETE"):
        validate_origin(request, settings)
        csrf_header = request.headers.get("x-csrf-token", "")
        csrf_cookie = request.cookies.get(settings.super_admin_csrf_cookie_name, "")
        if (
            not csrf_header
            or not csrf_cookie
            or not hmac.compare_digest(csrf_header, csrf_cookie)
            or not hmac.compare_digest(sha256_hex(csrf_header), session.csrf_token_hash)
        ):
            record_security_event(
                db,
                "csrf_validation_failed",
                actor_type="super_admin",
                actor_email=session.admin_email,
                target_type="endpoint",
                target_id=request.url.path,
                metadata={"method": request.method},
                request=request,
            )
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Invalid or missing CSRF token",
            )

    session.last_seen_at = now
    db.commit()
    return session
