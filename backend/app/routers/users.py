from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import case, func, or_
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Follow, Notification, Post, User
from app.schemas import ProfileUpdateRequest, PublicProfileResponse, UserSummary
from app.security import get_verified_user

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
        ),
    )
    exact_rank = case(
        (func.lower(User.username) == cleaned_lower, 0),
        (func.lower(User.full_name) == cleaned_lower, 1),
        (User.username.ilike(prefix_like), 2),
        (User.full_name.ilike(prefix_like), 3),
        else_=4,
    )
    return query.order_by(exact_rank, User.full_name.asc()).limit(25).all()


@router.get("/connections", response_model=List[UserSummary])
def list_connections(
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    """Return only students the current user already follows."""
    following_ids = [
        row[0]
        for row in db.query(Follow.following_id)
        .filter(Follow.follower_id == current_user.id)
        .all()
    ]
    if not following_ids:
        return []
    return (
        db.query(User)
        .filter(User.id.in_(following_ids), User.is_verified.is_(True))
        .order_by(User.full_name.asc())
        .limit(20)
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


@router.get("/{username}", response_model=PublicProfileResponse)
def get_profile(
    username: str,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    target = (
        db.query(User).filter(User.username == username.strip().lower()).first()
    )
    if not target:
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
        is_self=(target.id == current_user.id),
        created_at=target.created_at,
    )


@router.get("/{username}/followers")
def list_followers(
    username: str,
    limit: int = Query(default=30, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    target = db.query(User).filter(User.username == username.strip().lower()).first()
    if not target:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Student not found"
        )
    base_q = (
        db.query(User)
        .join(Follow, Follow.follower_id == User.id)
        .filter(Follow.following_id == target.id, User.is_verified.is_(True))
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
    limit: int = Query(default=30, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    target = db.query(User).filter(User.username == username.strip().lower()).first()
    if not target:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Student not found"
        )
    base_q = (
        db.query(User)
        .join(Follow, Follow.following_id == User.id)
        .filter(Follow.follower_id == target.id, User.is_verified.is_(True))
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
    return {"following": following, "followers_count": followers_count}
