from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import Notification, User
from app.schemas import NotificationResponse, UserSummary
from app.security import get_verified_user

router = APIRouter(prefix="/api/notifications", tags=["notifications"])


@router.get("", response_model=List[NotificationResponse])
def list_notifications(
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    items = (
        db.query(Notification)
        .options(joinedload(Notification.actor))
        .filter(
            Notification.user_id == current_user.id,
            Notification.type != "message",
        )
        .order_by(Notification.created_at.desc(), Notification.id.desc())
        .limit(50)
        .all()
    )
    return [
        NotificationResponse(
            id=n.id,
            type=n.type,
            reference_id=n.reference_id,
            message=n.message,
            is_read=n.is_read,
            created_at=n.created_at,
            actor=UserSummary.model_validate(n.actor),
        )
        for n in items
    ]


@router.post("/{notification_id}/read")
def mark_read(
    notification_id: int,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    notif = (
        db.query(Notification)
        .filter(
            Notification.id == notification_id,
            Notification.user_id == current_user.id,
        )
        .first()
    )
    if not notif:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found"
        )
    notif.is_read = True
    db.commit()
    return {"id": notif.id, "is_read": True}


@router.post("/read-all")
def mark_all_read(
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    db.query(Notification).filter(
        Notification.user_id == current_user.id,
        Notification.type != "message",
        Notification.is_read.is_(False),
    ).update({"is_read": True})
    db.commit()
    return {"ok": True}
