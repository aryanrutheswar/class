import asyncio
from typing import Dict, List, Optional
import anyio
from fastapi import APIRouter, Depends, HTTPException, WebSocket, WebSocketDisconnect, status
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.database import SessionLocal, get_db
from app.models import (
    Conversation,
    ConversationMember,
    MediaAsset,
    Message,
    Notification,
    User,
)
from app.schemas import (
    ConversationCreateRequest,
    ConversationResponse,
    MessageCreateRequest,
    MessageResponse,
    UserSummary,
)
from app.routers.users import get_blocked_user_ids
from app.security import decode_access_token, get_verified_user
from app.storage import serialize_media_asset
from app.websocket_manager import ws_manager

router = APIRouter(tags=["chat"])


def _serialize_message(msg: Message) -> MessageResponse:
    return MessageResponse(
        id=msg.id,
        conversation_id=msg.conversation_id,
        sender_id=msg.sender_id,
        sender=UserSummary.model_validate(msg.sender),
        content=msg.content,
        message_type=msg.message_type,
        voice_duration_sec=msg.voice_duration_sec,
        audio_data=msg.audio_data,
        media=[serialize_media_asset(m) for m in (msg.media_assets or [])],
        created_at=msg.created_at,
    )


def _serialize_conversation(
    conv: Conversation, last_msg: Optional[Message] = None
) -> ConversationResponse:
    members = [UserSummary.model_validate(m.user) for m in conv.members]
    return ConversationResponse(
        id=conv.id,
        name=conv.name,
        is_group=conv.is_group,
        members=members,
        last_message=_serialize_message(last_msg) if last_msg else None,
        created_at=conv.created_at,
    )


@router.get("/api/conversations", response_model=List[ConversationResponse])
def list_conversations(
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    conv_ids = [
        row[0]
        for row in db.query(ConversationMember.conversation_id)
        .filter(ConversationMember.user_id == current_user.id)
        .all()
    ]
    if not conv_ids:
        return []
    blocked_ids = get_blocked_user_ids(db, current_user.id)
    convs = (
        db.query(Conversation)
        .options(joinedload(Conversation.members).joinedload(ConversationMember.user))
        .filter(Conversation.id.in_(conv_ids))
        .order_by(Conversation.id.desc())
        .all()
    )
    visible_convs = []
    for c in convs:
        if not c.is_group:
            other_ids = [m.user_id for m in c.members if m.user_id != current_user.id]
            if any(oid in blocked_ids for oid in other_ids):
                continue
        visible_convs.append(c)

    if not visible_convs:
        return []
    visible_ids = [c.id for c in visible_convs]

    # Batch-fetch the latest non-blocked message per conversation in one query
    msg_filter = [Message.conversation_id.in_(visible_ids)]
    if blocked_ids:
        msg_filter.append(Message.sender_id.notin_(blocked_ids))
    latest_id_rows = (
        db.query(func.max(Message.id))
        .filter(*msg_filter)
        .group_by(Message.conversation_id)
        .all()
    )
    latest_ids = [row[0] for row in latest_id_rows if row[0] is not None]
    last_by_conv: Dict[int, Message] = {}
    if latest_ids:
        latest_msgs = (
            db.query(Message)
            .options(joinedload(Message.sender), joinedload(Message.media_assets))
            .filter(Message.id.in_(latest_ids))
            .all()
        )
        last_by_conv = {m.conversation_id: m for m in latest_msgs}

    return [_serialize_conversation(c, last_by_conv.get(c.id)) for c in visible_convs]


@router.post(
    "/api/conversations",
    response_model=ConversationResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_conversation(
    payload: ConversationCreateRequest,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    member_set = set(payload.member_ids)
    member_set.add(current_user.id)
    if len(member_set) < 2:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Select at least one other student",
        )

    valid_users = db.query(User).filter(User.id.in_(member_set)).all()
    if len(valid_users) != len(member_set):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="One or more selected students were not found",
        )
    blocked_ids = get_blocked_user_ids(db, current_user.id)
    if any(uid in blocked_ids for uid in member_set if uid != current_user.id):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Cannot message a blocked user",
        )

    is_group = payload.is_group or len(member_set) > 2

    # Reuse existing 1-on-1 DM if already present
    if not is_group and len(member_set) == 2:
        other_id = [uid for uid in member_set if uid != current_user.id][0]
        my_convs = (
            db.query(Conversation)
            .options(joinedload(Conversation.members).joinedload(ConversationMember.user))
            .filter(Conversation.is_group.is_(False))
            .join(ConversationMember)
            .filter(ConversationMember.user_id == current_user.id)
            .all()
        )
        for conv in my_convs:
            ids = {m.user_id for m in conv.members}
            if ids == {current_user.id, other_id}:
                last_msg = (
                    db.query(Message)
                    .options(joinedload(Message.sender), joinedload(Message.media_assets))
                    .filter(Message.conversation_id == conv.id)
                    .order_by(Message.id.desc())
                    .first()
                )
                return _serialize_conversation(conv, last_msg)

    conv_name = payload.name.strip() if payload.name else None
    if is_group and not conv_name:
        conv_name = ", ".join(u.full_name.split(" ")[0] for u in valid_users[:3])

    conv = Conversation(
        name=conv_name,
        is_group=is_group,
        created_by=current_user.id,
    )
    db.add(conv)
    db.flush()

    for uid in member_set:
        db.add(ConversationMember(conversation_id=conv.id, user_id=uid))
    db.commit()

    loaded = (
        db.query(Conversation)
        .options(joinedload(Conversation.members).joinedload(ConversationMember.user))
        .filter(Conversation.id == conv.id)
        .first()
    )
    return _serialize_conversation(loaded, None)


