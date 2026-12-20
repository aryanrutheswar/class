from collections import defaultdict
import time
from typing import Dict, List, Optional
from pathlib import Path

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    Header,
    HTTPException,
    Query,
    Request,
    UploadFile,
    status,
)
from fastapi.responses import FileResponse, StreamingResponse
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import get_db
from app.models import ConversationMember, MediaAsset, User
from app.schemas import (
    ConfirmUploadRequest,
    MediaAssetResponse,
    PresignUploadRequest,
)
from app.security import decode_access_token, get_verified_user
from app.storage import (
    ALLOWED_EXTENSIONS,
    build_storage_key,
    detect_media_from_bytes,
    ensure_s3_bucket_cors,
    extract_image_dimensions,
    get_s3_bucket,
    get_s3_client,
    resolve_storage_backend,
    safe_local_path,
    sanitize_filename,
    serialize_media_asset,
    supabase_create_signed_upload_url,
    supabase_create_signed_url,
    supabase_delete_object,
    supabase_head_and_peek,
    supabase_upload_bytes,
)

router = APIRouter(prefix="/api/media", tags=["media"])

_UPLOAD_TIMESTAMPS: Dict[int, List[float]] = defaultdict(list)


def _enforce_rate_limit(user_id: int) -> None:
    settings = get_settings()
    now = time.monotonic()
    window = [t for t in _UPLOAD_TIMESTAMPS[user_id] if now - t < 60.0]
    if len(window) >= settings.upload_rate_limit_per_minute:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Upload rate limit exceeded. Please wait a minute and try again.",
        )
    window.append(now)
    _UPLOAD_TIMESTAMPS[user_id] = window


def _verify_chat_membership(
    db: Session, user_id: int, conversation_id: Optional[int]
) -> None:
    if conversation_id is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="conversation_id is required for chat media",
        )
    member = (
        db.query(ConversationMember)
        .filter(
            ConversationMember.conversation_id == conversation_id,
            ConversationMember.user_id == user_id,
        )
        .first()
    )
    if not member:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not a member of this conversation",
        )


def _check_size_limit(media_type: str, file_size: int) -> None:
    settings = get_settings()
    if file_size <= 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Empty file is not allowed"
        )
    if media_type == "image" and file_size > settings.max_image_size_bytes:
        limit_mb = settings.max_image_size_bytes // (1024 * 1024)
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail=f"Image exceeds maximum size of {limit_mb} MB",
        )
    if media_type == "video" and file_size > settings.max_video_size_bytes:
        limit_mb = settings.max_video_size_bytes // (1024 * 1024)
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail=f"Video exceeds maximum size of {limit_mb} MB",
        )


@router.get("/config")
def get_media_config(current_user: User = Depends(get_verified_user)):
    settings = get_settings()
    backend = resolve_storage_backend()
    return {
        "storage_backend": backend,
        "direct_upload_supported": backend in ("s3", "supabase"),
        "max_image_size_bytes": settings.max_image_size_bytes,
        "max_video_size_bytes": settings.max_video_size_bytes,
        "max_post_images": settings.max_post_images,
        "allowed_image_mimes": ["image/jpeg", "image/png", "image/webp", "image/gif"],
        "allowed_video_mimes": ["video/mp4", "video/webm", "video/quicktime"],
    }


