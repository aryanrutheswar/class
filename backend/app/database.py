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
    """Deprecated: schema changes are managed exclusively by Alembic migrations."""
    return None


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
