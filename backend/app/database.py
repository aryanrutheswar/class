from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from app.config import get_settings

settings = get_settings()

engine = create_engine(
    settings.database_url,
    pool_pre_ping=True,
    pool_recycle=1800,
    echo=False,
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


class Base(DeclarativeBase):
    pass


def ensure_user_profile_columns() -> None:
    """Idempotently add avatar_url and website_url to existing users tables."""
    inspector = inspect(engine)
    if "users" not in inspector.get_table_names():
        return
    existing = {col["name"] for col in inspector.get_columns("users")}
    indexes = {idx["name"] for idx in inspector.get_indexes("users")}
    with engine.begin() as conn:
        if "avatar_url" not in existing:
            conn.execute(
                text("ALTER TABLE users ADD COLUMN avatar_url VARCHAR(512) NOT NULL DEFAULT ''")
            )
        if "website_url" not in existing:
            conn.execute(
                text("ALTER TABLE users ADD COLUMN website_url VARCHAR(512) NOT NULL DEFAULT ''")
            )
        if "ix_users_full_name" not in indexes:
            conn.execute(
                text("CREATE INDEX ix_users_full_name ON users (full_name)")
            )


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
