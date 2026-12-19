import asyncio
from collections import defaultdict
from typing import Dict, List
from fastapi import WebSocket


class ConnectionManager:
    def __init__(self) -> None:
        self.user_connections: Dict[int, List[WebSocket]] = defaultdict(list)
        self.presence_subscribers: set[WebSocket] = set()

    async def connect(self, user_id: int, websocket: WebSocket) -> None:
        await websocket.accept()
        self.user_connections[user_id].append(websocket)

    def disconnect(self, user_id: int, websocket: WebSocket) -> None:
        self.presence_subscribers.discard(websocket)
        conns = self.user_connections.get(user_id)
        if not conns:
            return
        if websocket in conns:
            conns.remove(websocket)
        if not conns:
            self.user_connections.pop(user_id, None)

    def is_online(self, user_id: int) -> bool:
        return bool(self.user_connections.get(user_id))

    def online_user_ids(self) -> List[int]:
        return [uid for uid, conns in self.user_connections.items() if conns]

    def subscribe_presence(self, websocket: WebSocket) -> None:
        self.presence_subscribers.add(websocket)

    async def broadcast_presence(self, user_id: int, online: bool) -> None:
        if not self.presence_subscribers:
            return
        payload = {"event": "presence", "user_id": user_id, "online": online}
        dead: List[WebSocket] = []
        for ws in list(self.presence_subscribers):
            try:
                await ws.send_json(payload)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.presence_subscribers.discard(ws)

    async def send_to_user(self, user_id: int, payload: dict) -> None:
        conns = list(self.user_connections.get(user_id, []))
        if not conns:
            return

        async def _send_one(ws: WebSocket) -> None:
            try:
                await ws.send_json(payload)
            except Exception:
                self.disconnect(user_id, ws)

        await asyncio.gather(*(_send_one(ws) for ws in conns))

    async def broadcast_to_users(self, user_ids: List[int], payload: dict) -> None:
        unique_ids = set(user_ids)
        if not unique_ids:
            return
        await asyncio.gather(
            *(self.send_to_user(uid, payload) for uid in unique_ids),
            return_exceptions=True,
        )


ws_manager = ConnectionManager()
