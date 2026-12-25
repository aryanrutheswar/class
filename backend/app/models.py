from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    false,
)
from sqlalchemy.dialects import mysql
from sqlalchemy.dialects.mysql import MEDIUMTEXT
from sqlalchemy.orm import deferred, relationship

from app.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    username = Column(String(40), unique=True, nullable=False, index=True)
    email = Column(String(255), unique=True, nullable=False, index=True)
    password_hash = Column(String(255), nullable=False)
    full_name = Column(String(100), nullable=False, index=True)
    bio = Column(Text, nullable=False, default="")
    avatar_url = Column(String(512), nullable=False, default="")
    website_url = Column(String(512), nullable=False, default="")
    university = Column(String(120), nullable=False, default="")
    major = Column(String(120), nullable=False, default="")
    graduation_year = Column(Integer, nullable=True)
    microsoft_oid = deferred(Column(String(64), unique=True, nullable=True, index=True))
    microsoft_tid = deferred(Column(String(64), nullable=True, index=True))
    roll_number = deferred(Column(String(40), unique=True, nullable=True, index=True))
    department_id = deferred(
        Column(
            Integer, ForeignKey("departments.id", ondelete="SET NULL"), nullable=True, index=True
        )
    )
    account_status = deferred(
        Column(String(20), nullable=False, default="active", server_default="active", index=True)
    )
    last_login_at = deferred(Column(DateTime, nullable=True))
    is_verified = Column(Boolean, nullable=False, default=False)
    verification_code = Column(String(12), nullable=True)
    created_at = Column(DateTime, nullable=False, default=utcnow)
    updated_at = Column(DateTime, nullable=False, default=utcnow, onupdate=utcnow)

    preferences = relationship(
        "UserPreference",
        back_populates="user",
        uselist=False,
        cascade="all, delete-orphan",
    )
    department = relationship("Department", back_populates="users")
    user_roles = relationship(
        "UserRole",
        foreign_keys="UserRole.user_id",
        back_populates="user",
        cascade="all, delete-orphan",
    )
    posts = relationship("Post", back_populates="author", cascade="all, delete-orphan")


class UserPreference(Base):
    __tablename__ = "user_preferences"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
        index=True,
    )
    accent_color = Column(String(7), nullable=False, default="#D4AF37")
    theme_mode = Column(String(16), nullable=False, default="light")
    onboarding_completed = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime, nullable=False, default=utcnow)
    updated_at = Column(DateTime, nullable=False, default=utcnow, onupdate=utcnow)

    user = relationship("User", back_populates="preferences")


class Follow(Base):
    __tablename__ = "follows"
    __table_args__ = (
        UniqueConstraint("follower_id", "following_id", name="uq_follows_pair"),
    )

    id = Column(Integer, primary_key=True, index=True)
    follower_id = Column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    following_id = Column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    created_at = Column(DateTime, nullable=False, default=utcnow)


class Post(Base):
    __tablename__ = "posts"

    id = Column(Integer, primary_key=True, index=True)
    author_id = Column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    title = Column(String(180), nullable=False)
    content = Column(Text, nullable=False)
    category = Column(String(40), nullable=False, default="Achievement")
    tags = Column(String(255), nullable=False, default="")
    is_pinned = Column(Boolean, nullable=False, default=False, server_default=false())
    community_id = Column(
        Integer, ForeignKey("communities.id", ondelete="SET NULL"), nullable=True, index=True
    )
    created_at = Column(DateTime, nullable=False, default=utcnow, index=True)
    updated_at = Column(DateTime, nullable=False, default=utcnow, onupdate=utcnow)

    author = relationship("User", back_populates="posts")
    community = relationship("Community", back_populates="posts")
    likes = relationship("PostLike", back_populates="post", cascade="all, delete-orphan")
    bookmarks = relationship(
        "PostBookmark", back_populates="post", cascade="all, delete-orphan"
    )
    comments = relationship(
        "Comment", back_populates="post", cascade="all, delete-orphan"
    )
    poll_options = relationship(
        "PollOption",
        back_populates="post",
        order_by="PollOption.id.asc()",
        cascade="all, delete-orphan",
    )
    poll_votes = relationship(
        "PollVote", back_populates="post", cascade="all, delete-orphan"
    )
    media_assets = relationship(
        "MediaAsset",
        back_populates="post",
        order_by="MediaAsset.id.asc()",
        cascade="all, delete-orphan",
    )


