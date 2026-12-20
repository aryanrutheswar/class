import io
import json
import os
import re
import urllib.error
import urllib.parse
import urllib.request
import uuid
from pathlib import Path
from typing import Optional, Tuple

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
    explicit = (
        settings.s3_bucket
        or os.getenv("S3_BUCKET", "")
        or os.getenv("AWS_S3_BUCKET", "")
        or os.getenv("MEDIA_S3_BUCKET", "")
    ).strip()
    if explicit:
        return explicit
    endpoint = (settings.aws_endpoint_url_s3 or os.getenv("AWS_ENDPOINT_URL_S3") or "").strip()
    if "neon.tech" in endpoint:
        return "assets"
    return ""


def get_supabase_config() -> Tuple[str, str, str]:
    settings = get_settings()
    raw_url = (
        settings.supabase_url
        or os.getenv("SUPABASE_URL")
        or os.getenv("NEXT_PUBLIC_SUPABASE_URL")
        or ""
    ).strip()
    for suffix in ("/storage/v1/s3", "/rest/v1"):
        if raw_url.endswith(suffix):
            raw_url = raw_url[: -len(suffix)]
    raw_url = raw_url.rstrip("/")
    if ".storage.supabase.co" in raw_url:
        raw_url = raw_url.replace(".storage.supabase.co", ".supabase.co")

    secret_key = (
        settings.supabase_secret_key
        or os.getenv("SUPABASE_SECRET_KEY")
        or os.getenv("SUPABASE_SERVICE_ROLE_KEY")
        or ""
    ).strip()
    bucket = (
        settings.supabase_bucket
        or os.getenv("SUPABASE_BUCKET")
        or os.getenv("SUPABASE_STORAGE_BUCKET")
        or "classconnect-media"
    ).strip()
    return raw_url, secret_key, bucket


def ensure_supabase_bucket() -> None:
    sb_url, sb_key, sb_bucket = get_supabase_config()
    if not (sb_url and sb_key and sb_bucket):
        return
    req = urllib.request.Request(
        f"{sb_url}/storage/v1/bucket",
        data=json.dumps({"id": sb_bucket, "name": sb_bucket, "public": False}).encode(
            "utf-8"
        ),
        method="POST",
        headers={
            "Authorization": f"Bearer {sb_key}",
            "apikey": sb_key,
            "Content-Type": "application/json",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            resp.read()
    except Exception:
        pass


def resolve_storage_backend() -> str:
    settings = get_settings()
    mode = (settings.media_storage_backend or "auto").strip().lower()
    bucket = get_s3_bucket()
    has_s3_creds = bool(
        (settings.aws_access_key_id or os.getenv("AWS_ACCESS_KEY_ID"))
        and (settings.aws_secret_access_key or os.getenv("AWS_SECRET_ACCESS_KEY"))
        and bucket
    )
    sb_url, sb_key, sb_bucket = get_supabase_config()
    has_supabase_creds = bool(sb_url and sb_key and sb_bucket)

    if mode == "supabase":
        if not has_supabase_creds:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Supabase storage selected but SUPABASE_URL, SUPABASE_SECRET_KEY, or SUPABASE_BUCKET is missing.",
            )
        return "supabase"

    if mode == "s3":
        if not has_s3_creds:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="S3 storage selected but S3_BUCKET or AWS credentials are missing.",
            )
        return "s3"

    if mode == "auto":
        if has_s3_creds:
            return "s3"
        if has_supabase_creds:
            return "supabase"
        if os.getenv("VERCEL"):
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Persistent object storage (SUPABASE_URL/SUPABASE_SECRET_KEY/SUPABASE_BUCKET or S3 credentials) is required in production.",
            )
        return "local"

    if os.getenv("VERCEL"):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Local filesystem storage is disabled on Vercel serverless deployments.",
        )
    return "local"


def supabase_upload_bytes(storage_key: str, data: bytes, mime_type: str) -> None:
    sb_url, sb_key, sb_bucket = get_supabase_config()
    encoded_key = urllib.parse.quote(storage_key, safe="/")
    endpoint = f"{sb_url}/storage/v1/object/{urllib.parse.quote(sb_bucket)}/{encoded_key}"
    headers = {
        "Authorization": f"Bearer {sb_key}",
        "apikey": sb_key,
        "Content-Type": mime_type or "application/octet-stream",
        "x-upsert": "true",
    }
    for attempt in range(2):
        req = urllib.request.Request(endpoint, data=data, method="POST", headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=60) as resp:
                resp.read()
            return
        except urllib.error.HTTPError as exc:
            body = exc.read().decode("utf-8", errors="ignore")
            if attempt == 0 and ("NoSuchBucket" in body or "Bucket not found" in body):
                ensure_supabase_bucket()
                continue
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"Supabase upload failed ({exc.code}): {body or exc.reason}",
            ) from exc
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"Supabase upload failed: {exc}",
            ) from exc


