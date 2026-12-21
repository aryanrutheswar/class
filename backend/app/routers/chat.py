import asyncio
from collections import defaultdict
from typing import Dict, List, Optional
import anyio
from fastapi import APIRouter, Depends, HTTPException, WebSocket, WebSocketDisconnect, status
from fastapi.concurrency import run_in_threadpool
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.database import SessionLocal, get_db
from app.models import (
    Conversation,
    ConversationMember,
    MediaAsset,
    Message,
    MessageReaction,
    Notification,
    Post,
    User,
)
from app.schemas import (
    ConversationCreateRequest,
    ConversationResponse,
    MessageCreateRequest,
    MessageReactionRequest,
    MessageReactionSummary,
    MessageReplyPreview,
    MessageResponse,
    ReadReceiptRequest,
    SharedPostPreview,
    UserSummary,
)
from app.routers.users import get_blocked_user_ids
from app.security import decode_access_token, get_verified_user
from app.storage import serialize_media_asset
from app.websocket_manager import ws_manager

router = APIRouter(tags=["chat"])


def _build_reactions_summary(
    reactions: List[MessageReaction], current_user_id: Optional[int] = None
) -> List[MessageReactionSummary]:
    counts: Dict[str, int] = defaultdict(int)
    mine: set[str] = set()
    for r in reactions or []:
        counts[r.emoji] += 1
        if current_user_id is not None and r.user_id == current_user_id:
            mine.add(r.emoji)
    return [
        MessageReactionSummary(emoji=emoji, count=cnt, reacted_by_me=emoji in mine)
        for emoji, cnt in counts.items()
    ]


def _build_shared_post_preview(post: Optional[Post]) -> Optional[SharedPostPreview]:
    if not post or not post.author:
        return None
    thumb_url: Optional[str] = None
    for asset in post.media_assets or []:
        if asset.media_type == "image":
            thumb_url = serialize_media_asset(asset).url
            break
    return SharedPostPreview(
        id=post.id,
        title=post.title or "",
        content=post.content or "",
        category=post.category or "",
        author=UserSummary.model_validate(post.author),
        thumb_url=thumb_url,
    )


def _build_reply_preview(reply_msg: Optional[Message]) -> Optional[MessageReplyPreview]:
    if not reply_msg:
        return None
    sender_name = reply_msg.sender.full_name if reply_msg.sender else "Student"
    return MessageReplyPreview(
        id=reply_msg.id,
        sender_id=reply_msg.sender_id,
        sender_name=sender_name,
        content="" if reply_msg.is_deleted else (reply_msg.content or ""),
        message_type=reply_msg.message_type,
        is_deleted=bool(reply_msg.is_deleted),
    )


