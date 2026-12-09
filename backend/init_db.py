import subprocess
import sys
from sqlalchemy import create_engine, text

from app.config import get_settings


def ensure_database_exists() -> None:
    settings = get_settings()
    engine = create_engine(settings.server_base_url, isolation_level="AUTOCOMMIT")
    with engine.connect() as conn:
        conn.execute(
            text(
                f"CREATE DATABASE IF NOT EXISTS `{settings.db_name}` "
                "CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
            )
        )
    engine.dispose()


def run_migrations() -> None:
    ensure_database_exists()
    subprocess.run([sys.executable, "-m", "alembic", "upgrade", "head"], check=True)


if __name__ == "__main__":
    run_migrations()
    print("Database initialized and Alembic migrations applied.")
