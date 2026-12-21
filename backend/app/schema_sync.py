import logging
from sqlalchemy import inspect, text
from sqlalchemy.engine import Engine

from app.models import (
    Community,
    CommunityMember,
    MessageReaction,
    PollOption,
    PollVote,
    StoryView,
)

logger = logging.getLogger(__name__)


def ensure_batch_features_schema(bind: Engine) -> None:
    """Safely add Batch 1 & Batch 2 tables and columns if missing (MySQL & Postgres)."""
    try:
        # Ensure parent tables exist before creating child tables
        insp = inspect(bind)
        if not insp.has_table("users") or not insp.has_table("posts") or not insp.has_table("messages"):
            return

        Community.__table__.create(bind=bind, checkfirst=True)
        CommunityMember.__table__.create(bind=bind, checkfirst=True)
        PollOption.__table__.create(bind=bind, checkfirst=True)
        PollVote.__table__.create(bind=bind, checkfirst=True)
        MessageReaction.__table__.create(bind=bind, checkfirst=True)
        StoryView.__table__.create(bind=bind, checkfirst=True)

        dialect = bind.dialect.name.lower()
        bool_type = "BOOLEAN" if "postgres" in dialect else "TINYINT(1)"
        bool_false = "FALSE" if "postgres" in dialect else "0"

        with bind.begin() as conn:
            cm_cols = {c["name"] for c in insp.get_columns("conversation_members")}
            if "last_read_message_id" not in cm_cols:
                conn.execute(
                    text("ALTER TABLE conversation_members ADD COLUMN last_read_message_id INTEGER NULL")
                )

            msg_cols = {c["name"] for c in insp.get_columns("messages")}
            if "reply_to_id" not in msg_cols:
                conn.execute(
                    text(
                        "ALTER TABLE messages ADD COLUMN reply_to_id INTEGER NULL REFERENCES messages(id) ON DELETE SET NULL"
                    )
                    if "postgres" in dialect
                    else text(
                        "ALTER TABLE messages ADD COLUMN reply_to_id INT NULL, ADD INDEX ix_messages_reply_to_id (reply_to_id), ADD CONSTRAINT fk_messages_reply_to_id FOREIGN KEY (reply_to_id) REFERENCES messages(id) ON DELETE SET NULL"
                    )
                )
            if "shared_post_id" not in msg_cols:
                conn.execute(
                    text(
                        "ALTER TABLE messages ADD COLUMN shared_post_id INTEGER NULL REFERENCES posts(id) ON DELETE SET NULL"
                    )
                    if "postgres" in dialect
                    else text(
                        "ALTER TABLE messages ADD COLUMN shared_post_id INT NULL, ADD INDEX ix_messages_shared_post_id (shared_post_id), ADD CONSTRAINT fk_messages_shared_post_id FOREIGN KEY (shared_post_id) REFERENCES posts(id) ON DELETE SET NULL"
                    )
                )
            if "is_deleted" not in msg_cols:
                conn.execute(
                    text(
                        f"ALTER TABLE messages ADD COLUMN is_deleted {bool_type} NOT NULL DEFAULT {bool_false}"
                    )
                )

            post_cols = {c["name"] for c in insp.get_columns("posts")}
            if "is_pinned" not in post_cols:
                conn.execute(
                    text(
                        f"ALTER TABLE posts ADD COLUMN is_pinned {bool_type} NOT NULL DEFAULT {bool_false}"
                    )
                )
            if "community_id" not in post_cols:
                conn.execute(
                    text(
                        "ALTER TABLE posts ADD COLUMN community_id INTEGER NULL REFERENCES communities(id) ON DELETE SET NULL"
                    )
                    if "postgres" in dialect
                    else text(
                        "ALTER TABLE posts ADD COLUMN community_id INT NULL, ADD INDEX ix_posts_community_id (community_id), ADD CONSTRAINT fk_posts_community_id FOREIGN KEY (community_id) REFERENCES communities(id) ON DELETE SET NULL"
                    )
                )

            # Ensure message_reactions.emoji uses binary collation and VARCHAR(32) in MySQL so all Unicode/ZWJ emojis work without collision
            if "mysql" in dialect and insp.has_table("message_reactions"):
                col_info = conn.execute(
                    text("SHOW FULL COLUMNS FROM message_reactions LIKE 'emoji'")
                ).fetchone()
                if col_info and (col_info[1] != "varchar(32)" or (len(col_info) > 2 and col_info[2] != "utf8mb4_bin")):
                    conn.execute(
                        text(
                            "ALTER TABLE message_reactions MODIFY COLUMN emoji VARCHAR(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL"
                        )
                    )

            # Remove previously seeded example communities if any remain
            for slug in (
                "cyber-security-club",
                "tech-and-innovation",
                "apollo-developers",
                "research-and-hackathons",
            ):
                conn.execute(
                    text("DELETE FROM communities WHERE created_by IS NULL AND slug = :slug"),
                    {"slug": slug},
                )
    except Exception as exc:
        logger.warning("Non-fatal schema sync warning: %s", exc)