def _serialize_message(
    msg: Message,
    current_user_id: Optional[int] = None,
    other_last_read_id: int = 0,
) -> MessageResponse:
    is_deleted = bool(getattr(msg, "is_deleted", False))
    return MessageResponse(
        id=msg.id,
        conversation_id=msg.conversation_id,
        sender_id=msg.sender_id,
        sender=UserSummary.model_validate(msg.sender),
        content="" if is_deleted else msg.content,
        message_type=msg.message_type,
        voice_duration_sec=None if is_deleted else msg.voice_duration_sec,
        audio_data=None if is_deleted else msg.audio_data,
        media=[] if is_deleted else [serialize_media_asset(m) for m in (msg.media_assets or [])],
        reply_to=None if is_deleted else _build_reply_preview(getattr(msg, "reply_to", None)),
        shared_post=None if is_deleted else _build_shared_post_preview(getattr(msg, "shared_post", None)),
        is_deleted=is_deleted,
        reactions=[] if is_deleted else _build_reactions_summary(getattr(msg, "reactions", []), current_user_id),
        read_by_other=(
            current_user_id is not None
            and msg.sender_id == current_user_id
            and msg.id <= other_last_read_id
        ),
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
    if payload.is_group and len(member_set) < 2:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Select at least one other student for a group chat",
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

    # Reuse existing 1-on-1 DM or self-DM if already present
    if not is_group and len(member_set) in (1, 2):
        target_ids = set(member_set)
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
            if ids == target_ids:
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


@router.get("/api/conversations/online")
def list_online_users(current_user: User = Depends(get_verified_user)):
    return {"online_user_ids": ws_manager.online_user_ids()}


@router.get(
    "/api/conversations/{conversation_id}/messages",
    response_model=List[MessageResponse],
)
def get_messages(
    conversation_id: int,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    members = (
        db.query(ConversationMember)
        .filter(ConversationMember.conversation_id == conversation_id)
        .all()
    )
    if not any(m.user_id == current_user.id for m in members):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not a member of this conversation",
        )
    other_last_read_id = max(
        ((m.last_read_message_id or 0) for m in members if m.user_id != current_user.id),
        default=0,
    )
    blocked_ids = get_blocked_user_ids(db, current_user.id)
    msg_q = (
        db.query(Message)
        .options(
            joinedload(Message.sender),
            joinedload(Message.media_assets),
            joinedload(Message.reply_to).joinedload(Message.sender),
            joinedload(Message.shared_post).joinedload(Post.author),
            joinedload(Message.shared_post).joinedload(Post.media_assets),
            joinedload(Message.reactions),
        )
        .filter(Message.conversation_id == conversation_id)
    )
    if blocked_ids:
        msg_q = msg_q.filter(Message.sender_id.notin_(blocked_ids))
    msgs = (
        msg_q.order_by(Message.created_at.asc(), Message.id.asc())
        .limit(200)
        .all()
    )
    return [_serialize_message(m, current_user.id, other_last_read_id) for m in msgs]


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
    if (
        payload.message_type == "text"
        and not payload.content.strip()
        and not media_ids
        and not payload.shared_post_id
    ):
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

    reply_msg: Optional[Message] = None
    if payload.reply_to_id is not None:
        reply_msg = (
            db.query(Message)
            .options(joinedload(Message.sender))
            .filter(
                Message.id == payload.reply_to_id,
                Message.conversation_id == conversation_id,
            )
            .first()
        )
        if not reply_msg:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Reply target message not found in this conversation",
            )

    shared_post_obj: Optional[Post] = None
    if payload.shared_post_id is not None:
        shared_post_obj = (
            db.query(Post)
            .options(joinedload(Post.author), joinedload(Post.media_assets))
            .filter(Post.id == payload.shared_post_id)
            .first()
        )
        if not shared_post_obj:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Shared post not found",
            )

    msg = Message(
        conversation_id=conversation_id,
        sender_id=current_user.id,
        content=payload.content.strip() or fallback_label,
        message_type=msg_type,
        voice_duration_sec=payload.voice_duration_sec,
        audio_data=payload.audio_data,
        reply_to_id=reply_msg.id if reply_msg else None,
        shared_post_id=shared_post_obj.id if shared_post_obj else None,
    )
    db.add(msg)
    db.flush()

    for asset in assets:
        asset.message_id = msg.id

    db.commit()

    # Build response directly from in-memory objects (avoids extra SELECT round-trips)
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
        reply_to=_build_reply_preview(reply_msg),
        shared_post=_build_shared_post_preview(shared_post_obj),
        is_deleted=False,
        reactions=[],
        read_by_other=False,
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


@router.delete("/api/conversations/{conversation_id}/messages/{message_id}")
async def delete_message(
    conversation_id: int,
    message_id: int,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    msg = (
        db.query(Message)
        .filter(
            Message.id == message_id,
            Message.conversation_id == conversation_id,
        )
        .first()
    )
    if not msg:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Message not found"
        )
    if msg.sender_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only unsend your own messages",
        )
    msg.is_deleted = True
    msg.content = ""
    msg.audio_data = None
    db.commit()

    member_ids = [
        row[0]
        for row in db.query(ConversationMember.user_id)
        .filter(ConversationMember.conversation_id == conversation_id)
        .all()
    ]
    asyncio.create_task(
        ws_manager.broadcast_to_users(
            member_ids,
            {
                "event": "message_deleted",
                "conversation_id": conversation_id,
                "message_id": message_id,
            },
        )
    )
    return {"deleted": True, "message_id": message_id}


