import os
from functools import lru_cache
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "ClassConnect"
    secret_key: str = "dev-only-change-me-in-production-classconnect-secret-key-2026"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 1440

    db_host: str = "127.0.0.1"
    db_port: int = 3306
    db_user: str = "root"
    db_password: str = ""
    db_name: str = "classconnect"
    database_url_override: str = ""

    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173,https://class-1-ochre-nine.vercel.app"

    # Media Upload Limits & Storage
    max_image_size_bytes: int = 10 * 1024 * 1024
    max_video_size_bytes: int = 100 * 1024 * 1024
    max_post_images: int = 10
    upload_rate_limit_per_minute: int = 30

    media_storage_backend: str = "auto"  # auto | local | s3 | supabase
    media_local_dir: str = "media_uploads"

    supabase_url: str = ""
    supabase_secret_key: str = ""
    supabase_bucket: str = "classconnect-media"

    aws_access_key_id: str = ""
    aws_secret_access_key: str = ""
    aws_region: str = "us-east-1"
    aws_endpoint_url_s3: str = ""
    s3_bucket: str = ""

    # Microsoft Entra ID (Single-Tenant OAuth 2.0 / OIDC)
    microsoft_tenant_id: str = ""
    microsoft_client_id: str = ""
    microsoft_client_secret: str = ""
    microsoft_redirect_uri: str = "http://localhost:5173/auth/microsoft/callback"

    # Auth & Oversight Flags (keep legacy login enabled until Microsoft SSO is tested)
    allow_legacy_password_login: bool = True
    allow_public_registration: bool = True
    oversight_unlock_ttl_minutes: int = 15
    auto_create_schema: bool = False

    # Super Admin System (backend-only; NEVER expose to frontend or APIs)
    super_admin_enabled: bool = False
    super_admin_email: str = ""
    super_admin_password_hash: str = ""
    super_admin_session_ttl_minutes: int = 120
    super_admin_cookie_name: str = "uc_sa_session"
    super_admin_csrf_cookie_name: str = "uc_sa_csrf"
    super_admin_cookie_secure: bool | None = None
    super_admin_max_failed_attempts: int = 5
    super_admin_lockout_minutes: int = 15

    @property
    def super_admin_configured(self) -> bool:
        return bool(
            self.super_admin_enabled
            and self.super_admin_email.strip()
            and self.super_admin_password_hash.strip().startswith("$argon2id$")
        )

    @property
    def microsoft_auth_configured(self) -> bool:
        return bool(
            self.microsoft_tenant_id.strip()
            and self.microsoft_client_id.strip()
            and self.microsoft_client_secret.strip()
            and self.microsoft_redirect_uri.strip()
        )

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def database_url(self) -> str:
        raw_pg = (
            os.getenv("DATABASE_URL")
            or os.getenv("POSTGRES_URL")
            or os.getenv("POSTGRES_PRISMA_URL")
            or self.database_url_override
        ).strip()
        if raw_pg:
            if raw_pg.startswith("postgres://"):
                return "postgresql+psycopg://" + raw_pg[len("postgres://") :]
            if raw_pg.startswith("postgresql://") and "+psycopg" not in raw_pg:
                return "postgresql+psycopg://" + raw_pg[len("postgresql://") :]
            return raw_pg

        password_part = f":{self.db_password}" if self.db_password else ""
        return (
            f"mysql+pymysql://{self.db_user}{password_part}"
            f"@{self.db_host}:{self.db_port}/{self.db_name}?charset=utf8mb4"
        )

    @property
    def server_base_url(self) -> str:
        password_part = f":{self.db_password}" if self.db_password else ""
        return f"mysql+pymysql://{self.db_user}{password_part}@{self.db_host}:{self.db_port}/?charset=utf8mb4"

    @property
    def cors_origin_list(self) -> List[str]:
        origins = [o.strip() for o in self.cors_origins.split(",") if o.strip()]
        for env_key in ("VERCEL_URL", "VERCEL_PROJECT_PRODUCTION_URL"):
            host = os.getenv(env_key, "").strip()
            if host:
                origin = host if host.startswith("http") else f"https://{host}"
                if origin not in origins:
                    origins.append(origin)
        return origins


@lru_cache
def get_settings() -> Settings:
    return Settings()
