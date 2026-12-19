import re
from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import Community, CommunityMember, User
from app.schemas import CommunityCreateRequest, CommunityResponse
from app.security import get_verified_user

router = APIRouter(prefix="/api/communities", tags=["communities"])


def _serialize_community(comm: Community, current_user_id: int) -> CommunityResponse:
    members = comm.members or []
    return CommunityResponse(
        id=comm.id,
        name=comm.name,
        slug=comm.slug,
        description=comm.description,
        category=comm.category,
        members_count=len(members),
        joined_by_me=any(m.user_id == current_user_id for m in members),
        created_at=comm.created_at,
    )


@router.get("", response_model=List[CommunityResponse])
def list_communities(
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(Community)
        .options(joinedload(Community.members))
        .order_by(Community.id.asc())
        .all()
    )
    return [_serialize_community(c, current_user.id) for c in rows]


@router.post("", response_model=CommunityResponse, status_code=status.HTTP_201_CREATED)
def create_community(
    payload: CommunityCreateRequest,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    name = payload.name.strip()
    slug_base = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-") or "community"
    existing = (
        db.query(Community)
        .filter((Community.name == name) | (Community.slug == slug_base))
        .first()
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A community with this name already exists",
        )
    comm = Community(
        name=name,
        slug=slug_base[:90],
        description=payload.description.strip(),
        category=payload.category.strip() or "Club",
        created_by=current_user.id,
    )
    db.add(comm)
    db.flush()
    db.add(CommunityMember(community_id=comm.id, user_id=current_user.id))
    db.commit()

    loaded = (
        db.query(Community)
        .options(joinedload(Community.members))
        .filter(Community.id == comm.id)
        .first()
    )
    return _serialize_community(loaded, current_user.id)


@router.post("/{community_id}/join")
def toggle_join_community(
    community_id: int,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    comm = db.query(Community).filter(Community.id == community_id).first()
    if not comm:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Community not found"
        )
    existing = (
        db.query(CommunityMember)
        .filter(
            CommunityMember.community_id == community_id,
            CommunityMember.user_id == current_user.id,
        )
        .first()
    )
    if existing:
        db.delete(existing)
        joined = False
    else:
        db.add(CommunityMember(community_id=community_id, user_id=current_user.id))
        joined = True
    db.commit()
    members_count = (
        db.query(CommunityMember)
        .filter(CommunityMember.community_id == community_id)
        .count()
    )
    return {"joined": joined, "members_count": members_count}
