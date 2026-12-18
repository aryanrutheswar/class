import os
from urllib.parse import urlparse

from sqlalchemy import create_engine, text

# Force isolated test database BEFORE importing app.database or app.main
for _env_key in ("DATABASE_URL", "POSTGRES_URL", "POSTGRES_PRISMA_URL", "DATABASE_URL_OVERRIDE"):
    os.environ.pop(_env_key, None)

_test_db_url = os.environ.get("TEST_DATABASE_URL", "").strip()
if _test_db_url:
    os.environ["DATABASE_URL_OVERRIDE"] = _test_db_url
else:
    os.environ["DB_NAME"] = "classconnect_test"

os.environ["AUTO_CREATE_SCHEMA"] = "true"

from app.config import get_settings  # noqa: E402

get_settings.cache_clear()
_settings = get_settings()


def _extract_db_name(url: str) -> str:
    parsed = urlparse(url.replace("+pymysql", "").replace("+psycopg", ""))
    return (parsed.path or "").lstrip("/").split("?")[0]


def _mask_db_url(url: str) -> str:
    parsed = urlparse(url)
    if parsed.password:
        return url.replace(f":{parsed.password}@", ":***@")
    return url


_db_name = _extract_db_name(_settings.database_url)
if "test" not in _db_name.lower() or _db_name.lower() == "classconnect":
    raise RuntimeError(
        f"SAFETY ABORT: pytest refused to run against non-test database '{_db_name}'. "
        "Tests must run against 'classconnect_test' or a dedicated test database."
    )

print(f"\n[pytest-db-isolation] Using isolated test database: {_mask_db_url(_settings.database_url)}")

if _settings.database_url.startswith("mysql"):
    _admin_engine = create_engine(_settings.server_base_url, pool_pre_ping=True)
    with _admin_engine.begin() as _conn:
        _conn.execute(
            text(
                f"CREATE DATABASE IF NOT EXISTS `{_db_name}` "
                "CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
            )
        )
    _admin_engine.dispose()