class Community(Base):
    __tablename__ = "communities"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(80), unique=True, nullable=False)
    slug = Column(String(90), unique=True, nullable=False, index=True)
    description = Column(String(300), nullable=False, default="")
    category = Column(String(40), nullable=False, default="Club")
    created_by = Column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at = Column(DateTime, nullable=False, default=utcnow)

    members = relationship(
        "CommunityMember", back_populates="community", cascade="all, delete-orphan"
    )
    posts = relationship("Post", back_populates="community")


class CommunityMember(Base):
    __tablename__ = "community_members"
    __table_args__ = (
        UniqueConstraint("community_id", "user_id", name="uq_community_member_pair"),
    )

    id = Column(Integer, primary_key=True, index=True)
    community_id = Column(
        Integer, ForeignKey("communities.id", ondelete="CASCADE"), nullable=False, index=True
    )
    user_id = Column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    joined_at = Column(DateTime, nullable=False, default=utcnow)

    community = relationship("Community", back_populates="members")
    user = relationship("User")


class PollOption(Base):
    __tablename__ = "poll_options"

    id = Column(Integer, primary_key=True, index=True)
    post_id = Column(
        Integer, ForeignKey("posts.id", ondelete="CASCADE"), nullable=False, index=True
    )
    text = Column(String(140), nullable=False)

    post = relationship("Post", back_populates="poll_options")
    votes = relationship("PollVote", back_populates="option", cascade="all, delete-orphan")


class PollVote(Base):
    __tablename__ = "poll_votes"
    __table_args__ = (
        UniqueConstraint("post_id", "user_id", name="uq_poll_vote_post_user"),
    )

    id = Column(Integer, primary_key=True, index=True)
    post_id = Column(
        Integer, ForeignKey("posts.id", ondelete="CASCADE"), nullable=False, index=True
    )
    option_id = Column(
        Integer, ForeignKey("poll_options.id", ondelete="CASCADE"), nullable=False, index=True
    )
    user_id = Column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    created_at = Column(DateTime, nullable=False, default=utcnow)

    post = relationship("Post", back_populates="poll_votes")
    option = relationship("PollOption", back_populates="votes")
    user = relationship("User")


class PostLike(Base):
    __tablename__ = "post_likes"
    __table_args__ = (
        UniqueConstraint("post_id", "user_id", name="uq_post_likes_pair"),
    )

    id = Column(Integer, primary_key=True, index=True)
    post_id = Column(
        Integer, ForeignKey("posts.id", ondelete="CASCADE"), nullable=False, index=True
    )
    user_id = Column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    created_at = Column(DateTime, nullable=False, default=utcnow)

    post = relationship("Post", back_populates="likes")


class PostBookmark(Base):
    __tablename__ = "post_bookmarks"
    __table_args__ = (
        UniqueConstraint("post_id", "user_id", name="uq_post_bookmarks_pair"),
    )

    id = Column(Integer, primary_key=True, index=True)
    post_id = Column(
        Integer, ForeignKey("posts.id", ondelete="CASCADE"), nullable=False, index=True
    )
    user_id = Column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    created_at = Column(DateTime, nullable=False, default=utcnow)

    post = relationship("Post", back_populates="bookmarks")


class Comment(Base):
    __tablename__ = "comments"

    id = Column(Integer, primary_key=True, index=True)
    post_id = Column(
        Integer, ForeignKey("posts.id", ondelete="CASCADE"), nullable=False, index=True
    )
    author_id = Column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    content = Column(Text, nullable=False)
    created_at = Column(DateTime, nullable=False, default=utcnow)

    post = relationship("Post", back_populates="comments")
    author = relationship("User")


