from datetime import timedelta
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session, joinedload

from app.config import get_settings
from app.database import get_db
from app.models import (
    Comment,
    Follow,
    MediaAsset,
    Notification,
    Post,
    PostBookmark,
    PostLike,
    Story,
    User,
    utcnow,
)
from app.schemas import (
    CommentCreateRequest,
    CommentResponse,
    PostCreateRequest,
    PostResponse,
    UserSummary,
)
from app.routers.users import get_blocked_user_ids
from app.security import get_verified_user, has_account_status_column
from app.storage import serialize_media_asset

router = APIRouter(prefix="/api/posts", tags=["posts"])


def _serialize_post(post: Post, current_user_id: int) -> PostResponse:
    likes = post.likes or []
    bookmarks = post.bookmarks or []
    comments = post.comments or []
    return PostResponse(
        id=post.id,
        title=post.title,
        content=post.content,
        category=post.category,
        tags=post.tags,
        created_at=post.created_at,
        author=UserSummary.model_validate(post.author),
        likes_count=len(likes),
        comments_count=len(comments),
        bookmarks_count=len(bookmarks),
        liked_by_me=any(l.user_id == current_user_id for l in likes),
        bookmarked_by_me=any(b.user_id == current_user_id for b in bookmarks),
        media=[serialize_media_asset(m) for m in (post.media_assets or [])],
    )


@router.get("", response_model=List[PostResponse])
def list_posts(
    tab: str = Query(default="all", pattern="^(all|following|bookmarks|user)$"),
    username: Optional[str] = Query(default=None),
    q: Optional[str] = Query(default=None, max_length=100),
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    query = db.query(Post).options(
        joinedload(Post.author),
        joinedload(Post.likes),
        joinedload(Post.bookmarks),
        joinedload(Post.comments),
        joinedload(Post.media_assets),
    )

    if tab == "following":
        followed_ids = [
            f.following_id
            for f in db.query(Follow).filter(Follow.follower_id == current_user.id).all()
        ]
        followed_ids.append(current_user.id)
        query = query.filter(Post.author_id.in_(followed_ids))
    elif tab == "bookmarks":
        bookmarked_ids = [
            b.post_id
            for b in db.query(PostBookmark)
            .filter(PostBookmark.user_id == current_user.id)
            .all()
        ]
        if not bookmarked_ids:
            return []
        query = query.filter(Post.id.in_(bookmarked_ids))
    elif tab == "user" and username:
        target = db.query(User).filter(User.username == username.strip().lower()).first()
        if not target:
            return []
        if (
            target.id != current_user.id
            and has_account_status_column(db)
            and (getattr(target, "account_status", "active") or "active") != "active"
        ):
            return []
        query = query.filter(Post.author_id == target.id)

    if has_account_status_column(db):
        query = query.filter(Post.author.has(User.account_status == "active"))

    blocked_ids = get_blocked_user_ids(db, current_user.id)
    if blocked_ids:
        query = query.filter(Post.author_id.notin_(blocked_ids))

    if q and q.strip():
        like = f"%{q.strip()}%"
        query = query.filter(
            (Post.title.ilike(like))
            | (Post.content.ilike(like))
            | (Post.category.ilike(like))
            | (Post.tags.ilike(like))
        )

    posts = query.order_by(Post.created_at.desc(), Post.id.desc()).limit(100).all()
    return [_serialize_post(p, current_user.id) for p in posts]


@router.post("", response_model=PostResponse, status_code=status.HTTP_201_CREATED)
def create_post(
    payload: PostCreateRequest,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    content_clean = payload.content.strip()
    media_ids = list(dict.fromkeys(payload.media_ids or []))
    if not content_clean and not media_ids:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Provide a caption or attach at least one photo/video",
        )

    assets: List[MediaAsset] = []
    if media_ids:
        settings = get_settings()
        assets = (
            db.query(MediaAsset)
            .filter(
                MediaAsset.id.in_(media_ids),
                MediaAsset.uploader_id == current_user.id,
                MediaAsset.scope == "post",
                MediaAsset.post_id.is_(None),
            )
            .all()
        )
        if len(assets) != len(media_ids):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="One or more media attachments are invalid or already attached",
            )
        image_count = sum(1 for a in assets if a.media_type == "image")
        video_count = sum(1 for a in assets if a.media_type == "video")
        if image_count > settings.max_post_images:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Maximum {settings.max_post_images} images allowed per post",
            )
        if video_count > 1:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Only 1 video allowed per post",
            )

    post = Post(
        author_id=current_user.id,
        title=payload.title.strip(),
        content=content_clean,
        category=payload.category.strip() or "Achievement",
        tags=payload.tags.strip(),
    )
    db.add(post)
    db.flush()

    for asset in assets:
        asset.post_id = post.id

    if payload.share_to_story and assets:
        now = utcnow()
        story_caption = (payload.title.strip() or content_clean)[:300]
        db.add(
            Story(
                author_id=current_user.id,
                media_asset_id=assets[0].id,
                post_id=post.id,
                caption=story_caption,
                created_at=now,
                expires_at=now + timedelta(hours=24),
            )
        )

    db.commit()
    db.refresh(post)
    loaded = (
        db.query(Post)
        .options(
            joinedload(Post.author),
            joinedload(Post.likes),
            joinedload(Post.bookmarks),
            joinedload(Post.comments),
            joinedload(Post.media_assets),
        )
        .filter(Post.id == post.id)
        .first()
    )
    return _serialize_post(loaded, current_user.id)


