import re
from datetime import datetime
from typing import List, Literal, Optional
from urllib.parse import urlparse
from pydantic import BaseModel, EmailStr, Field, field_validator

HEX_COLOR_RE = re.compile(r"^#[0-9A-Fa-f]{6}$")
USERNAME_RE = re.compile(r"^[a-zA-Z0-9_]{3,32}$")
HOST_RE = re.compile(r"^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$")

DEFAULT_ACCENT_COLOR = "#D4AF37"
DEFAULT_THEME_MODE = "light"


def validate_hex_color(value: str) -> str:
    cleaned = value.strip()
    if not HEX_COLOR_RE.match(cleaned):
        raise ValueError("accent_color must be a valid 6-digit HEX color (e.g. #10B981)")
    return cleaned.upper()


# ---------- Preferences ----------

class PreferencesResponse(BaseModel):
    accent_color: str
    theme_mode: Literal["dark", "light", "system"]
    onboarding_completed: bool
    updated_at: datetime

    model_config = {"from_attributes": True}


class PreferencesUpdate(BaseModel):
    model_config = {"extra": "forbid"}

    accent_color: Optional[str] = None
    theme_mode: Optional[Literal["dark", "light", "system"]] = None
    onboarding_completed: Optional[bool] = None

    @field_validator("accent_color")
    @classmethod
    def check_hex(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return v
        return validate_hex_color(v)


# ---------- Auth & Users ----------

class RegisterRequest(BaseModel):
    username: str = Field(min_length=3, max_length=32)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(min_length=2, max_length=100)
    university: str = Field(default="", max_length=120)
    major: str = Field(default="", max_length=120)
    graduation_year: Optional[int] = Field(default=None, ge=1990, le=2040)

    @field_validator("username")
    @classmethod
    def check_username(cls, v: str) -> str:
        cleaned = v.strip().lower()
        if not USERNAME_RE.match(cleaned):
            raise ValueError(
                "Username must be 3-32 characters of letters, numbers, or underscores"
            )
        return cleaned


class VerifyAccountRequest(BaseModel):
    code: str = Field(min_length=4, max_length=12)


class LoginRequest(BaseModel):
    identifier: str = Field(min_length=1, max_length=255)
    password: str = Field(min_length=1, max_length=128)


def normalize_website_url(value: str) -> str:
    cleaned = value.strip()
    if not cleaned:
        return ""
    lowered = cleaned.lower()
    if lowered.startswith(("javascript:", "data:", "vbscript:", "file:")):
        raise ValueError("Unsupported URL scheme")
    if not lowered.startswith(("http://", "https://")):
        cleaned = f"https://{cleaned}"
    parsed = urlparse(cleaned)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise ValueError("Please enter a valid website URL (e.g. https://example.com)")
    hostname = (parsed.hostname or "").strip(".")
    if not hostname or (hostname != "localhost" and not HOST_RE.match(hostname)):
        raise ValueError("Please enter a valid domain name (e.g. https://example.com)")
    return cleaned


class UserSummary(BaseModel):
    id: int
    username: str
    full_name: str
    university: str
    major: str
    graduation_year: Optional[int] = None
    bio: str
    avatar_url: str = ""
    website_url: str = ""

    model_config = {"from_attributes": True}


class UserMe(UserSummary):
    email: str
    is_verified: bool
    account_status: str = "active"
    microsoft_linked: bool = False
    roles: List[str] = []
    created_at: datetime
    preferences: PreferencesResponse


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserMe
    verification_code_hint: Optional[str] = None


class AuthConfigResponse(BaseModel):
    microsoft_enabled: bool
    legacy_login_enabled: bool
    registration_enabled: bool


class MicrosoftCallbackRequest(BaseModel):
    code: str = Field(min_length=1, max_length=4096)
    state: str = Field(min_length=1, max_length=512)


class ProfileUpdateRequest(BaseModel):
    full_name: Optional[str] = Field(default=None, min_length=2, max_length=100)
    username: Optional[str] = Field(default=None, min_length=3, max_length=32)
    bio: Optional[str] = Field(default=None, max_length=500)
    avatar_url: Optional[str] = Field(default=None, max_length=512)
    website_url: Optional[str] = Field(default=None, max_length=512)
    university: Optional[str] = Field(default=None, max_length=120)
    major: Optional[str] = Field(default=None, max_length=120)
    graduation_year: Optional[int] = Field(default=None, ge=1990, le=2040)

    @field_validator("username")
    @classmethod
    def check_username(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return v
        cleaned = v.strip().lower()
        if not USERNAME_RE.match(cleaned):
            raise ValueError(
                "Username must be 3-32 characters of letters, numbers, or underscores"
            )
        return cleaned

    @field_validator("website_url")
    @classmethod
    def check_website_url(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return v
        return normalize_website_url(v)

    @field_validator("avatar_url")
    @classmethod
    def check_avatar_url(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return v
        cleaned = v.strip()
        if cleaned == "":
            return ""
        if not cleaned.startswith("/api/media/"):
            raise ValueError("Invalid avatar media reference")
        return cleaned


class PublicProfileResponse(UserSummary):
    followers_count: int
    following_count: int
    posts_count: int
    is_following: bool
    is_blocked: bool = False
    is_self: bool
    created_at: datetime


# ---------- Media ----------

class MediaAssetResponse(BaseModel):
    id: int
    media_type: Literal["image", "video"]
    mime_type: str
    original_filename: str
    file_size: int
    width: Optional[int] = None
    height: Optional[int] = None
    duration: Optional[int] = None
    url: str
    download_url: str
    created_at: datetime


class PresignUploadRequest(BaseModel):
    filename: str = Field(min_length=1, max_length=255)
    file_size: int = Field(gt=0)
    scope: Literal["post", "chat", "avatar", "story"] = "post"
    conversation_id: Optional[int] = None


class ConfirmUploadRequest(BaseModel):
    storage_key: str = Field(min_length=1, max_length=512)
    original_filename: str = Field(min_length=1, max_length=255)
    scope: Literal["post", "chat", "avatar", "story"] = "post"
    conversation_id: Optional[int] = None
    width: Optional[int] = None
    height: Optional[int] = None
    duration: Optional[int] = None


# ---------- Posts & Comments ----------

class PollOptionResponse(BaseModel):
    id: int
    text: str
    votes_count: int = 0


class PollVoteRequest(BaseModel):
    option_id: int


class CommunityCreateRequest(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    description: str = Field(default="", max_length=300)
    category: str = Field(default="Club", max_length=40)


class CommunityResponse(BaseModel):
    id: int
    name: str
    slug: str
    description: str
    category: str
    members_count: int = 0
    joined_by_me: bool = False
    created_at: datetime


class PostCreateRequest(BaseModel):
    title: str = Field(min_length=3, max_length=180)
    content: str = Field(default="", max_length=4000)
    category: str = Field(default="Achievement", max_length=40)
    tags: str = Field(default="", max_length=255)
    media_ids: List[int] = Field(default_factory=list)
    share_to_story: bool = False
    poll_options: List[str] = Field(default_factory=list)
    community_id: Optional[int] = None


class PostUpdateRequest(BaseModel):
    title: Optional[str] = Field(default=None, min_length=3, max_length=180)
    content: Optional[str] = Field(default=None, max_length=4000)
    category: Optional[str] = Field(default=None, max_length=40)
    tags: Optional[str] = Field(default=None, max_length=255)


class StoryCreateRequest(BaseModel):
    media_id: int
    caption: str = Field(default="", max_length=300)
    post_id: Optional[int] = None


class StoryResponse(BaseModel):
    id: int
    author_id: int
    author: UserSummary
    media: MediaAssetResponse
    post_id: Optional[int] = None
    caption: str
    views_count: int = 0
    created_at: datetime
    expires_at: datetime


class StoryReplyRequest(BaseModel):
    content: str = Field(min_length=1, max_length=1000)


class StoryGroupResponse(BaseModel):
    author: UserSummary
    stories: List[StoryResponse]


class CommentCreateRequest(BaseModel):
    content: str = Field(min_length=1, max_length=1000)


class CommentResponse(BaseModel):
    id: int
    post_id: int
    content: str
    created_at: datetime
    author: UserSummary


class PostResponse(BaseModel):
    id: int
    title: str
    content: str
    category: str
    tags: str
    is_pinned: bool = False
    community_id: Optional[int] = None
    community_name: Optional[str] = None
    created_at: datetime
    author: UserSummary
    likes_count: int
    comments_count: int
    bookmarks_count: int
    liked_by_me: bool
    bookmarked_by_me: bool
    poll_options: List[PollOptionResponse] = Field(default_factory=list)
    my_vote_option_id: Optional[int] = None
    media: List[MediaAssetResponse] = Field(default_factory=list)


# ---------- Messaging ----------

class ConversationCreateRequest(BaseModel):
    member_ids: List[int] = Field(min_length=1)
    name: Optional[str] = Field(default=None, max_length=120)
    is_group: bool = False


class SharedPostPreview(BaseModel):
    id: int
    title: str
    content: str
    category: str
    author: UserSummary
    thumb_url: Optional[str] = None


class MessageReplyPreview(BaseModel):
    id: int
    sender_id: int
    sender_name: str
    content: str
    message_type: str
    is_deleted: bool = False


class MessageReactionSummary(BaseModel):
    emoji: str
    count: int
    reacted_by_me: bool = False


class MessageReactionRequest(BaseModel):
    emoji: str = Field(min_length=1, max_length=16)


class ReadReceiptRequest(BaseModel):
    last_read_message_id: int = Field(ge=1)


class MessageCreateRequest(BaseModel):
    content: str = Field(default="", max_length=4000)
    message_type: Literal["text", "voice", "image", "video"] = "text"
    voice_duration_sec: Optional[int] = Field(default=None, ge=1, le=300)
    audio_data: Optional[str] = None
    media_ids: List[int] = Field(default_factory=list)
    reply_to_id: Optional[int] = None
    shared_post_id: Optional[int] = None


class MessageResponse(BaseModel):
    id: int
    conversation_id: int
    sender_id: int
    sender: UserSummary
    content: str
    message_type: str
    voice_duration_sec: Optional[int] = None
    audio_data: Optional[str] = None
    media: List[MediaAssetResponse] = Field(default_factory=list)
    reply_to: Optional[MessageReplyPreview] = None
    shared_post: Optional[SharedPostPreview] = None
    is_deleted: bool = False
    reactions: List[MessageReactionSummary] = Field(default_factory=list)
    read_by_other: bool = False
    created_at: datetime


class ConversationResponse(BaseModel):
    id: int
    name: Optional[str]
    is_group: bool
    members: List[UserSummary]
    last_message: Optional[MessageResponse] = None
    created_at: datetime


# ---------- Notifications ----------

class NotificationResponse(BaseModel):
    id: int
    type: str
    reference_id: Optional[int] = None
    message: str
    is_read: bool
    created_at: datetime
    actor: UserSummary


class DeleteAccountRequest(BaseModel):
    password: str = Field(..., min_length=1, max_length=128)