def supabase_create_signed_url(
    storage_key: str, expires_in: int = 300, download_filename: Optional[str] = None
) -> str:
    sb_url, sb_key, sb_bucket = get_supabase_config()
    encoded_key = urllib.parse.quote(storage_key, safe="/")
    endpoint = (
        f"{sb_url}/storage/v1/object/sign/"
        f"{urllib.parse.quote(sb_bucket)}/{encoded_key}"
    )
    payload = json.dumps({"expiresIn": expires_in}).encode("utf-8")
    req = urllib.request.Request(
        endpoint,
        data=payload,
        method="POST",
        headers={
            "Authorization": f"Bearer {sb_key}",
            "apikey": sb_key,
            "Content-Type": "application/json",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            parsed = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="ignore")
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Supabase media unavailable ({exc.code}): {body or exc.reason}",
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Supabase signed URL error: {exc}",
        ) from exc

    signed_path = parsed.get("signedURL") or parsed.get("signedUrl") or ""
    if not signed_path:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Supabase did not return a signedURL.",
        )
    if signed_path.startswith("http"):
        full_url = signed_path
    else:
        if not signed_path.startswith("/storage/v1"):
            signed_path = f"/storage/v1{signed_path if signed_path.startswith('/') else '/' + signed_path}"
        full_url = f"{sb_url}{signed_path}"

    if download_filename:
        sep = "&" if "?" in full_url else "?"
        full_url = f"{full_url}{sep}download={urllib.parse.quote(download_filename)}"
    return full_url


def supabase_create_signed_upload_url(storage_key: str) -> str:
    sb_url, sb_key, sb_bucket = get_supabase_config()
    encoded_key = urllib.parse.quote(storage_key, safe="/")
    endpoint = (
        f"{sb_url}/storage/v1/object/upload/sign/"
        f"{urllib.parse.quote(sb_bucket)}/{encoded_key}"
    )
    req = urllib.request.Request(
        endpoint,
        data=b"{}",
        method="POST",
        headers={
            "Authorization": f"Bearer {sb_key}",
            "apikey": sb_key,
            "x-upsert": "true",
            "Content-Type": "application/json",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            parsed = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="ignore")
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Supabase signed upload URL failed ({exc.code}): {body or exc.reason}",
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Supabase signed upload URL error: {exc}",
        ) from exc

    rel_url = parsed.get("url") or parsed.get("signedURL") or ""
    if not rel_url:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Supabase did not return a signed upload URL.",
        )
    if rel_url.startswith("http"):
        return rel_url
    if not rel_url.startswith("/storage/v1"):
        rel_url = f"/storage/v1{rel_url if rel_url.startswith('/') else '/' + rel_url}"
    return f"{sb_url}{rel_url}"


def supabase_head_and_peek(storage_key: str) -> Tuple[int, bytes]:
    signed_url = supabase_create_signed_url(storage_key, expires_in=60)
    req = urllib.request.Request(
        signed_url,
        method="GET",
        headers={"Range": "bytes=0-63"},
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            header_bytes = resp.read(64)
            content_range = resp.headers.get("Content-Range", "")
            if "/" in content_range:
                total_str = content_range.split("/")[-1].strip()
                file_size = int(total_str)
            else:
                file_size = int(resp.headers.get("Content-Length") or len(header_bytes))
            return file_size, header_bytes
    except urllib.error.HTTPError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Uploaded object not found in Supabase storage ({exc.code})",
        ) from exc


def supabase_delete_object(storage_key: str) -> None:
    sb_url, sb_key, sb_bucket = get_supabase_config()
    encoded_key = urllib.parse.quote(storage_key, safe="/")
    endpoint = f"{sb_url}/storage/v1/object/{urllib.parse.quote(sb_bucket)}/{encoded_key}"
    req = urllib.request.Request(
        endpoint,
        method="DELETE",
        headers={
            "Authorization": f"Bearer {sb_key}",
            "apikey": sb_key,
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            resp.read()
    except Exception:
        pass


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


_s3_cors_configured = False


def ensure_s3_bucket_cors() -> None:
    """Configure CORS on the private S3 bucket for exact authorized UniCrew origins."""
    global _s3_cors_configured
    if _s3_cors_configured:
        return
    bucket = get_s3_bucket()
    if not bucket:
        return
    origins = get_settings().cors_origin_list
    if not origins:
        return
    try:
        client = get_s3_client()
        client.put_bucket_cors(
            Bucket=bucket,
            CORSConfiguration={
                "CORSRules": [
                    {
                        "AllowedOrigins": origins,
                        "AllowedMethods": ["GET", "HEAD", "PUT"],
                        "AllowedHeaders": ["Content-Type", "Range", "Authorization"],
                        "ExposeHeaders": [
                            "Content-Range",
                            "Accept-Ranges",
                            "Content-Length",
                            "Content-Type",
                            "ETag",
                        ],
                        "MaxAgeSeconds": 3600,
                    }
                ]
            },
        )
        _s3_cors_configured = True
    except Exception:
        pass


def get_s3_client():
    import boto3
    from botocore.client import Config as BotoConfig

    settings = get_settings()
    endpoint = (settings.aws_endpoint_url_s3 or os.getenv("AWS_ENDPOINT_URL_S3") or "").strip()
    cfg_kwargs = {"signature_version": "s3v4"}
    if endpoint:
        cfg_kwargs["s3"] = {"addressing_style": "path"}
    kwargs = {
        "region_name": settings.aws_region or os.getenv("AWS_REGION") or "us-east-1",
        "aws_access_key_id": settings.aws_access_key_id or os.getenv("AWS_ACCESS_KEY_ID"),
        "aws_secret_access_key": settings.aws_secret_access_key
        or os.getenv("AWS_SECRET_ACCESS_KEY"),
        "config": BotoConfig(**cfg_kwargs),
    }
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
