import uuid
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.database import engine
from app.main import app


@pytest.fixture
def client():
    with TestClient(app) as c:
        yield c
    with engine.begin() as conn:
        conn.execute(text("DELETE FROM users WHERE username LIKE 'stu_%'"))


def _register_and_verify(client: TestClient, suffix: str, password: str = "StrongPass123!"):
    username = f"stu_{suffix}"
    email = f"stu_{suffix}@university.edu"
    res = client.post(
        "/api/auth/register",
        json={
            "username": username,
            "email": email,
            "password": password,
            "full_name": f"Student {suffix}",
            "university": "State Tech",
            "major": "Computer Science",
            "graduation_year": 2027,
        },
    )
    assert res.status_code == 201, res.text
    data = res.json()
    token = data["access_token"]
    assert data["user"]["is_verified"] is True
    assert data["user"]["preferences"]["accent_color"] == "#D4AF37"
    assert data["user"]["preferences"]["theme_mode"] == "light"
    assert data["user"]["preferences"]["onboarding_completed"] is True
    return {"token": token, "user": data["user"], "password": password}


def test_onboarding_preferences_isolation_and_persistence(client: TestClient):
    s1 = _register_and_verify(client, uuid.uuid4().hex[:8])
    s2 = _register_and_verify(client, uuid.uuid4().hex[:8])

    h1 = {"Authorization": f"Bearer {s1['token']}"}
    h2 = {"Authorization": f"Bearer {s2['token']}"}

    # Invalid HEX and theme_mode rejected
    bad_hex = client.put("/api/preferences", json={"accent_color": "red"}, headers=h1)
    assert bad_hex.status_code == 422

    bad_mode = client.put("/api/preferences", json={"theme_mode": "neon"}, headers=h1)
    assert bad_mode.status_code == 422

    # Spoofed user_id rejected
    spoof = client.put(
        "/api/preferences",
        json={"user_id": s2["user"]["id"], "accent_color": "#F43F5E"},
        headers=h1,
    )
    assert spoof.status_code == 422

    # Student 1 completes onboarding with Ocean Blue + Light
    onboard1 = client.post(
        "/api/preferences/onboarding",
        json={"accent_color": "#3B82F6", "theme_mode": "light"},
        headers=h1,
    )
    assert onboard1.status_code == 200, onboard1.text
    assert onboard1.json()["accent_color"] == "#3B82F6"
    assert onboard1.json()["theme_mode"] == "light"
    assert onboard1.json()["onboarding_completed"] is True

    # Student 2 completes onboarding with Purple + System
    onboard2 = client.post(
        "/api/preferences/onboarding",
        json={"accent_color": "#a855f7", "theme_mode": "system"},
        headers=h2,
    )
    assert onboard2.status_code == 200, onboard2.text
    assert onboard2.json()["accent_color"] == "#A855F7"
    assert onboard2.json()["theme_mode"] == "system"
    assert onboard2.json()["onboarding_completed"] is True

    # Student 1 still has Ocean Blue + Light (independent from Student 2)
    p1 = client.get("/api/preferences", headers=h1)
    assert p1.status_code == 200
    assert p1.json()["accent_color"] == "#3B82F6"
    assert p1.json()["theme_mode"] == "light"

    # Re-login restores Student 1's saved MySQL preferences
    relogin = client.post(
        "/api/auth/login",
        json={"identifier": s1["user"]["username"], "password": s1["password"]},
    )
    assert relogin.status_code == 200
    assert relogin.json()["user"]["preferences"]["accent_color"] == "#3B82F6"
    assert relogin.json()["user"]["preferences"]["theme_mode"] == "light"
    assert relogin.json()["user"]["preferences"]["onboarding_completed"] is True

    # Appearance Settings update & reset to defaults
    updated = client.put(
        "/api/preferences",
        json={"accent_color": "#D4AF37", "theme_mode": "dark"},
        headers=h1,
    )
    assert updated.status_code == 200
    assert updated.json()["accent_color"] == "#D4AF37"

    reset = client.post("/api/preferences/reset", headers=h1)
    assert reset.status_code == 200
    assert reset.json()["accent_color"] == "#D4AF37"
    assert reset.json()["theme_mode"] == "light"


def test_social_features_chat_and_websocket(client: TestClient):
    s1 = _register_and_verify(client, uuid.uuid4().hex[:8])
    s2 = _register_and_verify(client, uuid.uuid4().hex[:8])
    h1 = {"Authorization": f"Bearer {s1['token']}"}
    h2 = {"Authorization": f"Bearer {s2['token']}"}

    # Complete onboarding
    client.post("/api/preferences/onboarding", json={}, headers=h1)
    client.post("/api/preferences/onboarding", json={}, headers=h2)

    # Create achievement post
    post_res = client.post(
        "/api/posts",
        json={
            "title": "Won Campus Hackathon",
            "content": "Built an accessibility study assistant.",
            "category": "Hackathon",
            "tags": "hackathon,ai",
        },
        headers=h1,
    )
    assert post_res.status_code == 201
    post_id = post_res.json()["id"]

    # Student 2 likes, bookmarks, comments, and follows Student 1
    like_res = client.post(f"/api/posts/{post_id}/like", headers=h2)
    assert like_res.status_code == 200
    assert like_res.json()["liked"] is True

    bm_res = client.post(f"/api/posts/{post_id}/bookmark", headers=h2)
    assert bm_res.status_code == 200
    assert bm_res.json()["bookmarked"] is True

    cmt_res = client.post(
        f"/api/posts/{post_id}/comments",
        json={"content": "Congrats on the win!"},
        headers=h2,
    )
    assert cmt_res.status_code == 201

    follow_res = client.post(f"/api/users/{s1['user']['id']}/follow", headers=h2)
    assert follow_res.status_code == 200
    assert follow_res.json()["following"] is True

    # Student 1 receives notifications
    notifs = client.get("/api/notifications", headers=h1)
    assert notifs.status_code == 200
    assert len(notifs.json()) >= 3

    # Direct conversation + WebSocket real-time delivery
    conv_res = client.post(
        "/api/conversations",
        json={"member_ids": [s2["user"]["id"]], "is_group": False},
        headers=h1,
    )
    assert conv_res.status_code == 201
    conv_id = conv_res.json()["id"]

    with client.websocket_connect(f"/ws/chat?token={s1['token']}") as ws1, client.websocket_connect(
        f"/ws/chat?token={s2['token']}"
    ) as ws2:
        send_res = client.post(
            f"/api/conversations/{conv_id}/messages",
            json={"content": "Hey, great project!", "message_type": "text"},
            headers=h1,
        )
        assert send_res.status_code == 201
        ev1 = ws1.receive_json()
        ev2 = ws2.receive_json()
        assert ev1["event"] == "new_message"
        assert ev2["event"] == "new_message"
        assert ev1["message"]["content"] == "Hey, great project!"
        assert ev2["message"]["content"] == "Hey, great project!"

        reply_res = client.post(
            f"/api/conversations/{conv_id}/messages",
            json={"content": "Thanks! Let's team up.", "message_type": "text"},
            headers=h2,
        )
        assert reply_res.status_code == 201
        rev1 = ws1.receive_json()
        rev2 = ws2.receive_json()
        assert rev1["event"] == "new_message"
        assert rev2["event"] == "new_message"
        assert rev1["message"]["content"] == "Thanks! Let's team up."
        assert rev2["message"]["content"] == "Thanks! Let's team up."
