import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.config import Settings
from app.database import SessionLocal, engine
from app.main import app
from app.models import Role, SecurityAuditLog, SuperAdminLoginAttempt, SuperAdminSession, User, UserRole
from app.super_admin_security import hash_super_admin_password

TEST_SA_EMAIL = "sa-test@unicrew.internal"
TEST_SA_PASSWORD = "SuperStrongTestPassword!2026"
TEST_SA_HASH = hash_super_admin_password(TEST_SA_PASSWORD)


@pytest.fixture
def sa_settings():
    return Settings(
        super_admin_enabled=True,
        super_admin_email=TEST_SA_EMAIL,
        super_admin_password_hash=TEST_SA_HASH,
        super_admin_session_ttl_minutes=60,
        super_admin_max_failed_attempts=3,
        super_admin_lockout_minutes=10,
        super_admin_cookie_secure=False,
    )


@pytest.fixture
def client(monkeypatch, sa_settings):
    monkeypatch.setattr("app.routers.super_admin.get_settings", lambda: sa_settings)
    monkeypatch.setattr("app.super_admin_security.get_settings", lambda: sa_settings)
    with TestClient(app) as c:
        yield c
    with engine.begin() as conn:
        conn.execute(text("DELETE FROM super_admin_sessions"))
        conn.execute(text("DELETE FROM super_admin_login_attempts"))
        conn.execute(text("DELETE FROM security_audit_logs WHERE actor_email = :e OR actor_type = 'user'"), {"e": TEST_SA_EMAIL})
        conn.execute(text("DELETE FROM internal_categories WHERE slug LIKE 'test-sa-%'"))
        conn.execute(text("DELETE FROM system_configs WHERE config_key LIKE 'test.sa.%'"))
        conn.execute(text("DELETE FROM users WHERE username LIKE 'satest_%'"))


def _register_user(client: TestClient, suffix: str):
    res = client.post(
        "/api/auth/register",
        json={
            "username": f"satest_{suffix}",
            "email": f"satest_{suffix}@apollo.edu",
            "password": "StudentPassword123!",
            "full_name": f"SA Test {suffix}",
            "role": "SUPER_ADMIN",  # Must be ignored by RegisterRequest
            "roles": ["SUPER_ADMIN", "ADMIN"],  # Must be ignored
        },
    )
    assert res.status_code == 201, res.text
    return res.json()


def test_unauthenticated_and_normal_users_blocked(client: TestClient):
    suffix = uuid.uuid4().hex[:8]
    student = _register_user(client, f"stu_{suffix}")
    teacher = _register_user(client, f"tch_{suffix}")

    # Assign TEACHER role directly in DB to verify teachers are also denied
    db = SessionLocal()
    try:
        role = db.query(Role).filter(Role.name == "TEACHER").first()
        if not role:
            role = Role(name="TEACHER", hierarchy_level=30, description="Teacher")
            db.add(role)
            db.commit()
            db.refresh(role)
        db.add(UserRole(user_id=teacher["user"]["id"], role_id=role.id, is_active=True))
        db.commit()
    finally:
        db.close()

    # Registration must never grant SUPER_ADMIN
    assert "SUPER_ADMIN" not in student["user"]["roles"]
    assert "SUPER_ADMIN" not in teacher["user"]["roles"]

    protected_paths = [
        "/api/super-admin/auth/me",
        "/api/super-admin/overview",
        "/api/super-admin/users",
        "/api/super-admin/roles",
        "/api/super-admin/permissions",
        "/api/super-admin/internal-categories",
        "/api/super-admin/system-configs",
        "/api/super-admin/audit-logs/admin",
        "/api/super-admin/audit-logs/security",
    ]

    # 1. Unauthenticated -> 401
    for path in protected_paths:
        assert client.get(path).status_code == 401, path

    # 2. Student Bearer token -> 403
    stu_h = {"Authorization": f"Bearer {student['access_token']}"}
    for path in protected_paths:
        assert client.get(path, headers=stu_h).status_code == 403, path

    # 3. Teacher Bearer token -> 403
    tch_h = {"Authorization": f"Bearer {teacher['access_token']}"}
    for path in protected_paths:
        assert client.get(path, headers=tch_h).status_code == 403, path