@router.post(
    "/upload", response_model=MediaAssetResponse, status_code=status.HTTP_201_CREATED
)
async def upload_media(
    file: UploadFile = File(...),
    scope: str = Form("post"),
    conversation_id: Optional[int] = Form(None),
    duration: Optional[int] = Form(None),
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    if scope not in ("post", "chat", "avatar", "story"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid media scope"
        )
    if scope == "chat":
        _verify_chat_membership(db, current_user.id, conversation_id)

    _enforce_rate_limit(current_user.id)
    backend = resolve_storage_backend()
    settings = get_settings()

    # Read up to max_video_size_bytes + 1 to enforce hard limit without unbounded RAM
    hard_cap = settings.max_video_size_bytes + 1
    data = await file.read(hard_cap)
    if len(data) > settings.max_video_size_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail="Uploaded file exceeds maximum allowed size",
        )

    detected = detect_media_from_bytes(data[:64])
    if detected is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported or invalid media file. Allowed: JPG, PNG, WEBP, GIF, MP4, WEBM, MOV.",
        )

    mime_type, media_type, ext = detected
    if scope == "avatar" and mime_type not in ("image/jpeg", "image/png", "image/webp"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Profile pictures must be JPG, JPEG, PNG, or WEBP.",
        )
    _check_size_limit(media_type, len(data))

    width, height = (None, None)
    if media_type == "image":
        width, height = extract_image_dimensions(data)
        if width is None or height is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Corrupted or unreadable image file",
            )

    safe_name = sanitize_filename(file.filename or f"upload{ext}")
    storage_key = build_storage_key(scope, current_user.id, ext)

    if backend == "supabase":
        supabase_upload_bytes(storage_key, data, mime_type)
    elif backend == "s3":
        client = get_s3_client()
        client.put_object(
            Bucket=get_s3_bucket(),
            Key=storage_key,
            Body=data,
            ContentType=mime_type,
        )
    else:
        dest = safe_local_path(storage_key)
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(data)

    asset = MediaAsset(
        uploader_id=current_user.id,
        scope=scope,
        conversation_id=conversation_id if scope == "chat" else None,
        media_type=media_type,
        storage_backend=backend,
        storage_key=storage_key,
        original_filename=safe_name,
        mime_type=mime_type,
        file_size=len(data),
        width=width,
        height=height,
        duration=duration if media_type == "video" else None,
    )
    db.add(asset)
    db.commit()
    db.refresh(asset)
    return serialize_media_asset(asset)


@router.post("/presign")
def presign_media_upload(
    payload: PresignUploadRequest,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    backend = resolve_storage_backend()
    if backend not in ("s3", "supabase"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Presigned direct uploads are only used when cloud storage is active",
        )
    if payload.scope == "chat":
        _verify_chat_membership(db, current_user.id, payload.conversation_id)

    _enforce_rate_limit(current_user.id)

    ext = Path(payload.filename).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported file extension",
        )
    mime_type, media_type = ALLOWED_EXTENSIONS[ext]
    if payload.scope == "avatar" and mime_type not in (
        "image/jpeg",
        "image/png",
        "image/webp",
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Profile pictures must be JPG, JPEG, PNG, or WEBP.",
        )
    _check_size_limit(media_type, payload.file_size)

    storage_key = build_storage_key(payload.scope, current_user.id, ext)
    if backend == "supabase":
        upload_url = supabase_create_signed_upload_url(storage_key)
    else:
        ensure_s3_bucket_cors()
        client = get_s3_client()
        upload_url = client.generate_presigned_url(
            "put_object",
            Params={
                "Bucket": get_s3_bucket(),
                "Key": storage_key,
                "ContentType": mime_type,
            },
            ExpiresIn=600,
        )
    return {
        "upload_url": upload_url,
        "storage_key": storage_key,
        "mime_type": mime_type,
        "media_type": media_type,
    }


@router.post(
    "/confirm", response_model=MediaAssetResponse, status_code=status.HTTP_201_CREATED
)
def confirm_presigned_upload(
    payload: ConfirmUploadRequest,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    backend = resolve_storage_backend()
    if backend not in ("s3", "supabase"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cloud storage is not active",
        )
    expected_prefix = f"{payload.scope}/{current_user.id}/"
    if not payload.storage_key.startswith(expected_prefix):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid storage key ownership",
        )
    if payload.scope == "chat":
        _verify_chat_membership(db, current_user.id, payload.conversation_id)

    if backend == "supabase":
        file_size, header_bytes = supabase_head_and_peek(payload.storage_key)
    else:
        ensure_s3_bucket_cors()
        client = get_s3_client()
        bucket = get_s3_bucket()
        try:
            head = client.head_object(Bucket=bucket, Key=payload.storage_key)
            file_size = int(head["ContentLength"])
            obj_range = client.get_object(
                Bucket=bucket, Key=payload.storage_key, Range="bytes=0-63"
            )
            header_bytes = obj_range["Body"].read(64)
        except Exception:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Uploaded object not found in storage",
            )

    detected = detect_media_from_bytes(header_bytes)
    if detected is None:
        if backend == "supabase":
            supabase_delete_object(payload.storage_key)
        else:
            client.delete_object(Bucket=bucket, Key=payload.storage_key)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file failed content validation and was rejected",
        )

    mime_type, media_type, _ = detected
    if payload.scope == "avatar" and mime_type not in (
        "image/jpeg",
        "image/png",
        "image/webp",
    ):
        if backend == "supabase":
            supabase_delete_object(payload.storage_key)
        else:
            client.delete_object(Bucket=bucket, Key=payload.storage_key)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Profile pictures must be JPG, JPEG, PNG, or WEBP.",
        )
    try:
        _check_size_limit(media_type, file_size)
    except HTTPException:
        if backend == "supabase":
            supabase_delete_object(payload.storage_key)
        else:
            client.delete_object(Bucket=bucket, Key=payload.storage_key)
        raise

    asset = MediaAsset(
        uploader_id=current_user.id,
        scope=payload.scope,
        conversation_id=payload.conversation_id if payload.scope == "chat" else None,
        media_type=media_type,
        storage_backend=backend,
        storage_key=payload.storage_key,
        original_filename=sanitize_filename(payload.original_filename),
        mime_type=mime_type,
        file_size=file_size,
        width=payload.width,
        height=payload.height,
        duration=payload.duration if media_type == "video" else None,
    )
    db.add(asset)
    db.commit()
    db.refresh(asset)
    return serialize_media_asset(asset)


