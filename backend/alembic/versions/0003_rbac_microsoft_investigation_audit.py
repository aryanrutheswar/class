"""Add Microsoft Entra ID identity fields, RBAC, investigation oversight, and audit tables

Revision ID: 0003_rbac_microsoft_audit
Revises: 0002_media_assets
Create Date: 2026-12-18
"""
import re
from typing import Any, Callable, Dict, Optional, Sequence, Tuple, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0003_rbac_microsoft_audit"
down_revision: Union[str, None] = "0002_media_assets"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _normalize_sql_type(type_obj: Any) -> str:
    raw = str(type_obj).upper()
    raw = re.sub(r"\s+COLLATE\s+\S+", "", raw)
    raw = re.sub(r"\s+CHARACTER SET\s+\S+", "", raw)
    raw = raw.strip()
    if raw.startswith("TINYINT(1)") or raw == "BOOL":
        return "BOOLEAN"
    if raw.startswith("INTEGER") or raw.startswith("INT(") or raw == "INT":
        return "INTEGER"
    if raw.startswith("DATETIME") or raw.startswith("TIMESTAMP"):
        return "DATETIME"
    if raw.endswith("TEXT") or raw == "TEXT":
        return "TEXT"
    return raw


def _normalize_default(val: Any) -> Optional[str]:
    if val is None:
        return None
    s = str(val).strip()
    if s.startswith("'") and s.endswith("'") and len(s) >= 2:
        s = s[1:-1]
    if s.lower() in ("true", "1"):
        return "1"
    if s.lower() in ("false", "0"):
        return "0"
    return s


def _validate_column_spec(
    table_name: str,
    col_name: str,
    actual_col: Dict[str, Any],
    expected_type: str,
    expected_nullable: bool,
    expected_default: Optional[str] = None,
) -> None:
    actual_type = _normalize_sql_type(actual_col["type"])
    exp_type = _normalize_sql_type(expected_type)
    if actual_type != exp_type:
        raise RuntimeError(
            f"Schema mismatch on '{table_name}.{col_name}': expected type {exp_type}, "
            f"found {actual_type}."
        )
    actual_nullable = bool(actual_col["nullable"])
    if actual_nullable != expected_nullable:
        raise RuntimeError(
            f"Schema mismatch on '{table_name}.{col_name}': expected nullable={expected_nullable}, "
            f"found nullable={actual_nullable}."
        )
    if expected_default is not None:
        actual_def = _normalize_default(actual_col.get("default"))
        exp_def = _normalize_default(expected_default)
        if actual_def != exp_def:
            raise RuntimeError(
                f"Schema mismatch on '{table_name}.{col_name}': expected server_default={exp_def!r}, "
                f"found {actual_def!r}."
            )


def _has_index_on(
    inspector: sa.Inspector, table_name: str, cols: Tuple[str, ...], unique: bool
) -> bool:
    for idx in inspector.get_indexes(table_name):
        if tuple(idx["column_names"]) == cols and bool(idx["unique"]) == unique:
            return True
    if unique:
        for uq in inspector.get_unique_constraints(table_name):
            if tuple(uq["column_names"]) == cols:
                return True
    return False


def _has_fk_on(
    inspector: sa.Inspector,
    table_name: str,
    cols: Tuple[str, ...],
    referred_table: str,
    referred_cols: Tuple[str, ...],
    expected_ondelete: Optional[str] = None,
) -> bool:
    for fk in inspector.get_foreign_keys(table_name):
        if (
            tuple(fk["constrained_columns"]) == cols
            and fk["referred_table"] == referred_table
            and tuple(fk["referred_columns"]) == referred_cols
        ):
            if expected_ondelete is not None:
                actual_ondelete = (fk.get("options") or {}).get("ondelete")
                if (actual_ondelete or "").upper() != expected_ondelete.upper():
                    raise RuntimeError(
                        f"FK mismatch on '{table_name}.{cols}': expected ON DELETE {expected_ondelete}, "
                        f"found {actual_ondelete}."
                    )
            return True
    return False