def _toggle_reaction_sync(
    db: Session,
    conversation_id: int,
    message_id: int,
    user_id: int,
    emoji: str,
):
    membership = (
        db.query(ConversationMember.id)
        .filter(
            ConversationMember.conversation_id == conversation_id,
            ConversationMember.user_id == user_id,
        )
        .first()
    )
    if not membership:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not a member of this conversation",
        )
    msg = (
        db.query(Message)
        .filter(
            Message.id == message_id,
            Message.conversation_id == conversation_id,
            Message.is_deleted.is_(False),
        )
        .first()
    )
    if not msg:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Message not found"
        )

    existing = (
        db.query(MessageReaction)
        .filter(
            MessageReaction.message_id == message_id,
            MessageReaction.user_id == user_id,
            MessageReaction.emoji == emoji,
        )
        .first()
    )
    if existing:
        db.delete(existing)
        reacted = False
    else:
        db.add(MessageReaction(message_id=message_id, user_id=user_id, emoji=emoji))
        reacted = True

    try:
        db.commit()
    except IntegrityError:
        # Handle concurrent duplicate reaction insert gracefully.
        db.rollback()
        reacted = (
            db.query(MessageReaction.id)
            .filter(
                MessageReaction.message_id == message_id,
                MessageReaction.user_id == user_id,
                MessageReaction.emoji == emoji,
            )
            .first()
            is not None
        )

    all_reactions = (
        db.query(MessageReaction)
        .filter(MessageReaction.message_id == message_id)
        .all()
    )
    summary_for_me = _build_reactions_summary(all_reactions, user_id)
    raw_counts = _build_reactions_summary(all_reactions, None)

    member_ids = [
        row[0]
        for row in db.query(ConversationMember.user_id)
        .filter(ConversationMember.conversation_id == conversation_id)
        .all()
    ]
    return summary_for_me, raw_counts, member_ids, reacted


@router.post(
    "/api/conversations/{conversation_id}/messages/{message_id}/reactions",
    response_model=List[MessageReactionSummary],
)
async def toggle_message_reaction(
    conversation_id: int,
    message_id: int,
    payload: MessageReactionRequest,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    emoji = payload.emoji.strip()
    summary_for_me, raw_counts, member_ids, reacted = await run_in_threadpool(
        _toggle_reaction_sync,
        db,
        conversation_id,
        message_id,
        current_user.id,
        emoji,
    )

    await ws_manager.broadcast_to_users(
        member_ids,
        {
            "event": "message_reaction",
            "conversation_id": conversation_id,
            "message_id": message_id,
            "actor_id": current_user.id,
            "emoji": emoji,
            "reacted": reacted,
            "reactions": [r.model_dump() for r in raw_counts],
        },
    )
    return summary_for_me


@router.post("/api/conversations/{conversation_id}/read")
async def mark_conversation_read(
    conversation_id: int,
    payload: ReadReceiptRequest,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    member = (
        db.query(ConversationMember)
        .filter(
            ConversationMember.conversation_id == conversation_id,
            ConversationMember.user_id == current_user.id,
        )
        .first()
    )
    if not member:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not a member of this conversation",
        )
    prev = member.last_read_message_id or 0
    if payload.last_read_message_id > prev:
        member.last_read_message_id = payload.last_read_message_id
        db.commit()

        other_ids = [
            row[0]
            for row in db.query(ConversationMember.user_id)
            .filter(
                ConversationMember.conversation_id == conversation_id,
                ConversationMember.user_id != current_user.id,
            )
            .all()
        ]
        if other_ids:
            asyncio.create_task(
                ws_manager.broadcast_to_users(
                    other_ids,
                    {
                        "event": "messages_read",
                        "conversation_id": conversation_id,
                        "reader_id": current_user.id,
                        "last_read_message_id": payload.last_read_message_id,
                    },
                )
            )
    return {"ok": True, "last_read_message_id": member.last_read_message_id}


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
    await ws_manager.broadcast_presence(user_id, True)
    try:
        while True:
            data = await websocket.receive_json()
            event_type = data.get("event")
            if event_type == "ping":
                await websocket.send_json({"event": "pong"})
            elif event_type == "subscribe_presence":
                ws_manager.subscribe_presence(websocket)
                await websocket.send_json(
                    {
                        "event": "presence_snapshot",
                        "online_user_ids": ws_manager.online_user_ids(),
                    }
                )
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
        if not ws_manager.is_online(user_id):
            await ws_manager.broadcast_presence(user_id, False)
    except Exception:
        ws_manager.disconnect(user_id, websocket)
        if not ws_manager.is_online(user_id):
            await ws_manager.broadcast_presence(user_id, False)
