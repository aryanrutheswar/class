import json
import re
from typing import Any, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import func, or_
from sqlalchemy.orm import Session, joinedload

from app.config import get_settings
from app.database import get_db
from app.models import (
    AdminActivityLog,
    InternalCategory,
    Permission,
    Role,
    RolePermission,
    SecurityAuditLog,
    SuperAdminSession,
    SystemConfig,
    User,
    UserRole,
    utcnow,
)
from app.super_admin_security import (
    check_login_lockout,
    clear_login_attempts,
    clear_super_admin_cookies,
    get_client_ip,
    issue_super_admin_session,
    record_admin_activity,
    record_failed_login,
    record_security_event,
    require_super_admin,
    validate_origin,
    verify_super_admin_credentials,
)

router = APIRouter(prefix="/api/super-admin", tags=["super-admin"])

_SLUG_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{1,62}$")
_PERM_RE = re.compile(r"^[a-z][a-z0-9_.:-]{1,62}$")
_CFG_KEY_RE = re.compile(r"^[a-z][a-z0-9_.-]{1,98}$")
_MASKED_VALUE = "••••••••"


# ---------- Schemas ----------

class SuperAdminLoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=256)


class UserAdminUpdateRequest(BaseModel):
    account_status: Optional[str] = Field(default=None, pattern="^(active|suspended|deactivated)$")
    is_verified: Optional[bool] = None


class RoleCreateRequest(BaseModel):
    name: str = Field(min_length=2, max_length=32)
    hierarchy_level: int = Field(default=10, ge=1, le=100)
    description: str = Field(default="", max_length=255)


class RoleUpdateRequest(BaseModel):
    hierarchy_level: Optional[int] = Field(default=None, ge=1, le=100)
    description: Optional[str] = Field(default=None, max_length=255)


class RoleAssignRequest(BaseModel):
    role_id: int = Field(ge=1)


class PermissionCreateRequest(BaseModel):
    code: str = Field(min_length=2, max_length=64)
    description: str = Field(default="", max_length=255)


class RolePermissionAttachRequest(BaseModel):
    permission_id: int = Field(ge=1)


class InternalCategoryRequest(BaseModel):
    slug: str = Field(min_length=2, max_length=64)
    name: str = Field(min_length=2, max_length=120)
    description: str = Field(default="", max_length=255)
    is_active: bool = True


class SystemConfigUpsertRequest(BaseModel):
    config_key: str = Field(min_length=2, max_length=100)
    value: Any = None
    description: str = Field(default="", max_length=255)
    is_sensitive: bool = False


# ---------- Auth ----------

@router.post("/auth/login")
def super_admin_login(
    payload: SuperAdminLoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    settings = get_settings()
    if not settings.super_admin_configured:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not found")

    validate_origin(request, settings)

    ip = get_client_ip(request)
    email_norm = payload.email.strip().lower()

    retry_after = check_login_lockout(db, ip, email_norm, settings)
    if retry_after is not None:
        record_security_event(
            db,
            "super_admin_login_blocked",
            actor_type="anonymous",
            actor_email=email_norm,
            metadata={"retry_after_seconds": retry_after},
            request=request,
        )
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Too many failed attempts. Try again in {retry_after} seconds.",
            headers={"Retry-After": str(retry_after)},
        )

    if not verify_super_admin_credentials(email_norm, payload.password, settings):
        locked_now = record_failed_login(db, ip, email_norm, settings)
        record_security_event(
            db,
            "super_admin_lockout" if locked_now else "super_admin_login_failed",
            actor_type="anonymous",
            actor_email=email_norm,
            metadata={"locked": locked_now},
            request=request,
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid credentials",
        )

    clear_login_attempts(db, ip, email_norm)
    session = issue_super_admin_session(db, response, request, email_norm, settings)
    record_security_event(
        db,
        "super_admin_login_success",
        actor_type="super_admin",
        actor_email=session.admin_email,
        target_type="session",
        target_id=str(session.id),
        request=request,
    )
    return {
        "authenticated": True,
        "email": session.admin_email,
        "expires_at": session.expires_at.isoformat(),
    }


