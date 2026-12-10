import io
import os
import re
import uuid
from pathlib import Path
from typing import Optional, Tuple

import boto3
from botocore.client import Config as BotoConfig
from fastapi import HTTPException, status
from PIL import Image, UnidentifiedImageError

from app.config import get_settings
from app.models import MediaAsset
from app.schemas import MediaAssetResponse

BACKEND_ROOT = Path(__file__).resolve().parent.parent

ALLOWED_EXTENSIONS = {
    ".jpg": ("image/jpeg", "image"),
    ".jpeg": ("image/jpeg", "image"),
    ".png": ("image/png", "image"),
    ".webp": ("image/webp", "image"),
    ".gif": ("image/gif", "image"),
    ".mp4": ("video/mp4", "video"),
    ".webm": ("video/webm", "video"),
    ".mov": ("video/quicktime", "video"),
}


def get_s3_bucket() -> str:
    settings = get_settings()
    return (
        settings.s3_bucket
        or os.getenv("AWS_S3_BUCKET", "")
        or os.getenv("MEDIA_S3_BUCKET", "")
    ).strip()


def resolve_storage_backend() -> str:
    settings = get_settings()
    mode = (settings.media_storage_backend or "auto").strip().lower()
    bucket = get_s3_bucket()
    has_creds = bool(
        (settings.aws_access_key_id or os.getenv("AWS_ACCESS_KEY_ID"))
        and (settings.aws_secret_access_key or os.getenv("AWS_SECRET_ACCESS_KEY"))
        and bucket
    )

    if mode == "s3":
        if not has_creds:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="S3 storage selected but S3_BUCKET or AWS credentials are missing.",
            )
        return "s3"

    if mode == "auto":
        if has_creds:
            return "s3"
        if os.getenv("VERCEL"):
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Persistent object storage (S3_BUCKET, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY) is required in production.",
            )
        return "local"

    if os.getenv("VERCEL"):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Local filesystem storage is disabled on Vercel serverless deployments.",
        )
    return "local"


def get_local_storage_dir() -> Path:
    settings = get_settings()
    base = (BACKEND_ROOT / settings.media_local_dir).resolve()
    base.mkdir(parents=True, exist_ok=True)
    return base


def safe_local_path(storage_key: str) -> Path:
    base = get_local_storage_dir()
    target = (base / storage_key).resolve()
    if not str(target).startswith(str(base)):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid storage key",
        )
    return target


def get_s3_client():
    settings = get_settings()
    kwargs = {
        "region_name": settings.aws_region or os.getenv("AWS_REGION") or "us-east-1",
        "aws_access_key_id": settings.aws_access_key_id or os.getenv("AWS_ACCESS_KEY_ID"),
        "aws_secret_access_key": settings.aws_secret_access_key
        or os.getenv("AWS_SECRET_ACCESS_KEY"),
        "config": BotoConfig(signature_version="s3v4"),
    }
    endpoint = settings.aws_endpoint_url_s3 or os.getenv("AWS_ENDPOINT_URL_S3")
    if endpoint:
        kwargs["endpoint_url"] = endpoint
    return boto3.client("s3", **kwargs)


def sanitize_filename(filename: str) -> str:
    base = Path(filename or "upload").name
    cleaned = re.sub(r"[^a-zA-Z0-9._-]", "_", base).strip("._")
    return (cleaned or "upload")[:180]


def detect_media_from_bytes(header: bytes) -> Optional[Tuple[str, str, str]]:
    """Inspect magic bytes and return (mime_type, media_type, canonical_ext) or None."""
    if len(header) < 12:
        return None

    # Reject obvious text/script/executable payloads
    if header.startswith((b"MZ", b"\x7fELF", b"#!", b"<svg", b"<html", b"<!DOC", b"<script")):
        return None

    if header.startswith(b"\xff\xd8\xff"):
        return ("image/jpeg", "image", ".jpg")
    if header.startswith(b"\x89PNG\r\n\x1a\n"):
        return ("image/png", "image", ".png")
    if header[:4] == b"RIFF" and header[8:12] == b"WEBP":
        return ("image/webp", "image", ".webp")
    if header.startswith((b"GIF87a", b"GIF89a")):
        return ("image/gif", "image", ".gif")
    if header.startswith(b"\x1a\x45\xdf\xa3"):
        return ("video/webm", "video", ".webm")
    if header[4:8] == b"ftyp":
        brand = header[8:12]
        if brand == b"qt  ":
            return ("video/quicktime", "video", ".mov")
        return ("video/mp4", "video", ".mp4")

    return None


def extract_image_dimensions(data: bytes) -> Tuple[Optional[int], Optional[int]]:
    try:
        with Image.open(io.BytesIO(data)) as img:
            img.verify()
        with Image.open(io.BytesIO(data)) as img:
            return img.size
    except (UnidentifiedImageError, OSError, ValueError):
        return (None, None)


def build_storage_key(scope: str, uploader_id: int, ext: str) -> str:
    return f"{scope}/{uploader_id}/{uuid.uuid4().hex}{ext}"


def serialize_media_asset(asset: MediaAsset) -> MediaAssetResponse:
    return MediaAssetResponse(
        id=asset.id,
        media_type=asset.media_type,
        mime_type=asset.mime_type,
        original_filename=asset.original_filename,
        file_size=asset.file_size,
        width=asset.width,
        height=asset.height,
        duration=asset.duration,
        url=f"/api/media/{asset.id}/file",
        download_url=f"/api/media/{asset.id}/file?download=1",
        created_at=asset.created_at,
    )