class Conversation(Base):
    __tablename__ = "conversations"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), nullable=True)
    is_group = Column(Boolean, nullable=False, default=False)
    created_by = Column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    created_at = Column(DateTime, nullable=False, default=utcnow)

    members = relationship(
        "ConversationMember",
        back_populates="conversation",
        cascade="all, delete-orphan",
    )
    messages = relationship(
        "Message", back_populates="conversation", cascade="all, delete-orphan"
    )


class ConversationMember(Base):
    __tablename__ = "conversation_members"
    __table_args__ = (
        UniqueConstraint(
            "conversation_id", "user_id", name="uq_conversation_members_pair"
        ),
    )

    id = Column(Integer, primary_key=True, index=True)
    conversation_id = Column(
        Integer,
        ForeignKey("conversations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    user_id = Column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    joined_at = Column(DateTime, nullable=False, default=utcnow)
    last_read_message_id = Column(Integer, nullable=True)

    conversation = relationship("Conversation", back_populates="members")
    user = relationship("User")


class Message(Base):
    __tablename__ = "messages"
    __table_args__ = (
        Index("ix_messages_conv_id_id", "conversation_id", "id"),
        Index("ix_messages_conv_created", "conversation_id", "created_at"),
    )

    id = Column(Integer, primary_key=True, index=True)
    conversation_id = Column(
        Integer,
        ForeignKey("conversations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    sender_id = Column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    content = Column(Text, nullable=False, default="")
    message_type = Column(String(16), nullable=False, default="text")
    voice_duration_sec = Column(Integer, nullable=True)
    audio_data = Column(Text().with_variant(MEDIUMTEXT, "mysql"), nullable=True)
    reply_to_id = Column(
        Integer, ForeignKey("messages.id", ondelete="SET NULL"), nullable=True, index=True
    )
    shared_post_id = Column(
        Integer, ForeignKey("posts.id", ondelete="SET NULL"), nullable=True, index=True
    )
    is_deleted = Column(Boolean, nullable=False, default=False, server_default=false())
    created_at = Column(DateTime, nullable=False, default=utcnow, index=True)

    conversation = relationship("Conversation", back_populates="messages")
    sender = relationship("User")
    reply_to = relationship("Message", remote_side=[id], uselist=False)
    shared_post = relationship("Post")
    reactions = relationship(
        "MessageReaction",
        back_populates="message",
        cascade="all, delete-orphan",
    )
    media_assets = relationship(
        "MediaAsset",
        back_populates="message",
        order_by="MediaAsset.id.asc()",
        cascade="all, delete-orphan",
    )


class MessageReaction(Base):
    __tablename__ = "message_reactions"
    __table_args__ = (
        UniqueConstraint(
            "message_id", "user_id", "emoji", name="uq_message_reaction_user_emoji"
        ),
    )

    id = Column(Integer, primary_key=True, index=True)
    message_id = Column(
        Integer, ForeignKey("messages.id", ondelete="CASCADE"), nullable=False, index=True
    )
    user_id = Column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    emoji = Column(
        String(32).with_variant(mysql.VARCHAR(32, collation="utf8mb4_bin"), "mysql"),
        nullable=False,
    )
    created_at = Column(DateTime, nullable=False, default=utcnow)

    message = relationship("Message", back_populates="reactions")
    user = relationship("User")


class Notification(Base):
    __tablename__ = "notifications"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    actor_id = Column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    type = Column(String(32), nullable=False)
    reference_id = Column(Integer, nullable=True)
    message = Column(String(255), nullable=False)
    is_read = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime, nullable=False, default=utcnow, index=True)

    actor = relationship("User", foreign_keys=[actor_id])


class MediaAsset(Base):
    __tablename__ = "media_assets"

    id = Column(Integer, primary_key=True, index=True)
    uploader_id = Column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    scope = Column(String(16), nullable=False, default="post")  # post | chat
    conversation_id = Column(
        Integer,
        ForeignKey("conversations.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    post_id = Column(
        Integer, ForeignKey("posts.id", ondelete="CASCADE"), nullable=True, index=True
    )
    message_id = Column(
        Integer, ForeignKey("messages.id", ondelete="CASCADE"), nullable=True, index=True
    )
    media_type = Column(String(16), nullable=False)  # image | video
    storage_backend = Column(String(16), nullable=False, default="local")  # local | s3
    storage_key = Column(String(512), unique=True, nullable=False)
    original_filename = Column(String(255), nullable=False)
    mime_type = Column(String(64), nullable=False)
    file_size = Column(Integer, nullable=False)
    width = Column(Integer, nullable=True)
    height = Column(Integer, nullable=True)
    duration = Column(Integer, nullable=True)
    created_at = Column(DateTime, nullable=False, default=utcnow, index=True)

    uploader = relationship("User")
    post = relationship("Post", back_populates="media_assets")
    message = relationship("Message", back_populates="media_assets")


class Story(Base):
    __tablename__ = "stories"
    __table_args__ = (
        Index("ix_stories_author_expires", "author_id", "expires_at"),
    )

    id = Column(Integer, primary_key=True, index=True)
    author_id = Column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    media_asset_id = Column(
        Integer, ForeignKey("media_assets.id", ondelete="CASCADE"), nullable=False, index=True
    )
    post_id = Column(
        Integer, ForeignKey("posts.id", ondelete="SET NULL"), nullable=True, index=True
    )
    caption = Column(String(300), nullable=False, default="")
    created_at = Column(DateTime, nullable=False, default=utcnow, index=True)
    expires_at = Column(DateTime, nullable=False, index=True)

    author = relationship("User")
    media_asset = relationship("MediaAsset")
    post = relationship("Post")
    views = relationship(
        "StoryView",
        back_populates="story",
        cascade="all, delete-orphan",
    )


class StoryView(Base):
    __tablename__ = "story_views"
    __table_args__ = (
        UniqueConstraint("story_id", "viewer_id", name="uq_story_viewer_pair"),
    )

    id = Column(Integer, primary_key=True, index=True)
    story_id = Column(
        Integer, ForeignKey("stories.id", ondelete="CASCADE"), nullable=False, index=True
    )
    viewer_id = Column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    viewed_at = Column(DateTime, nullable=False, default=utcnow)

    story = relationship("Story", back_populates="views")
    viewer = relationship("User")


class UserBlock(Base):
    __tablename__ = "user_blocks"
    __table_args__ = (
        UniqueConstraint("blocker_id", "blocked_id", name="uq_user_blocks_pair"),
    )

    id = Column(Integer, primary_key=True, index=True)
    blocker_id = Column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    blocked_id = Column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    created_at = Column(DateTime, nullable=False, default=utcnow)


class Department(Base):
    __tablename__ = "departments"

    id = Column(Integer, primary_key=True, index=True)
    code = Column(String(20), unique=True, nullable=False, index=True)
    name = Column(String(120), unique=True, nullable=False)
    created_at = Column(DateTime, nullable=False, default=utcnow)

    users = relationship("User", back_populates="department")


class Role(Base):
    __tablename__ = "roles"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(32), unique=True, nullable=False, index=True)
    hierarchy_level = Column(Integer, nullable=False, default=10)
    description = Column(String(255), nullable=False, default="")

    role_permissions = relationship(
        "RolePermission", back_populates="role", cascade="all, delete-orphan"
    )


class Permission(Base):
    __tablename__ = "permissions"

    id = Column(Integer, primary_key=True, index=True)
    code = Column(String(64), unique=True, nullable=False, index=True)
    description = Column(String(255), nullable=False, default="")


class RolePermission(Base):
    __tablename__ = "role_permissions"
    __table_args__ = (
        UniqueConstraint("role_id", "permission_id", name="uq_role_permissions_pair"),
    )

    id = Column(Integer, primary_key=True, index=True)
    role_id = Column(
        Integer, ForeignKey("roles.id", ondelete="CASCADE"), nullable=False, index=True
    )
    permission_id = Column(
        Integer, ForeignKey("permissions.id", ondelete="CASCADE"), nullable=False, index=True
    )

    role = relationship("Role", back_populates="role_permissions")
    permission = relationship("Permission")


class UserRole(Base):
    __tablename__ = "user_roles"
    __table_args__ = (
        Index("ix_user_roles_user_active", "user_id", "is_active"),
    )

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    role_id = Column(
        Integer, ForeignKey("roles.id", ondelete="CASCADE"), nullable=False, index=True
    )
    department_id = Column(
        Integer, ForeignKey("departments.id", ondelete="SET NULL"), nullable=True
    )
    assigned_by = Column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    is_active = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime, nullable=False, default=utcnow)
    revoked_at = Column(DateTime, nullable=True)
    revoked_by = Column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )

    user = relationship("User", foreign_keys=[user_id], back_populates="user_roles")
    role = relationship("Role")
    department = relationship("Department")


class InvestigationRequest(Base):
    __tablename__ = "investigation_requests"

    id = Column(Integer, primary_key=True, index=True)
    case_code = Column(String(40), unique=True, nullable=False, index=True)
    requested_by = Column(
        Integer, ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    title = Column(String(180), nullable=False)
    reason = Column(Text, nullable=False)
    justification = Column(Text, nullable=False)
    target_user_ids_json = Column(Text, nullable=False, default="[]")
    target_conversation_ids_json = Column(Text, nullable=False, default="[]")
    requested_start_at = Column(DateTime, nullable=False)
    requested_end_at = Column(DateTime, nullable=False)
    status = Column(String(20), nullable=False, default="pending", index=True)
    created_at = Column(DateTime, nullable=False, default=utcnow)


class InvestigationApproval(Base):
    __tablename__ = "investigation_approvals"

    id = Column(Integer, primary_key=True, index=True)
    investigation_id = Column(
        Integer,
        ForeignKey("investigation_requests.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    reviewer_id = Column(
        Integer, ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    decision = Column(String(20), nullable=False)
    notes = Column(Text, nullable=False, default="")
    created_at = Column(DateTime, nullable=False, default=utcnow)


class InvestigationAccessGrant(Base):
    __tablename__ = "investigation_access_grants"
    __table_args__ = (
        UniqueConstraint(
            "investigation_id",
            "investigator_id",
            "conversation_id",
            name="uq_inv_grant_scope",
        ),
    )

    id = Column(Integer, primary_key=True, index=True)
    investigation_id = Column(
        Integer,
        ForeignKey("investigation_requests.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    investigator_id = Column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    conversation_id = Column(
        Integer, ForeignKey("conversations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    scope_start_at = Column(DateTime, nullable=False)
    scope_end_at = Column(DateTime, nullable=False)
    expires_at = Column(DateTime, nullable=False, index=True)
    revoked_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, nullable=False, default=utcnow)


class InvestigatorCredential(Base):
    __tablename__ = "investigator_credentials"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False
    )
    secret_hash = Column(String(255), nullable=False)
    is_active = Column(Boolean, nullable=False, default=True)
    failed_attempts = Column(Integer, nullable=False, default=0)
    locked_until = Column(DateTime, nullable=True)
    updated_at = Column(DateTime, nullable=False, default=utcnow, onupdate=utcnow)


class AdminActivityLog(Base):
    __tablename__ = "admin_activity_logs"

    id = Column(Integer, primary_key=True, index=True)
    actor_id = Column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    action = Column(String(64), nullable=False, index=True)
    target_type = Column(String(40), nullable=False, default="")
    target_id = Column(String(64), nullable=True)
    metadata_json = Column(Text, nullable=False, default="{}")
    ip_address = Column(String(64), nullable=True)
    user_agent = Column(String(255), nullable=True)
    created_at = Column(DateTime, nullable=False, default=utcnow, index=True)


class MessageAccessLog(Base):
    __tablename__ = "message_access_logs"

    id = Column(Integer, primary_key=True, index=True)
    investigation_id = Column(
        Integer,
        ForeignKey("investigation_requests.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    grant_id = Column(
        Integer,
        ForeignKey("investigation_access_grants.id", ondelete="RESTRICT"),
        nullable=False,
    )
    investigator_id = Column(
        Integer, ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    conversation_id = Column(
        Integer, ForeignKey("conversations.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    ip_address = Column(String(64), nullable=True)
    accessed_at = Column(DateTime, nullable=False, default=utcnow, index=True)


# ---------- Super Admin System ----------

class SuperAdminSession(Base):
    __tablename__ = "super_admin_sessions"

    id = Column(Integer, primary_key=True, index=True)
    token_hash = Column(String(64), unique=True, nullable=False, index=True)
    csrf_token_hash = Column(String(64), nullable=False)
    admin_email = Column(String(255), nullable=False, index=True)
    ip_address = Column(String(64), nullable=True)
    user_agent = Column(String(255), nullable=True)
    created_at = Column(DateTime, nullable=False, default=utcnow)
    last_seen_at = Column(DateTime, nullable=False, default=utcnow)
    expires_at = Column(DateTime, nullable=False, index=True)
    revoked_at = Column(DateTime, nullable=True, index=True)


class SuperAdminLoginAttempt(Base):
    __tablename__ = "super_admin_login_attempts"

    id = Column(Integer, primary_key=True, index=True)
    attempt_key = Column(String(64), unique=True, nullable=False, index=True)
    failed_attempts = Column(Integer, nullable=False, default=0)
    window_started_at = Column(DateTime, nullable=False, default=utcnow)
    locked_until = Column(DateTime, nullable=True, index=True)
    updated_at = Column(DateTime, nullable=False, default=utcnow, onupdate=utcnow)


class InternalCategory(Base):
    __tablename__ = "internal_categories"

    id = Column(Integer, primary_key=True, index=True)
    slug = Column(String(64), unique=True, nullable=False, index=True)
    name = Column(String(120), unique=True, nullable=False)
    description = Column(String(255), nullable=False, default="")
    is_active = Column(Boolean, nullable=False, default=True)
    created_by_email = Column(String(255), nullable=False, default="")
    created_at = Column(DateTime, nullable=False, default=utcnow)
    updated_at = Column(DateTime, nullable=False, default=utcnow, onupdate=utcnow)


class SystemConfig(Base):
    __tablename__ = "system_configs"

    id = Column(Integer, primary_key=True, index=True)
    config_key = Column(String(100), unique=True, nullable=False, index=True)
    value_json = Column(Text, nullable=False, default="{}")
    description = Column(String(255), nullable=False, default="")
    is_sensitive = Column(Boolean, nullable=False, default=False)
    updated_by_email = Column(String(255), nullable=False, default="")
    updated_at = Column(DateTime, nullable=False, default=utcnow, onupdate=utcnow)


class SecurityAuditLog(Base):
    __tablename__ = "security_audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    event_type = Column(String(64), nullable=False, index=True)
    actor_type = Column(String(24), nullable=False, default="anonymous", index=True)
    actor_id = Column(Integer, nullable=True, index=True)
    actor_email = Column(String(255), nullable=True)
    target_type = Column(String(40), nullable=False, default="")
    target_id = Column(String(64), nullable=True)
    metadata_json = Column(Text, nullable=False, default="{}")
    ip_address = Column(String(64), nullable=True)
    user_agent = Column(String(255), nullable=True)
    created_at = Column(DateTime, nullable=False, default=utcnow, index=True)