@router.get("/auth/me")
def super_admin_me(session: SuperAdminSession = Depends(require_super_admin)):
    return {
        "authenticated": True,
        "email": session.admin_email,
        "expires_at": session.expires_at.isoformat(),
        "last_seen_at": session.last_seen_at.isoformat(),
    }


@router.post("/auth/logout")
def super_admin_logout(
    request: Request,
    response: Response,
    session: SuperAdminSession = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    settings = get_settings()
    session.revoked_at = utcnow()
    db.commit()
    clear_super_admin_cookies(response, request, settings)
    record_security_event(
        db,
        "super_admin_logout",
        actor_type="super_admin",
        actor_email=session.admin_email,
        target_type="session",
        target_id=str(session.id),
        request=request,
    )
    return {"authenticated": False}


# ---------- Overview ----------

@router.get("/overview")
def super_admin_overview(
    _session: SuperAdminSession = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    return {
        "users_count": db.query(func.count(User.id)).scalar() or 0,
        "roles_count": db.query(func.count(Role.id)).scalar() or 0,
        "permissions_count": db.query(func.count(Permission.id)).scalar() or 0,
        "internal_categories_count": db.query(func.count(InternalCategory.id)).scalar() or 0,
        "system_configs_count": db.query(func.count(SystemConfig.id)).scalar() or 0,
        "admin_logs_count": db.query(func.count(AdminActivityLog.id)).scalar() or 0,
        "security_logs_count": db.query(func.count(SecurityAuditLog.id)).scalar() or 0,
    }


# ---------- Users ----------

@router.get("/users")
def list_admin_users(
    q: Optional[str] = Query(default=None, max_length=100),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    _session: SuperAdminSession = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    query = db.query(User).options(joinedload(User.user_roles).joinedload(UserRole.role))
    if q and q.strip():
        like = f"%{q.strip()}%"
        query = query.filter(
            or_(
                User.username.ilike(like),
                User.email.ilike(like),
                User.full_name.ilike(like),
            )
        )
    total = query.count()
    rows = query.order_by(User.id.desc()).offset(offset).limit(limit).all()
    items = []
    for u in rows:
        active_roles = [
            {"id": ur.role.id, "name": ur.role.name}
            for ur in (u.user_roles or [])
            if ur.is_active and ur.role
        ]
        items.append(
            {
                "id": u.id,
                "username": u.username,
                "email": u.email,
                "full_name": u.full_name,
                "university": u.university,
                "major": u.major,
                "is_verified": bool(u.is_verified),
                "account_status": getattr(u, "account_status", "active") or "active",
                "roles": active_roles,
                "created_at": u.created_at.isoformat() if u.created_at else None,
            }
        )
    return {"total": total, "items": items}


@router.patch("/users/{user_id}")
def update_admin_user(
    user_id: int,
    payload: UserAdminUpdateRequest,
    request: Request,
    session: SuperAdminSession = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    changes: dict[str, Any] = {}
    if payload.account_status is not None:
        user.account_status = payload.account_status
        changes["account_status"] = payload.account_status
    if payload.is_verified is not None:
        user.is_verified = payload.is_verified
        changes["is_verified"] = payload.is_verified
    db.commit()

    record_admin_activity(
        db,
        "user_updated",
        target_type="user",
        target_id=str(user_id),
        metadata={"changes": changes, "by": session.admin_email},
        request=request,
    )
    record_security_event(
        db,
        "user_status_changed",
        actor_type="super_admin",
        actor_email=session.admin_email,
        target_type="user",
        target_id=str(user_id),
        metadata=changes,
        request=request,
    )
    return {
        "id": user.id,
        "username": user.username,
        "account_status": getattr(user, "account_status", "active") or "active",
        "is_verified": bool(user.is_verified),
    }


# ---------- Roles ----------

@router.get("/roles")
def list_roles(
    _session: SuperAdminSession = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    roles = (
        db.query(Role)
        .options(joinedload(Role.role_permissions).joinedload(RolePermission.permission))
        .order_by(Role.hierarchy_level.desc(), Role.id.asc())
        .all()
    )
    return [
        {
            "id": r.id,
            "name": r.name,
            "hierarchy_level": r.hierarchy_level,
            "description": r.description,
            "permissions": [
                {"id": rp.permission.id, "code": rp.permission.code}
                for rp in (r.role_permissions or [])
                if rp.permission
            ],
        }
        for r in roles
    ]


@router.post("/roles", status_code=status.HTTP_201_CREATED)
def create_role(
    payload: RoleCreateRequest,
    request: Request,
    session: SuperAdminSession = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    name_upper = payload.name.strip().upper().replace(" ", "_")
    if db.query(Role.id).filter(Role.name == name_upper).first():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Role already exists")

    role = Role(
        name=name_upper,
        hierarchy_level=payload.hierarchy_level,
        description=payload.description.strip(),
    )
    db.add(role)
    db.commit()
    db.refresh(role)
    record_admin_activity(
        db,
        "role_created",
        target_type="role",
        target_id=str(role.id),
        metadata={"name": role.name, "by": session.admin_email},
        request=request,
    )
    return {
        "id": role.id,
        "name": role.name,
        "hierarchy_level": role.hierarchy_level,
        "description": role.description,
        "permissions": [],
    }


@router.put("/roles/{role_id}")
def update_role(
    role_id: int,
    payload: RoleUpdateRequest,
    request: Request,
    session: SuperAdminSession = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    role = db.query(Role).filter(Role.id == role_id).first()
    if not role:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Role not found")
    if payload.hierarchy_level is not None:
        role.hierarchy_level = payload.hierarchy_level
    if payload.description is not None:
        role.description = payload.description.strip()
    db.commit()
    record_admin_activity(
        db,
        "role_updated",
        target_type="role",
        target_id=str(role.id),
        metadata={"name": role.name, "by": session.admin_email},
        request=request,
    )
    return {
        "id": role.id,
        "name": role.name,
        "hierarchy_level": role.hierarchy_level,
        "description": role.description,
    }


@router.delete("/roles/{role_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_role(
    role_id: int,
    request: Request,
    session: SuperAdminSession = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    role = db.query(Role).filter(Role.id == role_id).first()
    if not role:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Role not found")
    if role.name in ("STUDENT", "TEACHER"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Core STUDENT and TEACHER roles cannot be deleted",
        )
    name = role.name
    db.delete(role)
    db.commit()
    record_admin_activity(
        db,
        "role_deleted",
        target_type="role",
        target_id=str(role_id),
        metadata={"name": name, "by": session.admin_email},
        request=request,
    )


@router.post("/users/{user_id}/roles")
def assign_user_role(
    user_id: int,
    payload: RoleAssignRequest,
    request: Request,
    session: SuperAdminSession = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    if not db.query(User.id).filter(User.id == user_id).first():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    role = db.query(Role).filter(Role.id == payload.role_id).first()
    if not role:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Role not found")

    existing = (
        db.query(UserRole)
        .filter(UserRole.user_id == user_id, UserRole.role_id == role.id)
        .first()
    )
    if existing:
        existing.is_active = True
        existing.revoked_at = None
    else:
        db.add(UserRole(user_id=user_id, role_id=role.id, is_active=True))
    db.commit()
    record_security_event(
        db,
        "role_assigned",
        actor_type="super_admin",
        actor_email=session.admin_email,
        target_type="user",
        target_id=str(user_id),
        metadata={"role_id": role.id, "role_name": role.name},
        request=request,
    )
    return {"assigned": True, "user_id": user_id, "role_id": role.id, "role_name": role.name}


@router.delete("/users/{user_id}/roles/{role_id}")
def revoke_user_role(
    user_id: int,
    role_id: int,
    request: Request,
    session: SuperAdminSession = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    ur = (
        db.query(UserRole)
        .filter(
            UserRole.user_id == user_id,
            UserRole.role_id == role_id,
            UserRole.is_active.is_(True),
        )
        .first()
    )
    if not ur:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Active role assignment not found")
    ur.is_active = False
    ur.revoked_at = utcnow()
    db.commit()
    record_security_event(
        db,
        "role_revoked",
        actor_type="super_admin",
        actor_email=session.admin_email,
        target_type="user",
        target_id=str(user_id),
        metadata={"role_id": role_id},
        request=request,
    )
    return {"revoked": True, "user_id": user_id, "role_id": role_id}


# ---------- Permissions ----------

@router.get("/permissions")
def list_permissions(
    _session: SuperAdminSession = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    rows = db.query(Permission).order_by(Permission.code.asc()).all()
    return [{"id": p.id, "code": p.code, "description": p.description} for p in rows]


@router.post("/permissions", status_code=status.HTTP_201_CREATED)
def create_permission(
    payload: PermissionCreateRequest,
    request: Request,
    session: SuperAdminSession = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    code = payload.code.strip().lower()
    if not _PERM_RE.match(code):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid permission code format")
    if db.query(Permission.id).filter(Permission.code == code).first():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Permission already exists")

    perm = Permission(code=code, description=payload.description.strip())
    db.add(perm)
    db.commit()
    db.refresh(perm)
    record_admin_activity(
        db,
        "permission_created",
        target_type="permission",
        target_id=str(perm.id),
        metadata={"code": perm.code, "by": session.admin_email},
        request=request,
    )
    return {"id": perm.id, "code": perm.code, "description": perm.description}


@router.delete("/permissions/{permission_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_permission(
    permission_id: int,
    request: Request,
    session: SuperAdminSession = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    perm = db.query(Permission).filter(Permission.id == permission_id).first()
    if not perm:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Permission not found")
    code = perm.code
    db.delete(perm)
    db.commit()
    record_admin_activity(
        db,
        "permission_deleted",
        target_type="permission",
        target_id=str(permission_id),
        metadata={"code": code, "by": session.admin_email},
        request=request,
    )


@router.post("/roles/{role_id}/permissions")
def attach_role_permission(
    role_id: int,
    payload: RolePermissionAttachRequest,
    request: Request,
    session: SuperAdminSession = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    if not db.query(Role.id).filter(Role.id == role_id).first():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Role not found")
    if not db.query(Permission.id).filter(Permission.id == payload.permission_id).first():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Permission not found")
    exists = (
        db.query(RolePermission.id)
        .filter(
            RolePermission.role_id == role_id,
            RolePermission.permission_id == payload.permission_id,
        )
        .first()
    )
    if not exists:
        db.add(RolePermission(role_id=role_id, permission_id=payload.permission_id))
        db.commit()
    record_security_event(
        db,
        "role_permission_attached",
        actor_type="super_admin",
        actor_email=session.admin_email,
        target_type="role",
        target_id=str(role_id),
        metadata={"permission_id": payload.permission_id},
        request=request,
    )
    return {"attached": True}


@router.delete("/roles/{role_id}/permissions/{permission_id}")
def detach_role_permission(
    role_id: int,
    permission_id: int,
    request: Request,
    session: SuperAdminSession = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    rp = (
        db.query(RolePermission)
        .filter(
            RolePermission.role_id == role_id,
            RolePermission.permission_id == permission_id,
        )
        .first()
    )
    if not rp:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Mapping not found")
    db.delete(rp)
    db.commit()
    record_security_event(
        db,
        "role_permission_detached",
        actor_type="super_admin",
        actor_email=session.admin_email,
        target_type="role",
        target_id=str(role_id),
        metadata={"permission_id": permission_id},
        request=request,
    )
    return {"detached": True}


# ---------- Internal Categories ----------

@router.get("/internal-categories")
def list_internal_categories(
    _session: SuperAdminSession = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    rows = db.query(InternalCategory).order_by(InternalCategory.name.asc()).all()
    return [
        {
            "id": c.id,
            "slug": c.slug,
            "name": c.name,
            "description": c.description,
            "is_active": bool(c.is_active),
            "created_by_email": c.created_by_email,
            "updated_at": c.updated_at.isoformat() if c.updated_at else None,
        }
        for c in rows
    ]


@router.post("/internal-categories", status_code=status.HTTP_201_CREATED)
def create_internal_category(
    payload: InternalCategoryRequest,
    request: Request,
    session: SuperAdminSession = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    slug = payload.slug.strip().lower()
    if not _SLUG_RE.match(slug):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid slug format")
    if db.query(InternalCategory.id).filter(
        or_(InternalCategory.slug == slug, InternalCategory.name == payload.name.strip())
    ).first():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Category already exists")
    cat = InternalCategory(
        slug=slug,
        name=payload.name.strip(),
        description=payload.description.strip(),
        is_active=payload.is_active,
        created_by_email=session.admin_email,
    )
    db.add(cat)
    db.commit()
    db.refresh(cat)
    record_admin_activity(
        db,
        "internal_category_created",
        target_type="internal_category",
        target_id=str(cat.id),
        metadata={"slug": cat.slug, "by": session.admin_email},
        request=request,
    )
    return {
        "id": cat.id,
        "slug": cat.slug,
        "name": cat.name,
        "description": cat.description,
        "is_active": bool(cat.is_active),
    }


@router.put("/internal-categories/{cat_id}")
def update_internal_category(
    cat_id: int,
    payload: InternalCategoryRequest,
    request: Request,
    session: SuperAdminSession = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    cat = db.query(InternalCategory).filter(InternalCategory.id == cat_id).first()
    if not cat:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Category not found")
    slug = payload.slug.strip().lower()
    if not _SLUG_RE.match(slug):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid slug format")
    cat.slug = slug
    cat.name = payload.name.strip()
    cat.description = payload.description.strip()
    cat.is_active = payload.is_active
    db.commit()
    record_admin_activity(
        db,
        "internal_category_updated",
        target_type="internal_category",
        target_id=str(cat.id),
        metadata={"slug": cat.slug, "by": session.admin_email},
        request=request,
    )
    return {
        "id": cat.id,
        "slug": cat.slug,
        "name": cat.name,
        "description": cat.description,
        "is_active": bool(cat.is_active),
    }


@router.delete("/internal-categories/{cat_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_internal_category(
    cat_id: int,
    request: Request,
    session: SuperAdminSession = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    cat = db.query(InternalCategory).filter(InternalCategory.id == cat_id).first()
    if not cat:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Category not found")
    slug = cat.slug
    db.delete(cat)
    db.commit()
    record_admin_activity(
        db,
        "internal_category_deleted",
        target_type="internal_category",
        target_id=str(cat_id),
        metadata={"slug": slug, "by": session.admin_email},
        request=request,
    )


# ---------- System Config ----------

@router.get("/system-configs")
def list_system_configs(
    _session: SuperAdminSession = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    rows = db.query(SystemConfig).order_by(SystemConfig.config_key.asc()).all()
    items = []
    for cfg in rows:
        if cfg.is_sensitive:
            val: Any = _MASKED_VALUE
        else:
            try:
                val = json.loads(cfg.value_json)
            except (TypeError, ValueError):
                val = cfg.value_json
        items.append(
            {
                "id": cfg.id,
                "config_key": cfg.config_key,
                "value": val,
                "description": cfg.description,
                "is_sensitive": bool(cfg.is_sensitive),
                "updated_by_email": cfg.updated_by_email,
                "updated_at": cfg.updated_at.isoformat() if cfg.updated_at else None,
            }
        )
    return items


@router.put("/system-configs")
def upsert_system_config(
    payload: SystemConfigUpsertRequest,
    request: Request,
    session: SuperAdminSession = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    key = payload.config_key.strip().lower()
    if not _CFG_KEY_RE.match(key):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid config key")

    cfg = db.query(SystemConfig).filter(SystemConfig.config_key == key).first()
    if cfg:
        if not (payload.is_sensitive and payload.value == _MASKED_VALUE):
            cfg.value_json = json.dumps(payload.value)
        cfg.description = payload.description.strip()
        cfg.is_sensitive = payload.is_sensitive
        cfg.updated_by_email = session.admin_email
    else:
        cfg = SystemConfig(
            config_key=key,
            value_json=json.dumps(payload.value),
            description=payload.description.strip(),
            is_sensitive=payload.is_sensitive,
            updated_by_email=session.admin_email,
        )
        db.add(cfg)
    db.commit()
    db.refresh(cfg)
    record_security_event(
        db,
        "system_config_updated",
        actor_type="super_admin",
        actor_email=session.admin_email,
        target_type="system_config",
        target_id=cfg.config_key,
        metadata={"is_sensitive": bool(cfg.is_sensitive)},
        request=request,
    )
    return {
        "id": cfg.id,
        "config_key": cfg.config_key,
        "value": _MASKED_VALUE if cfg.is_sensitive else json.loads(cfg.value_json),
        "description": cfg.description,
        "is_sensitive": bool(cfg.is_sensitive),
    }


@router.delete("/system-configs/{config_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_system_config(
    config_id: int,
    request: Request,
    session: SuperAdminSession = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    cfg = db.query(SystemConfig).filter(SystemConfig.id == config_id).first()
    if not cfg:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Config not found")
    key = cfg.config_key
    db.delete(cfg)
    db.commit()
    record_security_event(
        db,
        "system_config_deleted",
        actor_type="super_admin",
        actor_email=session.admin_email,
        target_type="system_config",
        target_id=key,
        request=request,
    )


# ---------- Audit Logs ----------

@router.get("/audit-logs/admin")
def list_admin_activity_logs(
    action: Optional[str] = Query(default=None, max_length=64),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    _session: SuperAdminSession = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    query = db.query(AdminActivityLog)
    if action and action.strip():
        query = query.filter(AdminActivityLog.action == action.strip())
    total = query.count()
    rows = query.order_by(AdminActivityLog.created_at.desc(), AdminActivityLog.id.desc()).offset(offset).limit(limit).all()
    return {
        "total": total,
        "items": [
            {
                "id": r.id,
                "action": r.action,
                "target_type": r.target_type,
                "target_id": r.target_id,
                "metadata_json": r.metadata_json,
                "ip_address": r.ip_address,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in rows
        ],
    }


@router.get("/audit-logs/security")
def list_security_audit_logs(
    event_type: Optional[str] = Query(default=None, max_length=64),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    _session: SuperAdminSession = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    query = db.query(SecurityAuditLog)
    if event_type and event_type.strip():
        query = query.filter(SecurityAuditLog.event_type == event_type.strip())
    total = query.count()
    rows = query.order_by(SecurityAuditLog.created_at.desc(), SecurityAuditLog.id.desc()).offset(offset).limit(limit).all()
    return {
        "total": total,
        "items": [
            {
                "id": r.id,
                "event_type": r.event_type,
                "actor_type": r.actor_type,
                "actor_id": r.actor_id,
                "actor_email": r.actor_email,
                "target_type": r.target_type,
                "target_id": r.target_id,
                "metadata_json": r.metadata_json,
                "ip_address": r.ip_address,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in rows
        ],
    }
