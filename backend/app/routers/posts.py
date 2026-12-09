from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import (
    Comment,
    Follow,
    Notification,
    Post,
    PostBookmark,
    PostLike,
    User,
)
from app.schemas import (
    CommentCreateRequest,
    CommentResponse,
    PostCreateRequest,
    PostResponse,
    UserSummary,
)
from app.security import get_verified_user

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
        query = query.filter(Post.author_id == target.id)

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
    post = Post(
        author_id=current_user.id,
        title=payload.title.strip(),
        content=payload.content.strip(),
        category=payload.category.strip() or "Achievement",
        tags=payload.tags.strip(),
    )
    db.add(post)
    db.commit()
    db.refresh(post)
    loaded = (
        db.query(Post)
        .options(
            joinedload(Post.author),
            joinedload(Post.likes),
            joinedload(Post.bookmarks),
            joinedload(Post.comments),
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
    comments = (
        db.query(Comment)
        .options(joinedload(Comment.author))
        .filter(Comment.post_id == post_id)
        .order_by(Comment.created_at.asc())
        .all()
    )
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
