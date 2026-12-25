"""Add Super Admin sessions, rate limiting, internal categories, system config, and security audit logs

Revision ID: 0004_super_admin_system
Revises: 0003_rbac_microsoft_audit
Create Date: 2026-12-25
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0004_super_admin_system"
down_revision: Union[str, None] = "0003_rbac_microsoft_audit"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)

    if not insp.has_table("super_admin_sessions"):
        op.create_table(
            "super_admin_sessions",
            sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
            sa.Column("token_hash", sa.String(length=64), nullable=False),
            sa.Column("csrf_token_hash", sa.String(length=64), nullable=False),
            sa.Column("admin_email", sa.String(length=255), nullable=False),
            sa.Column("ip_address", sa.String(length=64), nullable=True),
            sa.Column("user_agent", sa.String(length=255), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("last_seen_at", sa.DateTime(), nullable=False),
            sa.Column("expires_at", sa.DateTime(), nullable=False),
            sa.Column("revoked_at", sa.DateTime(), nullable=True),
            sa.UniqueConstraint("token_hash", name="uq_super_admin_sessions_token_hash"),
        )
        op.create_index("ix_super_admin_sessions_token_hash", "super_admin_sessions", ["token_hash"])
        op.create_index("ix_super_admin_sessions_admin_email", "super_admin_sessions", ["admin_email"])
        op.create_index("ix_super_admin_sessions_expires_at", "super_admin_sessions", ["expires_at"])
        op.create_index("ix_super_admin_sessions_revoked_at", "super_admin_sessions", ["revoked_at"])

    if not insp.has_table("super_admin_login_attempts"):
        op.create_table(
            "super_admin_login_attempts",
            sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
            sa.Column("attempt_key", sa.String(length=64), nullable=False),
            sa.Column("failed_attempts", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("window_started_at", sa.DateTime(), nullable=False),
            sa.Column("locked_until", sa.DateTime(), nullable=True),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
            sa.UniqueConstraint("attempt_key", name="uq_super_admin_login_attempts_key"),
        )
        op.create_index(
            "ix_super_admin_login_attempts_attempt_key",
            "super_admin_login_attempts",
            ["attempt_key"],
        )
        op.create_index(
            "ix_super_admin_login_attempts_locked_until",
            "super_admin_login_attempts",
            ["locked_until"],
        )

    if not insp.has_table("internal_categories"):
        op.create_table(
            "internal_categories",
            sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
            sa.Column("slug", sa.String(length=64), nullable=False),
            sa.Column("name", sa.String(length=120), nullable=False),
            sa.Column("description", sa.String(length=255), nullable=False, server_default=""),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("created_by_email", sa.String(length=255), nullable=False, server_default=""),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
            sa.UniqueConstraint("slug", name="uq_internal_categories_slug"),
            sa.UniqueConstraint("name", name="uq_internal_categories_name"),
        )
        op.create_index("ix_internal_categories_slug", "internal_categories", ["slug"])

    if not insp.has_table("system_configs"):
        op.create_table(
            "system_configs",
            sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
            sa.Column("config_key", sa.String(length=100), nullable=False),
            sa.Column("value_json", sa.Text(), nullable=False),
            sa.Column("description", sa.String(length=255), nullable=False, server_default=""),
            sa.Column("is_sensitive", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("updated_by_email", sa.String(length=255), nullable=False, server_default=""),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
            sa.UniqueConstraint("config_key", name="uq_system_configs_key"),
        )
        op.create_index("ix_system_configs_config_key", "system_configs", ["config_key"])

    if not insp.has_table("security_audit_logs"):
        op.create_table(
            "security_audit_logs",
            sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
            sa.Column("event_type", sa.String(length=64), nullable=False),
            sa.Column("actor_type", sa.String(length=24), nullable=False, server_default="anonymous"),
            sa.Column("actor_id", sa.Integer(), nullable=True),
            sa.Column("actor_email", sa.String(length=255), nullable=True),
            sa.Column("target_type", sa.String(length=40), nullable=False, server_default=""),
            sa.Column("target_id", sa.String(length=64), nullable=True),
            sa.Column("metadata_json", sa.Text(), nullable=False),
            sa.Column("ip_address", sa.String(length=64), nullable=True),
            sa.Column("user_agent", sa.String(length=255), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
        )
        op.create_index("ix_security_audit_logs_event_type", "security_audit_logs", ["event_type"])
        op.create_index("ix_security_audit_logs_actor_type", "security_audit_logs", ["actor_type"])
        op.create_index("ix_security_audit_logs_actor_id", "security_audit_logs", ["actor_id"])
        op.create_index("ix_security_audit_logs_created_at", "security_audit_logs", ["created_at"])


def downgrade() -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)
    for table in (
        "security_audit_logs",
        "system_configs",
        "internal_categories",
        "super_admin_login_attempts",
        "super_admin_sessions",
    ):
        if insp.has_table(table):
            op.drop_table(table)