def _ensure_table(
    inspector: sa.Inspector,
    table_name: str,
    expected_columns: Dict[str, Tuple[str, bool, Optional[str]]],
    expected_pk: Tuple[str, ...],
    expected_indexes: Sequence[Tuple[Tuple[str, ...], bool]],
    expected_fks: Sequence[Tuple[Tuple[str, ...], str, Tuple[str, ...], str]],
    create_fn: Callable[[], None],
) -> bool:
    """Create table if absent; if present, strictly validate columns, types, defaults, PK, indexes, and FKs."""
    if not inspector.has_table(table_name):
        create_fn()
        return True

    existing_cols = {c["name"]: c for c in inspector.get_columns(table_name)}
    for col_name, (exp_type, exp_nullable, exp_default) in expected_columns.items():
        if col_name not in existing_cols:
            raise RuntimeError(
                f"Schema mismatch on existing table '{table_name}': missing column '{col_name}'."
            )
        _validate_column_spec(
            table_name, col_name, existing_cols[col_name], exp_type, exp_nullable, exp_default
        )

    pk_cols = tuple((inspector.get_pk_constraint(table_name) or {}).get("constrained_columns") or ())
    if pk_cols != expected_pk:
        raise RuntimeError(
            f"Primary key mismatch on '{table_name}': expected {expected_pk}, found {pk_cols}."
        )

    for cols, unique in expected_indexes:
        if not _has_index_on(inspector, table_name, cols, unique):
            kind = "unique constraint/index" if unique else "index"
            raise RuntimeError(
                f"Missing {kind} on existing table '{table_name}' for columns {cols}."
            )

    for cols, ref_table, ref_cols, ondelete in expected_fks:
        if not _has_fk_on(inspector, table_name, cols, ref_table, ref_cols, ondelete):
            raise RuntimeError(
                f"Missing foreign key on existing table '{table_name}' ({cols} -> {ref_table}.{ref_cols})."
            )

    return False