@router.get(
    "/api/conversations/{conversation_id}/messages",
    response_model=List[MessageResponse],
)
def get_messages(
    conversation_id: int,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    membership = (
        db.query(ConversationMember.id)
        .filter(
            ConversationMember.conversation_id == conversation_id,
            ConversationMember.user_id == current_user.id,
        )
        .first()
    )
    if not membership:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not a member of this conversation",
        )
    blocked_ids = get_blocked_user_ids(db, current_user.id)
    msg_q = (
        db.query(Message)
        .options(joinedload(Message.sender), joinedload(Message.media_assets))
        .filter(Message.conversation_id == conversation_id)
    )
    if blocked_ids:
        msg_q = msg_q.filter(Message.sender_id.notin_(blocked_ids))
    msgs = (
        msg_q.order_by(Message.created_at.asc(), Message.id.asc())
        .limit(200)
        .all()
    )
    return [_serialize_message(m) for m in msgs]


def _persist_message_sync(
    db: Session,
    conversation_id: int,
    current_user: User,
    payload: MessageCreateRequest,
) -> tuple[List[int], MessageResponse]:
    member_ids = [
        row[0]
        for row in db.query(ConversationMember.user_id)
        .filter(ConversationMember.conversation_id == conversation_id)
        .all()
    ]
    if current_user.id not in member_ids:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not a member of this conversation",
        )
    conv_obj = db.query(Conversation).filter(Conversation.id == conversation_id).first()
    blocked_ids = get_blocked_user_ids(db, current_user.id)
    if conv_obj and not conv_obj.is_group:
        if any(uid in blocked_ids for uid in member_ids if uid != current_user.id):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Messaging is blocked between these users",
            )
    allowed_recipients = [uid for uid in member_ids if uid not in blocked_ids]

    media_ids = list(dict.fromkeys(payload.media_ids or []))
    if payload.message_type == "text" and not payload.content.strip() and not media_ids:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Message cannot be empty",
        )
    if payload.message_type == "voice" and not payload.audio_data:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Voice recording data is required",
        )
    if payload.message_type in ("image", "video") and not media_ids:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Media attachment is required",
        )

    assets: List[MediaAsset] = []
    if media_ids:
        assets = (
            db.query(MediaAsset)
            .filter(
                MediaAsset.id.in_(media_ids),
                MediaAsset.uploader_id == current_user.id,
                MediaAsset.scope == "chat",
                MediaAsset.conversation_id == conversation_id,
                MediaAsset.message_id.is_(None),
            )
            .all()
        )
        if len(assets) != len(media_ids):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="One or more chat attachments are invalid or unauthorized",
            )

    msg_type = payload.message_type
    if assets and msg_type == "text":
        msg_type = "video" if any(a.media_type == "video" for a in assets) else "image"

    fallback_label = (
        "Voice message"
        if msg_type == "voice"
        else "Video"
        if msg_type == "video"
        else "Photo"
        if msg_type == "image"
        else ""
    )

    msg = Message(
        conversation_id=conversation_id,
        sender_id=current_user.id,
        content=payload.content.strip() or fallback_label,
        message_type=msg_type,
        voice_duration_sec=payload.voice_duration_sec,
        audio_data=payload.audio_data,
    )
    db.add(msg)
    db.flush()

    for asset in assets:
        asset.message_id = msg.id

    for uid in allowed_recipients:
        if uid != current_user.id:
            db.add(
                Notification(
                    user_id=uid,
                    actor_id=current_user.id,
                    type="message",
                    reference_id=conversation_id,
                    message=f"{current_user.full_name} sent you a message",
                )
            )
    db.commit()

    # Build response directly from in-memory objects (avoids 2 extra SELECT round-trips)
    serialized = MessageResponse(
        id=msg.id,
        conversation_id=msg.conversation_id,
        sender_id=msg.sender_id,
        sender=UserSummary.model_validate(current_user),
        content=msg.content,
        message_type=msg.message_type,
        voice_duration_sec=msg.voice_duration_sec,
        audio_data=msg.audio_data,
        media=[serialize_media_asset(a) for a in assets],
        created_at=msg.created_at,
    )
    return allowed_recipients, serialized


