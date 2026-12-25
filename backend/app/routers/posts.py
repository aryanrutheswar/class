from datetime import timedelta
import re
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.concurrency import run_in_threadpool
from sqlalchemy.orm import Session, joinedload

from app.config import get_settings
from app.database import get_db
from app.models import (
    Comment,
    Community,
    Follow,
    MediaAsset,
    Notification,
    PollOption,
    PollVote,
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
    PollOptionResponse,
    PollVoteRequest,
    PostCreateRequest,
    PostResponse,
    PostUpdateRequest,
    UserSummary,
)
from app.routers.users import get_blocked_user_ids
from app.security import get_verified_user, has_account_status_column
from app.storage import serialize_media_asset
from app.websocket_manager import ws_manager

router = APIRouter(prefix="/api/posts", tags=["posts"])


def _notify_mentions(
    db: Session,
    text: str,
    actor: User,
    post_id: int,
    exclude_user_ids: set[int] | None = None,
) -> None:
    handles = set(re.findall(r"@([a-zA-Z0-9_.-]{2,40})", text or ""))
    if not handles:
        return
    excluded = set(exclude_user_ids or set())
    excluded.add(actor.id)
    q = db.query(User).filter(User.username.in_([h.lower() for h in handles]), User.is_verified.is_(True))
    if has_account_status_column(db):
        q = q.filter(User.account_status == "active")
    mentioned_users = q.all()
    for u in mentioned_users:
        if u.id in excluded:
            continue
        db.add(
            Notification(
                user_id=u.id,
                actor_id=actor.id,
                type="mention",
                reference_id=post_id,
                message=f"{actor.full_name} mentioned you in a post",
            )
        )


def _serialize_post(post: Post, current_user_id: int) -> PostResponse:
    likes = post.likes or []
    bookmarks = post.bookmarks or []
    comments = post.comments or []
    poll_votes = post.poll_votes or []
    vote_counts: dict[int, int] = {}
    my_vote_option_id: Optional[int] = None
    for v in poll_votes:
        vote_counts[v.option_id] = vote_counts.get(v.option_id, 0) + 1
        if v.user_id == current_user_id:
            my_vote_option_id = v.option_id
    poll_opts = [
        PollOptionResponse(
            id=opt.id,
            text=opt.text,
            votes_count=vote_counts.get(opt.id, 0),
        )
        for opt in (post.poll_options or [])
    ]
    return PostResponse(
        id=post.id,
        title=post.title,
        content=post.content,
        category=post.category,
        tags=post.tags,
        is_pinned=bool(getattr(post, "is_pinned", False)),
        community_id=getattr(post, "community_id", None),
        community_name=post.community.name if getattr(post, "community", None) else None,
        created_at=post.created_at,
        author=UserSummary.model_validate(post.author),
        likes_count=len(likes),
        comments_count=len(comments),
        bookmarks_count=len(bookmarks),
        liked_by_me=any(l.user_id == current_user_id for l in likes),
        bookmarked_by_me=any(b.user_id == current_user_id for b in bookmarks),
        poll_options=poll_opts,
        my_vote_option_id=my_vote_option_id,
        media=[serialize_media_asset(m) for m in (post.media_assets or [])],
    )


@router.get("", response_model=List[PostResponse])
def list_posts(
    tab: str = Query(default="all", pattern="^(all|following|bookmarks|user)$"),
    username: Optional[str] = Query(default=None),
    community_id: Optional[int] = Query(default=None),
    q: Optional[str] = Query(default=None, max_length=100),
    after_id: Optional[int] = Query(default=None, ge=1),
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    query = db.query(Post).options(
        joinedload(Post.author),
        joinedload(Post.community),
        joinedload(Post.likes),
        joinedload(Post.bookmarks),
        joinedload(Post.comments),
        joinedload(Post.poll_options),
        joinedload(Post.poll_votes),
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

    if community_id is not None:
        query = query.filter(Post.community_id == community_id)

    if after_id is not None:
        query = query.filter(Post.id > after_id)

    if q and q.strip():
        raw_q = q.strip()
        if raw_q.startswith("#") and len(raw_q) > 1:
            tag_term = raw_q.lstrip("#")
            like = f"%{tag_term}%"
            query = query.filter((Post.tags.ilike(like)) | (Post.content.ilike(f"%#{tag_term}%")))
        else:
            like = f"%{raw_q}%"
            query = query.filter(
                (Post.title.ilike(like))
                | (Post.content.ilike(like))
                | (Post.category.ilike(like))
                | (Post.tags.ilike(like))
            )

    order_cols = (
        (Post.is_pinned.desc(), Post.created_at.desc(), Post.id.desc())
        if tab == "user" and after_id is None
        else (Post.created_at.desc(), Post.id.desc())
    )
    posts = query.order_by(*order_cols).limit(100).all()
    return [_serialize_post(p, current_user.id) for p in posts]


def _create_post_sync(
    db: Session,
    current_user_id: int,
    payload: PostCreateRequest,
):
    current_user = db.query(User).filter(User.id == current_user_id).first()
    if not current_user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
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

    cleaned_poll = [o.strip()[:140] for o in (payload.poll_options or []) if o and o.strip()]
    if cleaned_poll and len(cleaned_poll) < 2:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Polls require at least 2 options",
        )
    if len(cleaned_poll) > 5:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Polls support at most 5 options",
        )
    if payload.community_id is not None:
        if not db.query(Community.id).filter(Community.id == payload.community_id).first():
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Community not found"
            )

    post = Post(
        author_id=current_user.id,
        title=payload.title.strip(),
        content=content_clean,
        category=payload.category.strip() or "Achievement",
        tags=payload.tags.strip(),
        community_id=payload.community_id,
    )
    db.add(post)
    db.flush()

    for opt_text in cleaned_poll:
        db.add(PollOption(post_id=post.id, text=opt_text))

    for asset in assets:
        asset.post_id = post.id

    _notify_mentions(db, f"{post.title} {post.content}", current_user, post.id)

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
            joinedload(Post.community),
            joinedload(Post.likes),
            joinedload(Post.bookmarks),
            joinedload(Post.comments),
            joinedload(Post.poll_options),
            joinedload(Post.poll_votes),
            joinedload(Post.media_assets),
        )
        .filter(Post.id == post.id)
        .first()
    )
    serialized = _serialize_post(loaded, current_user.id)
    blocked_ids = set(get_blocked_user_ids(db, current_user.id))
    return serialized, blocked_ids


