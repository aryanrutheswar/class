from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import case, delete, func, inspect as sa_inspect, or_, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Follow, MediaAsset, Notification, Post, User, UserBlock
from app.schemas import (
    DeleteAccountRequest,
    ProfileUpdateRequest,
    PublicProfileResponse,
    UserSummary,
)
from app.security import (
    get_current_user,
    get_verified_user,
    has_account_status_column,
    verify_password,
)
from app.storage import (
    get_s3_bucket,
    get_s3_client,
    resolve_storage_backend,
    safe_local_path,
    supabase_delete_object,
)

router = APIRouter(prefix="/api/users", tags=["users"])


@router.get("", response_model=List[UserSummary])
def list_students(
    q: Optional[str] = Query(default=None, max_length=80),
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    # Instagram-style discovery: never return all registered users when search is empty
    if not q or not q.strip():
        return []

    cleaned = q.strip().lstrip("@")
    if not cleaned:
        return []
    cleaned_lower = cleaned.lower()
    like = f"%{cleaned}%"
    prefix_like = f"{cleaned}%"

    query = db.query(User).filter(
        User.is_verified.is_(True),
        or_(
            User.username.ilike(like),
            User.full_name.ilike(like),
            User.major.ilike(like),
            User.university.ilike(like),
        ),
    )
    if has_account_status_column(db):
        query = query.filter(User.account_status == "active")
    exact_rank = case(
        (func.lower(User.username) == cleaned_lower, 0),
        (func.lower(User.full_name) == cleaned_lower, 1),
        (User.username.ilike(prefix_like), 2),
        (User.full_name.ilike(prefix_like), 3),
        else_=4,
    )
    return query.order_by(exact_rank, User.full_name.asc()).limit(25).all()


def get_blocked_user_ids(db: Session, user_id: int) -> set[int]:
    """Return user IDs blocked by user_id OR who have blocked user_id."""
    rows = (
        db.query(UserBlock.blocker_id, UserBlock.blocked_id)
        .filter(
            or_(
                UserBlock.blocker_id == user_id,
                UserBlock.blocked_id == user_id,
            )
        )
        .all()
    )
    blocked: set[int] = set()
    for blocker_id, blocked_id in rows:
        if blocker_id == user_id:
            blocked.add(blocked_id)
        else:
            blocked.add(blocker_id)
    return blocked


@router.get("/connections", response_model=List[UserSummary])
def list_connections(
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    """Return only students the current user already follows."""
    blocked_ids = get_blocked_user_ids(db, current_user.id)
    following_ids = [
        row[0]
        for row in db.query(Follow.following_id)
        .filter(Follow.follower_id == current_user.id)
        .all()
        if row[0] not in blocked_ids
    ]
    if not following_ids:
        return []
    conn_q = db.query(User).filter(
        User.id.in_(following_ids), User.is_verified.is_(True)
    )
    if has_account_status_column(db):
        conn_q = conn_q.filter(User.account_status == "active")
    return conn_q.order_by(User.full_name.asc()).limit(20).all()


@router.get("/blocked", response_model=List[UserSummary])
def list_blocked_users(
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    blocked_ids = [
        row[0]
        for row in db.query(UserBlock.blocked_id)
        .filter(UserBlock.blocker_id == current_user.id)
        .all()
    ]
    if not blocked_ids:
        return []
    return (
        db.query(User)
        .filter(User.id.in_(blocked_ids), User.is_verified.is_(True))
        .order_by(User.full_name.asc())
        .all()
    )


@router.put("/me", response_model=UserSummary)
def update_my_profile(
    payload: ProfileUpdateRequest,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    if payload.username is not None and payload.username != current_user.username:
        taken = (
            db.query(User.id)
            .filter(User.username == payload.username, User.id != current_user.id)
            .first()
        )
        if taken:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Username is already taken",
            )
        current_user.username = payload.username
    if payload.full_name is not None:
        current_user.full_name = payload.full_name.strip()
    if payload.bio is not None:
        current_user.bio = payload.bio.strip()
    if payload.avatar_url is not None:
        current_user.avatar_url = payload.avatar_url
    if payload.website_url is not None:
        current_user.website_url = payload.website_url
    if payload.university is not None:
        current_user.university = payload.university.strip()
    if payload.major is not None:
        current_user.major = payload.major.strip()
    if payload.graduation_year is not None:
        current_user.graduation_year = payload.graduation_year

    db.commit()
    db.refresh(current_user)
    return current_user


def _delete_asset_storage_best_effort(asset: MediaAsset) -> None:
    backend = resolve_storage_backend()
    try:
        if backend == "supabase":
            supabase_delete_object(asset.storage_key)
        elif backend == "s3":
            get_s3_client().delete_object(Bucket=get_s3_bucket(), Key=asset.storage_key)
        else:
            local_file = safe_local_path(asset.storage_key)
            if local_file.exists():
                local_file.unlink()
    except Exception:
        pass


@router.post("/me/deactivate")
def deactivate_my_account(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not has_account_status_column(db):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Account deactivation is not available on this database schema.",
        )
    current_user.account_status = "deactivated"
    db.commit()
    return {"deactivated": True, "account_status": "deactivated"}


@router.post("/me/delete")
def delete_my_account(
    payload: DeleteAccountRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not verify_password(payload.password, current_user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Incorrect password. Please enter your current password to permanently delete your account.",
        )

    user_assets = (
        db.query(MediaAsset).filter(MediaAsset.uploader_id == current_user.id).all()
    )
    for asset in user_assets:
        _delete_asset_storage_best_effort(asset)

    try:
        uid = current_user.id
        bind = db.get_bind()
        insp = sa_inspect(bind)

        # Delete dependent records in safe order without triggering ORM cascades on optional 0003 tables
        if insp.has_table("story_views"):
            db.execute(text("DELETE FROM story_views WHERE viewer_id = :uid"), {"uid": uid})
        if insp.has_table("stories"):
            db.execute(text("DELETE FROM stories WHERE author_id = :uid"), {"uid": uid})
        if insp.has_table("message_reactions"):
            db.execute(text("DELETE FROM message_reactions WHERE user_id = :uid"), {"uid": uid})
        if insp.has_table("messages"):
            db.execute(
                text(
                    "UPDATE messages SET reply_to_id = NULL WHERE sender_id = :uid"
                ),
                {"uid": uid},
            )
            db.execute(text("DELETE FROM messages WHERE sender_id = :uid"), {"uid": uid})
        if insp.has_table("conversation_members"):
            db.execute(
                text("DELETE FROM conversation_members WHERE user_id = :uid"),
                {"uid": uid},
            )
        if insp.has_table("conversations"):
            db.execute(
                text("DELETE FROM conversations WHERE created_by = :uid"),
                {"uid": uid},
            )
        if insp.has_table("poll_votes"):
            db.execute(text("DELETE FROM poll_votes WHERE user_id = :uid"), {"uid": uid})
        if insp.has_table("comments"):
            db.execute(text("DELETE FROM comments WHERE author_id = :uid"), {"uid": uid})
        if insp.has_table("post_likes"):
            db.execute(text("DELETE FROM post_likes WHERE user_id = :uid"), {"uid": uid})
        if insp.has_table("post_bookmarks"):
            db.execute(text("DELETE FROM post_bookmarks WHERE user_id = :uid"), {"uid": uid})
        if insp.has_table("posts"):
            db.execute(text("DELETE FROM posts WHERE author_id = :uid"), {"uid": uid})
        if insp.has_table("notifications"):
            db.execute(
                text("DELETE FROM notifications WHERE user_id = :uid OR actor_id = :uid"),
                {"uid": uid},
            )
        if insp.has_table("follows"):
            db.execute(
                text("DELETE FROM follows WHERE follower_id = :uid OR following_id = :uid"),
                {"uid": uid},
            )
        if insp.has_table("user_blocks"):
            db.execute(
                text("DELETE FROM user_blocks WHERE blocker_id = :uid OR blocked_id = :uid"),
                {"uid": uid},
            )
        if insp.has_table("community_members"):
            db.execute(
                text("DELETE FROM community_members WHERE user_id = :uid"),
                {"uid": uid},
            )
        if insp.has_table("communities"):
            db.execute(
                text("UPDATE communities SET created_by = NULL WHERE created_by = :uid"),
                {"uid": uid},
            )
        if insp.has_table("media_assets"):
            db.execute(
                text("DELETE FROM media_assets WHERE uploader_id = :uid"),
                {"uid": uid},
            )
        if insp.has_table("user_preferences"):
            db.execute(
                text("DELETE FROM user_preferences WHERE user_id = :uid"),
                {"uid": uid},
            )
        if insp.has_table("user_roles"):
            db.execute(
                text("UPDATE user_roles SET assigned_by = NULL WHERE assigned_by = :uid"),
                {"uid": uid},
            )
            db.execute(
                text("UPDATE user_roles SET revoked_by = NULL WHERE revoked_by = :uid"),
                {"uid": uid},
            )
            db.execute(text("DELETE FROM user_roles WHERE user_id = :uid"), {"uid": uid})
        if insp.has_table("investigator_credentials"):
            db.execute(
                text("DELETE FROM investigator_credentials WHERE user_id = :uid"),
                {"uid": uid},
            )
        if insp.has_table("investigation_access_grants"):
            db.execute(
                text("DELETE FROM investigation_access_grants WHERE investigator_id = :uid"),
                {"uid": uid},
            )
        if insp.has_table("admin_activity_logs"):
            db.execute(
                text("UPDATE admin_activity_logs SET actor_id = NULL WHERE actor_id = :uid"),
                {"uid": uid},
            )

        db.execute(delete(User).where(User.id == uid))
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Account cannot be deleted because it is referenced by protected audit records.",
        )

    return {"deleted": True}


@router.get("/{username}", response_model=PublicProfileResponse)
def get_profile(
    username: str,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    target = (
        db.query(User).filter(User.username == username.strip().lower()).first()
    )
    if not target or (
        target.id != current_user.id
        and has_account_status_column(db)
        and (getattr(target, "account_status", "active") or "active") != "active"
    ):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Student not found"
        )

    followers_count = db.query(Follow).filter(Follow.following_id == target.id).count()
    following_count = db.query(Follow).filter(Follow.follower_id == target.id).count()
    posts_count = db.query(Post).filter(Post.author_id == target.id).count()
    is_following = (
        db.query(Follow)
        .filter(
            Follow.follower_id == current_user.id,
            Follow.following_id == target.id,
        )
        .first()
        is not None
    )
    is_blocked = (
        db.query(UserBlock.id)
        .filter(
            UserBlock.blocker_id == current_user.id,
            UserBlock.blocked_id == target.id,
        )
        .first()
        is not None
    )

    return PublicProfileResponse(
        id=target.id,
        username=target.username,
        full_name=target.full_name,
        university=target.university,
        major=target.major,
        graduation_year=target.graduation_year,
        bio=target.bio,
        avatar_url=target.avatar_url or "",
        website_url=target.website_url or "",
        followers_count=followers_count,
        following_count=following_count,
        posts_count=posts_count,
        is_following=is_following,
        is_blocked=is_blocked,
        is_self=(target.id == current_user.id),
        created_at=target.created_at,
    )


@router.get("/{username}/followers")
def list_followers(
    username: str,
    q: Optional[str] = Query(default=None, max_length=80),
    limit: int = Query(default=30, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    target = db.query(User).filter(User.username == username.strip().lower()).first()
    if not target or (
        target.id != current_user.id
        and has_account_status_column(db)
        and (getattr(target, "account_status", "active") or "active") != "active"
    ):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Student not found"
        )
    base_q = (
        db.query(User)
        .join(Follow, Follow.follower_id == User.id)
        .filter(Follow.following_id == target.id, User.is_verified.is_(True))
    )
    if has_account_status_column(db):
        base_q = base_q.filter(User.account_status == "active")
    cleaned = (q or "").strip().lstrip("@")
    if cleaned:
        like = f"%{cleaned}%"
        base_q = base_q.filter(
            or_(User.username.ilike(like), User.full_name.ilike(like))
        )
    total = base_q.count()
    rows = base_q.order_by(Follow.created_at.desc()).offset(offset).limit(limit).all()
    return {
        "items": [UserSummary.model_validate(u) for u in rows],
        "total": total,
        "has_more": offset + len(rows) < total,
    }


@router.get("/{username}/following")
def list_following(
    username: str,
    q: Optional[str] = Query(default=None, max_length=80),
    limit: int = Query(default=30, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    target = db.query(User).filter(User.username == username.strip().lower()).first()
    if not target or (
        target.id != current_user.id
        and has_account_status_column(db)
        and (getattr(target, "account_status", "active") or "active") != "active"
    ):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Student not found"
        )
    base_q = (
        db.query(User)
        .join(Follow, Follow.following_id == User.id)
        .filter(Follow.follower_id == target.id, User.is_verified.is_(True))
    )
    if has_account_status_column(db):
        base_q = base_q.filter(User.account_status == "active")
    cleaned = (q or "").strip().lstrip("@")
    if cleaned:
        like = f"%{cleaned}%"
        base_q = base_q.filter(
            or_(User.username.ilike(like), User.full_name.ilike(like))
        )
    total = base_q.count()
    rows = base_q.order_by(Follow.created_at.desc()).offset(offset).limit(limit).all()
    return {
        "items": [UserSummary.model_validate(u) for u in rows],
        "total": total,
        "has_more": offset + len(rows) < total,
    }


@router.post("/{user_id}/follow")
def toggle_follow(
    user_id: int,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    if user_id == current_user.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot follow yourself",
        )
    target = db.query(User).filter(User.id == user_id).first()
    if not target:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Student not found"
        )
    if user_id in get_blocked_user_ids(db, current_user.id):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Cannot follow a blocked user",
        )

    existing = (
        db.query(Follow)
        .filter(
            Follow.follower_id == current_user.id,
            Follow.following_id == user_id,
        )
        .first()
    )
    if existing:
        db.delete(existing)
        db.commit()
        following = False
    else:
        db.add(Follow(follower_id=current_user.id, following_id=user_id))
        db.add(
            Notification(
                user_id=user_id,
                actor_id=current_user.id,
                type="follow",
                reference_id=current_user.id,
                message=f"{current_user.full_name} started following you",
            )
        )
        db.commit()
        following = True

    followers_count = db.query(Follow).filter(Follow.following_id == user_id).count()
    my_following_count = db.query(Follow).filter(Follow.follower_id == current_user.id).count()
    return {
        "following": following,
        "followers_count": followers_count,
        "my_following_count": my_following_count,
    }


@router.post("/{user_id}/block")
def toggle_block(
    user_id: int,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    if user_id == current_user.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot block yourself",
        )
    target = db.query(User).filter(User.id == user_id).first()
    if not target:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Student not found"
        )

    existing = (
        db.query(UserBlock)
        .filter(
            UserBlock.blocker_id == current_user.id,
            UserBlock.blocked_id == user_id,
        )
        .first()
    )
    if existing:
        db.delete(existing)
        db.commit()
        return {"blocked": False}

    db.add(UserBlock(blocker_id=current_user.id, blocked_id=user_id))
    # Remove any follow links in either direction
    db.query(Follow).filter(
        or_(
            (Follow.follower_id == current_user.id) & (Follow.following_id == user_id),
            (Follow.follower_id == user_id) & (Follow.following_id == current_user.id),
        )
    ).delete(synchronize_session=False)
    db.commit()
    return {"blocked": True}