@router.post(
    "/api/conversations/{conversation_id}/messages",
    response_model=MessageResponse,
    status_code=status.HTTP_201_CREATED,
)
async def send_message(
    conversation_id: int,
    payload: MessageCreateRequest,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    member_ids, serialized = await anyio.to_thread.run_sync(
        _persist_message_sync, db, conversation_id, current_user, payload
    )
    asyncio.create_task(
        ws_manager.broadcast_to_users(
            member_ids,
            {
                "event": "new_message",
                "message": serialized.model_dump(mode="json"),
            },
        )
    )
    return serialized


@router.websocket("/ws/chat")
async def chat_websocket(websocket: WebSocket):
    token = websocket.query_params.get("token")
    user_id = decode_access_token(token) if token else None
    if user_id is None:
        await websocket.close(code=4001)
        return

    db = SessionLocal()
    try:
        user = db.query(User).filter(User.id == user_id, User.is_verified.is_(True)).first()
        if not user:
            await websocket.close(code=4003)
            return
    finally:
        db.close()

    await ws_manager.connect(user_id, websocket)
    try:
        while True:
            data = await websocket.receive_json()
            event_type = data.get("event")
            if event_type == "ping":
                await websocket.send_json({"event": "pong"})
            elif event_type == "typing":
                conv_id = data.get("conversation_id")
                if isinstance(conv_id, int):
                    db = SessionLocal()
                    try:
                        members = (
                            db.query(ConversationMember)
                            .filter(ConversationMember.conversation_id == conv_id)
                            .all()
                        )
                        member_ids = [m.user_id for m in members if m.user_id != user_id]
                    finally:
                        db.close()
                    if member_ids:
                        await ws_manager.broadcast_to_users(
                            member_ids,
                            {
                                "event": "typing",
                                "conversation_id": conv_id,
                                "user_id": user_id,
                            },
                        )
    except WebSocketDisconnect:
        ws_manager.disconnect(user_id, websocket)
    except Exception:
        ws_manager.disconnect(user_id, websocket)