@router.post("", response_model=PostResponse, status_code=status.HTTP_201_CREATED)
async def create_post(
    payload: PostCreateRequest,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    serialized, blocked_ids = await run_in_threadpool(
        _create_post_sync, db, current_user.id, payload
    )
    recipients = [uid for uid in ws_manager.online_user_ids() if uid not in blocked_ids]
    if recipients:
        public_post = serialized.model_copy(
            update={
                "liked_by_me": False,
                "bookmarked_by_me": False,
                "user_vote_option_id": None,
            }
        )
        await ws_manager.broadcast_to_users(
            recipients,
            {
                "event": "new_post",
                "post": public_post.model_dump(mode="json"),
            },
        )
    return serialized


@router.put("/{post_id}", response_model=PostResponse)
def update_post(
    post_id: int,
    payload: PostUpdateRequest,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    post = db.query(Post).filter(Post.id == post_id).first()
    if not post:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Post not found")
    if post.author_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only edit your own posts",
        )
    if payload.title is not None:
        post.title = payload.title.strip()
    if payload.content is not None:
        post.content = payload.content.strip()
    if payload.category is not None:
        post.category = payload.category.strip() or "Achievement"
    if payload.tags is not None:
        post.tags = payload.tags.strip()
    db.commit()

    loaded = (
        db.query(Post)
        .options(
            joinedload(Post.author),
            joinedload(Post.community),
            joinedload(Post.likes),
            joinedload(Post.bookmarks),
            joinedload(Post.comments),
            joinedload(Post.poll_options),
            joinedload(Post.poll_votes),
            joinedload(Post.media_assets),
        )
        .filter(Post.id == post.id)
        .first()
    )
    return _serialize_post(loaded, current_user.id)


@router.post("/{post_id}/pin")
def toggle_pin_post(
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
            detail="You can only pin your own posts",
        )
    new_pinned = not bool(post.is_pinned)
    if new_pinned:
        db.query(Post).filter(
            Post.author_id == current_user.id, Post.id != post.id
        ).update({Post.is_pinned: False})
    post.is_pinned = new_pinned
    db.commit()
    return {"is_pinned": new_pinned}


@router.post("/{post_id}/vote", response_model=PostResponse)
def vote_poll(
    post_id: int,
    payload: PollVoteRequest,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    option = (
        db.query(PollOption)
        .filter(PollOption.id == payload.option_id, PollOption.post_id == post_id)
        .first()
    )
    if not option:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Poll option not found"
        )
    existing = (
        db.query(PollVote)
        .filter(PollVote.post_id == post_id, PollVote.user_id == current_user.id)
        .first()
    )
    if existing:
        existing.option_id = option.id
    else:
        db.add(PollVote(post_id=post_id, option_id=option.id, user_id=current_user.id))
    db.commit()

    loaded = (
        db.query(Post)
        .options(
            joinedload(Post.author),
            joinedload(Post.community),
            joinedload(Post.likes),
            joinedload(Post.bookmarks),
            joinedload(Post.comments),
            joinedload(Post.poll_options),
            joinedload(Post.poll_votes),
            joinedload(Post.media_assets),
        )
        .filter(Post.id == post_id)
        .first()
    )
    return _serialize_post(loaded, current_user.id)


def _delete_post_sync(db: Session, post_id: int, current_user_id: int) -> None:
    post = db.query(Post).filter(Post.id == post_id).first()
    if not post:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Post not found")
    if post.author_id != current_user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only delete your own posts",
        )
    db.delete(post)
    db.commit()


@router.delete("/{post_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_post(
    post_id: int,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    await run_in_threadpool(_delete_post_sync, db, post_id, current_user.id)
    recipients = ws_manager.online_user_ids()
    if recipients:
        await ws_manager.broadcast_to_users(
            recipients,
            {"event": "post_deleted", "post_id": post_id},
        )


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
    _notify_mentions(
        db,
        comment.content,
        current_user,
        post.id,
        exclude_user_ids={post.author_id},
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