@router.delete("/{post_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_post(
    post_id: int,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    post = db.query(Post).filter(Post.id == post_id).first()
    if not post:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Post not found")
    if post.author_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only delete your own posts",
        )
    db.delete(post)
    db.commit()


@router.post("/{post_id}/like")
def toggle_like(
    post_id: int,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    post = db.query(Post).filter(Post.id == post_id).first()
    if not post:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Post not found")

    existing = (
        db.query(PostLike)
        .filter(PostLike.post_id == post_id, PostLike.user_id == current_user.id)
        .first()
    )
    if existing:
        db.delete(existing)
        db.commit()
        liked = False
    else:
        db.add(PostLike(post_id=post_id, user_id=current_user.id))
        if post.author_id != current_user.id:
            db.add(
                Notification(
                    user_id=post.author_id,
                    actor_id=current_user.id,
                    type="like",
                    reference_id=post.id,
                    message=f"{current_user.full_name} liked your achievement \"{post.title[:48]}\"",
                )
            )
        db.commit()
        liked = True

    likes_count = db.query(PostLike).filter(PostLike.post_id == post_id).count()
    return {"liked": liked, "likes_count": likes_count}


@router.post("/{post_id}/bookmark")
def toggle_bookmark(
    post_id: int,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    post = db.query(Post).filter(Post.id == post_id).first()
    if not post:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Post not found")

    existing = (
        db.query(PostBookmark)
        .filter(
            PostBookmark.post_id == post_id,
            PostBookmark.user_id == current_user.id,
        )
        .first()
    )
    if existing:
        db.delete(existing)
        db.commit()
        bookmarked = False
    else:
        db.add(PostBookmark(post_id=post_id, user_id=current_user.id))
        db.commit()
        bookmarked = True

    bookmarks_count = (
        db.query(PostBookmark).filter(PostBookmark.post_id == post_id).count()
    )
    return {"bookmarked": bookmarked, "bookmarks_count": bookmarks_count}


@router.get("/{post_id}/comments", response_model=List[CommentResponse])
def list_comments(
    post_id: int,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    comments_q = (
        db.query(Comment)
        .options(joinedload(Comment.author))
        .filter(Comment.post_id == post_id)
    )
    if has_account_status_column(db):
        comments_q = comments_q.filter(
            Comment.author.has(User.account_status == "active")
        )
    comments = comments_q.order_by(Comment.created_at.asc()).all()
    return [
        CommentResponse(
            id=c.id,
            post_id=c.post_id,
            content=c.content,
            created_at=c.created_at,
            author=UserSummary.model_validate(c.author),
        )
        for c in comments
    ]


@router.post(
    "/{post_id}/comments",
    response_model=CommentResponse,
    status_code=status.HTTP_201_CREATED,
)
def add_comment(
    post_id: int,
    payload: CommentCreateRequest,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    post = db.query(Post).filter(Post.id == post_id).first()
    if not post:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Post not found")

    comment = Comment(
        post_id=post_id,
        author_id=current_user.id,
        content=payload.content.strip(),
    )
    db.add(comment)
    if post.author_id != current_user.id:
        db.add(
            Notification(
                user_id=post.author_id,
                actor_id=current_user.id,
                type="comment",
                reference_id=post.id,
                message=f"{current_user.full_name} commented on \"{post.title[:48]}\"",
            )
        )
    db.commit()
    db.refresh(comment)

    return CommentResponse(
        id=comment.id,
        post_id=comment.post_id,
        content=comment.content,
        created_at=comment.created_at,
        author=UserSummary.model_validate(current_user),
    )
