from collections import defaultdict
from datetime import timedelta
from typing import Dict, List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import Follow, MediaAsset, Story, User, utcnow
from app.schemas import (
    StoryCreateRequest,
    StoryGroupResponse,
    StoryResponse,
    UserSummary,
)
from app.routers.users import get_blocked_user_ids
from app.security import get_verified_user, has_account_status_column
from app.storage import (
    get_s3_bucket,
    get_s3_client,
    safe_local_path,
    serialize_media_asset,
    supabase_delete_object,
)

router = APIRouter(tags=["stories"])


def _serialize_story(story: Story) -> StoryResponse:
    return StoryResponse(
        id=story.id,
        author_id=story.author_id,
        author=UserSummary.model_validate(story.author),
        media=serialize_media_asset(story.media_asset),
        post_id=story.post_id,
        caption=story.caption,
        created_at=story.created_at,
        expires_at=story.expires_at,
    )


def _delete_orphan_story_asset(db: Session, asset: MediaAsset) -> None:
    """Safely delete story-only media objects; never delete post media or posts."""
    if not asset or asset.scope != "story" or asset.post_id is not None:
        return
    remaining = db.query(Story.id).filter(Story.media_asset_id == asset.id).first()
    if remaining:
        return
    try:
        if asset.storage_backend == "supabase":
            supabase_delete_object(asset.storage_key)
        elif asset.storage_backend == "s3":
            get_s3_client().delete_object(
                Bucket=get_s3_bucket(), Key=asset.storage_key
            )
        else:
            path = safe_local_path(asset.storage_key)
            if path.is_file():
                path.unlink(missing_ok=True)
    except Exception:
        pass
    db.delete(asset)


def cleanup_expired_stories(db: Session) -> int:
    now = utcnow()
    expired = (
        db.query(Story)
        .options(joinedload(Story.media_asset))
        .filter(Story.expires_at <= now)
        .all()
    )
    if not expired:
        return 0
    candidate_assets: Dict[int, MediaAsset] = {}
    for story in expired:
        if story.media_asset and story.media_asset.scope == "story":
            candidate_assets[story.media_asset.id] = story.media_asset
        db.delete(story)
    db.flush()

    for asset in candidate_assets.values():
        _delete_orphan_story_asset(db, asset)

    db.commit()
    return len(expired)


@router.get("/api/stories", response_model=List[StoryGroupResponse])
def list_active_stories(
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    cleanup_expired_stories(db)
    now = utcnow()
    blocked_ids = get_blocked_user_ids(db, current_user.id)
    followed_ids = [
        row[0]
        for row in db.query(Follow.following_id)
        .filter(Follow.follower_id == current_user.id)
        .all()
        if row[0] not in blocked_ids
    ]
    visible_authors = list(set(followed_ids + [current_user.id]))
    stories_q = (
        db.query(Story)
        .options(joinedload(Story.author), joinedload(Story.media_asset))
        .filter(
            Story.author_id.in_(visible_authors),
            Story.expires_at > now,
        )
    )
    if has_account_status_column(db):
        stories_q = stories_q.filter(
            Story.author.has(User.account_status == "active")
        )
    rows = stories_q.order_by(Story.created_at.asc(), Story.id.asc()).all()

    grouped: Dict[int, List[Story]] = defaultdict(list)
    for row in rows:
        if row.media_asset is not None and row.author is not None:
            grouped[row.author_id].append(row)

    # Own stories first, then followed authors ordered by most recent story
    ordered_author_ids = sorted(
        grouped.keys(),
        key=lambda uid: (
            0 if uid == current_user.id else 1,
            -grouped[uid][-1].created_at.timestamp(),
        ),
    )

    return [
        StoryGroupResponse(
            author=UserSummary.model_validate(grouped[uid][0].author),
            stories=[_serialize_story(s) for s in grouped[uid]],
        )
        for uid in ordered_author_ids
    ]


@router.get("/api/users/{username}/stories", response_model=List[StoryResponse])
def list_user_stories(
    username: str,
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
    if target.id in get_blocked_user_ids(db, current_user.id):
        return []
    now = utcnow()
    rows = (
        db.query(Story)
        .options(joinedload(Story.author), joinedload(Story.media_asset))
        .filter(Story.author_id == target.id, Story.expires_at > now)
        .order_by(Story.created_at.asc(), Story.id.asc())
        .all()
    )
    return [_serialize_story(s) for s in rows if s.media_asset is not None]


@router.post("/api/stories", response_model=StoryResponse, status_code=status.HTTP_201_CREATED)
def create_story(
    payload: StoryCreateRequest,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    asset = (
        db.query(MediaAsset)
        .filter(
            MediaAsset.id == payload.media_id,
            MediaAsset.uploader_id == current_user.id,
            MediaAsset.scope.in_(("story", "post")),
        )
        .first()
    )
    if not asset:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Story media attachment is invalid or unauthorized",
        )

    now = utcnow()
    story = Story(
        author_id=current_user.id,
        media_asset_id=asset.id,
        post_id=payload.post_id,
        caption=payload.caption.strip()[:300],
        created_at=now,
        expires_at=now + timedelta(hours=24),
    )
    db.add(story)
    db.commit()
    db.refresh(story)

    loaded = (
        db.query(Story)
        .options(joinedload(Story.author), joinedload(Story.media_asset))
        .filter(Story.id == story.id)
        .first()
    )
    return _serialize_story(loaded)


@router.delete("/api/stories/{story_id}")
def delete_story(
    story_id: int,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    story = (
        db.query(Story)
        .options(joinedload(Story.media_asset))
        .filter(Story.id == story_id)
        .first()
    )
    if not story:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Story not found"
        )
    if story.author_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only delete your own stories",
        )

    asset = story.media_asset
    db.delete(story)
    db.flush()
    if asset:
        _delete_orphan_story_asset(db, asset)
    db.commit()
    return {"deleted": True, "id": story_id}