def _ensure_column(
    inspector: sa.Inspector,
    table_name: str,
    col_name: str,
    expected_type: str,
    expected_nullable: bool,
    expected_default: Optional[str],
    add_fn: Callable[[], None],
) -> bool:
    existing_cols = {c["name"]: c for c in inspector.get_columns(table_name)}
    if col_name not in existing_cols:
        add_fn()
        return True

    _validate_column_spec(
        table_name, col_name, existing_cols[col_name], expected_type, expected_nullable, expected_default
    )
    return False


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    # 1. Organization & RBAC tables
    _ensure_table(
        inspector,
        "departments",
        {
            "id": ("INTEGER", False, None),
            "code": ("VARCHAR(20)", False, None),
            "name": ("VARCHAR(120)", False, None),
            "created_at": ("DATETIME", False, None),
        },
        ("id",),
        [(("code",), True), (("name",), True)],
        [],
        lambda: op.create_table(
            "departments",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("code", sa.String(20), nullable=False, unique=True),
            sa.Column("name", sa.String(120), nullable=False, unique=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
        ),
    )

    _ensure_table(
        inspector,
        "roles",
        {
            "id": ("INTEGER", False, None),
            "name": ("VARCHAR(32)", False, None),
            "hierarchy_level": ("INTEGER", False, "10"),
            "description": ("VARCHAR(255)", False, ""),
        },
        ("id",),
        [(("name",), True)],
        [],
        lambda: op.create_table(
            "roles",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("name", sa.String(32), nullable=False, unique=True),
            sa.Column("hierarchy_level", sa.Integer(), nullable=False, server_default="10"),
            sa.Column("description", sa.String(255), nullable=False, server_default=""),
        ),
    )

    _ensure_table(
        inspector,
        "permissions",
        {
            "id": ("INTEGER", False, None),
            "code": ("VARCHAR(64)", False, None),
            "description": ("VARCHAR(255)", False, ""),
        },
        ("id",),
        [(("code",), True)],
        [],
        lambda: op.create_table(
            "permissions",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("code", sa.String(64), nullable=False, unique=True),
            sa.Column("description", sa.String(255), nullable=False, server_default=""),
        ),
    )

    if _ensure_table(
        inspector,
        "role_permissions",
        {
            "id": ("INTEGER", False, None),
            "role_id": ("INTEGER", False, None),
            "permission_id": ("INTEGER", False, None),
        },
        ("id",),
        [(("role_id", "permission_id"), True), (("role_id",), False), (("permission_id",), False)],
        [
            (("role_id",), "roles", ("id",), "CASCADE"),
            (("permission_id",), "permissions", ("id",), "CASCADE"),
        ],
        lambda: op.create_table(
            "role_permissions",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column(
                "role_id",
                sa.Integer(),
                sa.ForeignKey("roles.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column(
                "permission_id",
                sa.Integer(),
                sa.ForeignKey("permissions.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.UniqueConstraint("role_id", "permission_id", name="uq_role_permissions_pair"),
        ),
    ):
        op.create_index("ix_role_permissions_role_id", "role_permissions", ["role_id"])
        op.create_index(
            "ix_role_permissions_permission_id", "role_permissions", ["permission_id"]
        )

    # 2. Non-destructive additive columns on existing users table
    _ensure_column(
        inspector,
        "users",
        "microsoft_oid",
        "VARCHAR(64)",
        True,
        None,
        lambda: op.add_column("users", sa.Column("microsoft_oid", sa.String(64), nullable=True)),
    )
    _ensure_column(
        inspector,
        "users",
        "microsoft_tid",
        "VARCHAR(64)",
        True,
        None,
        lambda: op.add_column("users", sa.Column("microsoft_tid", sa.String(64), nullable=True)),
    )
    _ensure_column(
        inspector,
        "users",
        "roll_number",
        "VARCHAR(40)",
        True,
        None,
        lambda: op.add_column("users", sa.Column("roll_number", sa.String(40), nullable=True)),
    )
    _ensure_column(
        inspector,
        "users",
        "department_id",
        "INTEGER",
        True,
        None,
        lambda: op.add_column("users", sa.Column("department_id", sa.Integer(), nullable=True)),
    )
    _ensure_column(
        inspector,
        "users",
        "account_status",
        "VARCHAR(20)",
        False,
        "active",
        lambda: op.add_column(
            "users",
            sa.Column(
                "account_status",
                sa.String(20),
                nullable=False,
                server_default="active",
            ),
        ),
    )
    _ensure_column(
        inspector,
        "users",
        "last_login_at",
        "DATETIME",
        True,
        None,
        lambda: op.add_column("users", sa.Column("last_login_at", sa.DateTime(), nullable=True)),
    )

    inspector = sa.inspect(bind)
    if not _has_index_on(inspector, "users", ("microsoft_oid",), unique=True):
        op.create_unique_constraint("uq_users_microsoft_oid", "users", ["microsoft_oid"])
    if not _has_index_on(inspector, "users", ("roll_number",), unique=True):
        op.create_unique_constraint("uq_users_roll_number", "users", ["roll_number"])
    if not _has_index_on(inspector, "users", ("microsoft_tid",), unique=False):
        op.create_index("ix_users_microsoft_tid", "users", ["microsoft_tid"])
    if not _has_index_on(inspector, "users", ("department_id",), unique=False):
        op.create_index("ix_users_department_id", "users", ["department_id"])
    if not _has_index_on(inspector, "users", ("account_status",), unique=False):
        op.create_index("ix_users_account_status", "users", ["account_status"])
    if not _has_fk_on(inspector, "users", ("department_id",), "departments", ("id",), "SET NULL"):
        op.create_foreign_key(
            "fk_users_department_id",
            "users",
            "departments",
            ["department_id"],
            ["id"],
            ondelete="SET NULL",
        )

    if _ensure_table(
        inspector,
        "user_roles",
        {
            "id": ("INTEGER", False, None),
            "user_id": ("INTEGER", False, None),
            "role_id": ("INTEGER", False, None),
            "department_id": ("INTEGER", True, None),
            "assigned_by": ("INTEGER", True, None),
            "is_active": ("BOOLEAN", False, "1"),
            "created_at": ("DATETIME", False, None),
            "revoked_at": ("DATETIME", True, None),
            "revoked_by": ("INTEGER", True, None),
        },
        ("id",),
        [(("user_id",), False), (("role_id",), False), (("user_id", "is_active"), False)],
        [
            (("user_id",), "users", ("id",), "CASCADE"),
            (("role_id",), "roles", ("id",), "CASCADE"),
            (("department_id",), "departments", ("id",), "SET NULL"),
            (("assigned_by",), "users", ("id",), "SET NULL"),
            (("revoked_by",), "users", ("id",), "SET NULL"),
        ],
        lambda: op.create_table(
            "user_roles",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column(
                "user_id",
                sa.Integer(),
                sa.ForeignKey("users.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column(
                "role_id",
                sa.Integer(),
                sa.ForeignKey("roles.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column(
                "department_id",
                sa.Integer(),
                sa.ForeignKey("departments.id", ondelete="SET NULL"),
                nullable=True,
            ),
            sa.Column(
                "assigned_by",
                sa.Integer(),
                sa.ForeignKey("users.id", ondelete="SET NULL"),
                nullable=True,
            ),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("revoked_at", sa.DateTime(), nullable=True),
            sa.Column(
                "revoked_by",
                sa.Integer(),
                sa.ForeignKey("users.id", ondelete="SET NULL"),
                nullable=True,
            ),
        ),
    ):
        op.create_index("ix_user_roles_user_id", "user_roles", ["user_id"])
        op.create_index("ix_user_roles_role_id", "user_roles", ["role_id"])
        op.create_index("ix_user_roles_user_active", "user_roles", ["user_id", "is_active"])

    # 3. Investigation, individual credentials, and immutable audit tables
    if _ensure_table(
        inspector,
        "investigation_requests",
        {
            "id": ("INTEGER", False, None),
            "case_code": ("VARCHAR(40)", False, None),
            "requested_by": ("INTEGER", False, None),
            "title": ("VARCHAR(180)", False, None),
            "reason": ("TEXT", False, None),
            "justification": ("TEXT", False, None),
            "target_user_ids_json": ("TEXT", False, None),
            "target_conversation_ids_json": ("TEXT", False, None),
            "requested_start_at": ("DATETIME", False, None),
            "requested_end_at": ("DATETIME", False, None),
            "status": ("VARCHAR(20)", False, "pending"),
            "created_at": ("DATETIME", False, None),
        },
        ("id",),
        [(("case_code",), True), (("requested_by",), False), (("status",), False)],
        [(("requested_by",), "users", ("id",), "RESTRICT")],
        lambda: op.create_table(
            "investigation_requests",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("case_code", sa.String(40), nullable=False, unique=True),
            sa.Column(
                "requested_by",
                sa.Integer(),
                sa.ForeignKey("users.id", ondelete="RESTRICT"),
                nullable=False,
            ),
            sa.Column("title", sa.String(180), nullable=False),
            sa.Column("reason", sa.Text(), nullable=False),
            sa.Column("justification", sa.Text(), nullable=False),
            sa.Column("target_user_ids_json", sa.Text(), nullable=False),
            sa.Column("target_conversation_ids_json", sa.Text(), nullable=False),
            sa.Column("requested_start_at", sa.DateTime(), nullable=False),
            sa.Column("requested_end_at", sa.DateTime(), nullable=False),
            sa.Column("status", sa.String(20), nullable=False, server_default="pending"),
            sa.Column("created_at", sa.DateTime(), nullable=False),
        ),
    ):
        op.create_index(
            "ix_investigation_requests_requested_by",
            "investigation_requests",
            ["requested_by"],
        )
        op.create_index("ix_investigation_requests_status", "investigation_requests", ["status"])

    if _ensure_table(
        inspector,
        "investigation_approvals",
        {
            "id": ("INTEGER", False, None),
            "investigation_id": ("INTEGER", False, None),
            "reviewer_id": ("INTEGER", False, None),
            "decision": ("VARCHAR(20)", False, None),
            "notes": ("TEXT", False, None),
            "created_at": ("DATETIME", False, None),
        },
        ("id",),
        [(("investigation_id",), False)],
        [
            (("investigation_id",), "investigation_requests", ("id",), "CASCADE"),
            (("reviewer_id",), "users", ("id",), "RESTRICT"),
        ],
        lambda: op.create_table(
            "investigation_approvals",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column(
                "investigation_id",
                sa.Integer(),
                sa.ForeignKey("investigation_requests.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column(
                "reviewer_id",
                sa.Integer(),
                sa.ForeignKey("users.id", ondelete="RESTRICT"),
                nullable=False,
            ),
            sa.Column("decision", sa.String(20), nullable=False),
            sa.Column("notes", sa.Text(), nullable=False),
            sa.Column("created_at", sa.DateTime(), nullable=False),
        ),
    ):
        op.create_index(
            "ix_investigation_approvals_inv_id",
            "investigation_approvals",
            ["investigation_id"],
        )

    if _ensure_table(
        inspector,
        "investigation_access_grants",
        {
            "id": ("INTEGER", False, None),
            "investigation_id": ("INTEGER", False, None),
            "investigator_id": ("INTEGER", False, None),
            "conversation_id": ("INTEGER", False, None),
            "scope_start_at": ("DATETIME", False, None),
            "scope_end_at": ("DATETIME", False, None),
            "expires_at": ("DATETIME", False, None),
            "revoked_at": ("DATETIME", True, None),
            "created_at": ("DATETIME", False, None),
        },
        ("id",),
        [
            (("investigation_id", "investigator_id", "conversation_id"), True),
            (("investigation_id",), False),
            (("investigator_id",), False),
            (("conversation_id",), False),
            (("expires_at",), False),
        ],
        [
            (("investigation_id",), "investigation_requests", ("id",), "CASCADE"),
            (("investigator_id",), "users", ("id",), "CASCADE"),
            (("conversation_id",), "conversations", ("id",), "CASCADE"),
        ],
        lambda: op.create_table(
            "investigation_access_grants",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column(
                "investigation_id",
                sa.Integer(),
                sa.ForeignKey("investigation_requests.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column(
                "investigator_id",
                sa.Integer(),
                sa.ForeignKey("users.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column(
                "conversation_id",
                sa.Integer(),
                sa.ForeignKey("conversations.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column("scope_start_at", sa.DateTime(), nullable=False),
            sa.Column("scope_end_at", sa.DateTime(), nullable=False),
            sa.Column("expires_at", sa.DateTime(), nullable=False),
            sa.Column("revoked_at", sa.DateTime(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.UniqueConstraint(
                "investigation_id",
                "investigator_id",
                "conversation_id",
                name="uq_inv_grant_scope",
            ),
        ),
    ):
        op.create_index("ix_inv_grants_inv_id", "investigation_access_grants", ["investigation_id"])
        op.create_index("ix_inv_grants_investigator", "investigation_access_grants", ["investigator_id"])
        op.create_index("ix_inv_grants_conv", "investigation_access_grants", ["conversation_id"])
        op.create_index("ix_inv_grants_expires", "investigation_access_grants", ["expires_at"])

    _ensure_table(
        inspector,
        "investigator_credentials",
        {
            "id": ("INTEGER", False, None),
            "user_id": ("INTEGER", False, None),
            "secret_hash": ("VARCHAR(255)", False, None),
            "is_active": ("BOOLEAN", False, "1"),
            "failed_attempts": ("INTEGER", False, "0"),
            "locked_until": ("DATETIME", True, None),
            "updated_at": ("DATETIME", False, None),
        },
        ("id",),
        [(("user_id",), True)],
        [(("user_id",), "users", ("id",), "CASCADE")],
        lambda: op.create_table(
            "investigator_credentials",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column(
                "user_id",
                sa.Integer(),
                sa.ForeignKey("users.id", ondelete="CASCADE"),
                nullable=False,
                unique=True,
            ),
            sa.Column("secret_hash", sa.String(255), nullable=False),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("failed_attempts", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("locked_until", sa.DateTime(), nullable=True),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
        ),
    )

    if _ensure_table(
        inspector,
        "admin_activity_logs",
        {
            "id": ("INTEGER", False, None),
            "actor_id": ("INTEGER", True, None),
            "action": ("VARCHAR(64)", False, None),
            "target_type": ("VARCHAR(40)", False, ""),
            "target_id": ("VARCHAR(64)", True, None),
            "metadata_json": ("TEXT", False, None),
            "ip_address": ("VARCHAR(64)", True, None),
            "user_agent": ("VARCHAR(255)", True, None),
            "created_at": ("DATETIME", False, None),
        },
        ("id",),
        [(("actor_id",), False), (("action",), False), (("created_at",), False)],
        [(("actor_id",), "users", ("id",), "SET NULL")],
        lambda: op.create_table(
            "admin_activity_logs",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column(
                "actor_id",
                sa.Integer(),
                sa.ForeignKey("users.id", ondelete="SET NULL"),
                nullable=True,
            ),
            sa.Column("action", sa.String(64), nullable=False),
            sa.Column("target_type", sa.String(40), nullable=False, server_default=""),
            sa.Column("target_id", sa.String(64), nullable=True),
            sa.Column("metadata_json", sa.Text(), nullable=False),
            sa.Column("ip_address", sa.String(64), nullable=True),
            sa.Column("user_agent", sa.String(255), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
        ),
    ):
        op.create_index("ix_admin_activity_logs_actor_id", "admin_activity_logs", ["actor_id"])
        op.create_index("ix_admin_activity_logs_action", "admin_activity_logs", ["action"])
        op.create_index("ix_admin_activity_logs_created_at", "admin_activity_logs", ["created_at"])

    if _ensure_table(
        inspector,
        "message_access_logs",
        {
            "id": ("INTEGER", False, None),
            "investigation_id": ("INTEGER", False, None),
            "grant_id": ("INTEGER", False, None),
            "investigator_id": ("INTEGER", False, None),
            "conversation_id": ("INTEGER", False, None),
            "ip_address": ("VARCHAR(64)", True, None),
            "accessed_at": ("DATETIME", False, None),
        },
        ("id",),
        [
            (("investigation_id",), False),
            (("investigator_id",), False),
            (("conversation_id",), False),
            (("accessed_at",), False),
        ],
        [
            (("investigation_id",), "investigation_requests", ("id",), "RESTRICT"),
            (("grant_id",), "investigation_access_grants", ("id",), "RESTRICT"),
            (("investigator_id",), "users", ("id",), "RESTRICT"),
            (("conversation_id",), "conversations", ("id",), "RESTRICT"),
        ],
        lambda: op.create_table(
            "message_access_logs",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column(
                "investigation_id",
                sa.Integer(),
                sa.ForeignKey("investigation_requests.id", ondelete="RESTRICT"),
                nullable=False,
            ),
            sa.Column(
                "grant_id",
                sa.Integer(),
                sa.ForeignKey("investigation_access_grants.id", ondelete="RESTRICT"),
                nullable=False,
            ),
            sa.Column(
                "investigator_id",
                sa.Integer(),
                sa.ForeignKey("users.id", ondelete="RESTRICT"),
                nullable=False,
            ),
            sa.Column(
                "conversation_id",
                sa.Integer(),
                sa.ForeignKey("conversations.id", ondelete="RESTRICT"),
                nullable=False,
            ),
            sa.Column("ip_address", sa.String(64), nullable=True),
            sa.Column("accessed_at", sa.DateTime(), nullable=False),
        ),
    ):
        op.create_index("ix_msg_access_logs_inv_id", "message_access_logs", ["investigation_id"])
        op.create_index("ix_msg_access_logs_investigator", "message_access_logs", ["investigator_id"])
        op.create_index("ix_msg_access_logs_conv", "message_access_logs", ["conversation_id"])
        op.create_index("ix_msg_access_logs_at", "message_access_logs", ["accessed_at"])


def downgrade() -> None:
    op.drop_table("message_access_logs")
    op.drop_table("admin_activity_logs")
    op.drop_table("investigator_credentials")
    op.drop_table("investigation_access_grants")
    op.drop_table("investigation_approvals")
    op.drop_table("investigation_requests")
    op.drop_table("user_roles")

    op.drop_constraint("fk_users_department_id", "users", type_="foreignkey")
    op.drop_index("ix_users_account_status", table_name="users")
    op.drop_index("ix_users_department_id", table_name="users")
    op.drop_index("ix_users_microsoft_tid", table_name="users")
    op.drop_constraint("uq_users_roll_number", "users", type_="unique")
    op.drop_constraint("uq_users_microsoft_oid", "users", type_="unique")
    op.drop_column("users", "last_login_at")
    op.drop_column("users", "account_status")
    op.drop_column("users", "department_id")
    op.drop_column("users", "roll_number")
    op.drop_column("users", "microsoft_tid")
    op.drop_column("users", "microsoft_oid")

    op.drop_table("role_permissions")
    op.drop_table("permissions")
    op.drop_table("roles")
    op.drop_table("departments")