def test_super_admin_login_cookie_csrf_crud_and_logout(client: TestClient):
    suffix = uuid.uuid4().hex[:8]
    _register_user(client, f"target_{suffix}")

    # Login succeeds & sets HttpOnly + SameSite=Strict cookie
    login = client.post(
        "/api/super-admin/auth/login",
        json={"email": TEST_SA_EMAIL, "password": TEST_SA_PASSWORD},
    )
    assert login.status_code == 200, login.text
    set_cookie_headers = login.headers.get_list("set-cookie")
    session_cookie_hdr = next(h for h in set_cookie_headers if h.startswith("uc_sa_session="))
    assert "httponly" in session_cookie_hdr.lower()
    assert "samesite=strict" in session_cookie_hdr.lower()
    assert TEST_SA_HASH not in login.text
    assert TEST_SA_PASSWORD not in login.text

    csrf_token = client.cookies.get("uc_sa_csrf")
    assert csrf_token

    # Session check works
    me = client.get("/api/super-admin/auth/me")
    assert me.status_code == 200
    assert me.json()["authenticated"] is True

    # Overview & Users (never exposes password_hash)
    ov = client.get("/api/super-admin/overview")
    assert ov.status_code == 200
    users = client.get("/api/super-admin/users")
    assert users.status_code == 200
    assert "password_hash" not in users.text

    # State-changing request without CSRF header -> 403
    bad_cat = client.post(
        "/api/super-admin/internal-categories",
        json={"slug": f"test-sa-{suffix}", "name": f"Secret Cat {suffix}"},
    )
    assert bad_cat.status_code == 403

    # With valid CSRF header -> 201
    csrf_h = {"X-CSRF-Token": csrf_token}
    cat = client.post(
        "/api/super-admin/internal-categories",
        json={"slug": f"test-sa-{suffix}", "name": f"Secret Cat {suffix}"},
        headers=csrf_h,
    )
    assert cat.status_code == 201, cat.text

    # System config sensitive value must be masked
    cfg = client.put(
        "/api/super-admin/system-configs",
        json={
            "config_key": f"test.sa.{suffix}",
            "value": "top-secret-api-value",
            "is_sensitive": True,
        },
        headers=csrf_h,
    )
    assert cfg.status_code == 200
    assert cfg.json()["value"] == "••••••••"
    cfg_list = client.get("/api/super-admin/system-configs")
    assert "top-secret-api-value" not in cfg_list.text

    # Public APIs must never expose internal categories or hashes
    student = _register_user(client, f"pub_{suffix}")
    stu_h = {"Authorization": f"Bearer {student['access_token']}"}
    pub_posts = client.get("/api/posts", headers=stu_h)
    pub_users = client.get(f"/api/users?q=satest_pub_{suffix}", headers=stu_h)
    pub_me = client.get("/api/auth/me", headers=stu_h)
    assert f"Secret Cat {suffix}" not in pub_posts.text
    assert "internal_categories" not in pub_me.text
    assert "password_hash" not in pub_users.text
    assert "password_hash" not in pub_me.text
    assert TEST_SA_HASH not in pub_me.text

    # Security audit logs never contain password or hash
    sec_logs = client.get("/api/super-admin/audit-logs/security")
    assert sec_logs.status_code == 200
    assert TEST_SA_PASSWORD not in sec_logs.text
    assert TEST_SA_HASH not in sec_logs.text

    # Logout revokes session server-side
    logout = client.post("/api/super-admin/auth/logout", headers=csrf_h)
    assert logout.status_code == 200
    assert client.get("/api/super-admin/auth/me").status_code == 401


def test_super_admin_brute_force_lockout(client: TestClient):
    wrong_pw = "TotallyWrongPassword!"
    for _ in range(3):
        res = client.post(
            "/api/super-admin/auth/login",
            json={"email": TEST_SA_EMAIL, "password": wrong_pw},
        )
        assert res.status_code == 401

    # 4th attempt (even with right password) must be locked out with 429
    locked = client.post(
        "/api/super-admin/auth/login",
        json={"email": TEST_SA_EMAIL, "password": TEST_SA_PASSWORD},
    )
    assert locked.status_code == 429
    assert "Retry-After" in locked.headers