@router.get("/{media_id}/file")
def get_media_file(
    media_id: int,
    request: Request,
    download: int = Query(default=0),
    token: Optional[str] = Query(default=None),
    authorization: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
):
    raw_token = None
    if authorization and authorization.lower().startswith("bearer "):
        raw_token = authorization.split(" ", 1)[1].strip()
    elif token:
        raw_token = token.strip()

    user_id = decode_access_token(raw_token) if raw_token else None
    if user_id is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required to access media",
        )

    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid user token"
        )

    asset = db.query(MediaAsset).filter(MediaAsset.id == media_id).first()
    if not asset:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Media not found"
        )

    if asset.scope == "chat":
        _verify_chat_membership(db, user.id, asset.conversation_id)

    range_header = request.headers.get("range")
    base_headers = {
        "Accept-Ranges": "bytes",
        "Cache-Control": "private, max-age=300",
    }
    if download:
        base_headers["Content-Disposition"] = (
            f'attachment; filename="{asset.original_filename}"'
        )

    if asset.storage_backend == "supabase":
        import urllib.request

        signed_url = supabase_create_signed_url(
            asset.storage_key,
            expires_in=300,
            download_filename=asset.original_filename if download else None,
        )
        sb_req = urllib.request.Request(signed_url, method="GET")
        if range_header:
            sb_req.add_header("Range", range_header)
        try:
            resp = urllib.request.urlopen(sb_req, timeout=30)
        except urllib.error.HTTPError as exc:
            raise HTTPException(
                status_code=exc.code if exc.code in (404, 416) else status.HTTP_502_BAD_GATEWAY,
                detail=f"Media unavailable ({exc.code})",
            ) from exc
        resp_headers = dict(base_headers)
        for h in ("Content-Length", "Content-Range"):
            val = resp.headers.get(h)
            if val:
                resp_headers[h] = val

        def _sb_stream():
            try:
                while True:
                    chunk = resp.read(65536)
                    if not chunk:
                        break
                    yield chunk
            finally:
                resp.close()

        return StreamingResponse(
            _sb_stream(),
            status_code=resp.status,
            media_type=asset.mime_type,
            headers=resp_headers,
        )

    if asset.storage_backend == "s3":
        client = get_s3_client()
        params = {"Bucket": get_s3_bucket(), "Key": asset.storage_key}
        if range_header:
            params["Range"] = range_header
        try:
            obj = client.get_object(**params)
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Media file not found"
            ) from exc

        resp_headers = dict(base_headers)
        if obj.get("ContentLength") is not None:
            resp_headers["Content-Length"] = str(obj["ContentLength"])
        if obj.get("ContentRange"):
            resp_headers["Content-Range"] = obj["ContentRange"]
        status_code = (
            status.HTTP_206_PARTIAL_CONTENT
            if range_header and obj.get("ContentRange")
            else status.HTTP_200_OK
        )
        body = obj["Body"]

        def _s3_stream():
            try:
                for chunk in body.iter_chunks(chunk_size=65536):
                    if chunk:
                        yield chunk
            finally:
                body.close()

        return StreamingResponse(
            _s3_stream(),
            status_code=status_code,
            media_type=asset.mime_type,
            headers=resp_headers,
        )

    path = safe_local_path(asset.storage_key)
    if not path.is_file():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Media file missing"
        )

    headers = {}
    if download:
        headers["Content-Disposition"] = (
            f'attachment; filename="{asset.original_filename}"'
        )
    return FileResponse(
        path=path,
        media_type=asset.mime_type,
        headers=headers,
    )
