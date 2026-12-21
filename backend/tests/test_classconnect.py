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
        s2_notifs = client.get("/api/notifications", headers=h2)
        assert s2_notifs.status_code == 200
        assert all(n["type"] != "message" for n in s2_notifs.json())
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


def _make_png_bytes(color=(16, 185, 129)) -> bytes:
    import io
    from PIL import Image

    buf = io.BytesIO()
    Image.new("RGB", (64, 64), color=color).save(buf, format="PNG")
    return buf.getvalue()


def test_media_uploads_posts_chat_and_access_control(client: TestClient):
    s1 = _register_and_verify(client, uuid.uuid4().hex[:8])
    s2 = _register_and_verify(client, uuid.uuid4().hex[:8])
    s3 = _register_and_verify(client, uuid.uuid4().hex[:8])

    h1 = {"Authorization": f"Bearer {s1['token']}"}
    h2 = {"Authorization": f"Bearer {s2['token']}"}
    h3 = {"Authorization": f"Bearer {s3['token']}"}

    png_bytes = _make_png_bytes()
    mp4_bytes = b"\x00\x00\x00\x18ftypisom\x00\x00\x02\x00isomiso2mp41"

    # Reject executable disguised as .jpg
    bad_upload = client.post(
        "/api/media/upload",
        files={"file": ("malware.jpg", b"MZ\x90\x00\x03\x00\x00\x00\x04\x00\x00\x00", "image/jpeg")},
        data={"scope": "post"},
        headers=h1,
    )
    assert bad_upload.status_code == 400

    # Upload 2 images + 1 video and attach to a single post
    img1 = client.post(
        "/api/media/upload",
        files={"file": ("shot1.png", png_bytes, "image/png")},
        data={"scope": "post"},
        headers=h1,
    )
    assert img1.status_code == 201, img1.text
    assert img1.json()["media_type"] == "image"
    assert img1.json()["width"] == 64

    img2 = client.post(
        "/api/media/upload",
        files={"file": ("shot2.png", _make_png_bytes((212, 175, 55)), "image/png")},
        data={"scope": "post"},
        headers=h1,
    )
    assert img2.status_code == 201

    vid = client.post(
        "/api/media/upload",
        files={"file": ("demo.mp4", mp4_bytes, "video/mp4")},
        data={"scope": "post"},
        headers=h1,
    )
    assert vid.status_code == 201
    assert vid.json()["media_type"] == "video"
    assert vid.json()["mime_type"] == "video/mp4"

    post_res = client.post(
        "/api/posts",
        json={
            "title": "Campus Media Demo",
            "content": "Photos and video attached",
            "category": "Project",
            "media_ids": [img1.json()["id"], img2.json()["id"], vid.json()["id"]],
        },
        headers=h1,
    )
    assert post_res.status_code == 201, post_res.text
    assert len(post_res.json()["media"]) == 3

    # Private conversation between s1 & s2
    conv_res = client.post(
        "/api/conversations",
        json={"member_ids": [s2["user"]["id"]], "is_group": False},
        headers=h1,
    )
    assert conv_res.status_code == 201
    conv_id = conv_res.json()["id"]

    # Unauthorized s3 cannot upload to s1/s2 conversation
    unauth_up = client.post(
        "/api/media/upload",
        files={"file": ("intrude.png", png_bytes, "image/png")},
        data={"scope": "chat", "conversation_id": str(conv_id)},
        headers=h3,
    )
    assert unauth_up.status_code == 403

    chat_img = client.post(
        "/api/media/upload",
        files={"file": ("notes.png", png_bytes, "image/png")},
        data={"scope": "chat", "conversation_id": str(conv_id)},
        headers=h1,
    )
    assert chat_img.status_code == 201
    chat_media_id = chat_img.json()["id"]

    with client.websocket_connect(f"/ws/chat?token={s2['token']}") as ws2:
        msg_res = client.post(
            f"/api/conversations/{conv_id}/messages",
            json={
                "content": "Check these notes",
                "message_type": "image",
                "media_ids": [chat_media_id],
            },
            headers=h1,
        )
        assert msg_res.status_code == 201
        assert len(msg_res.json()["media"]) == 1
        ws_ev = ws2.receive_json()
        assert ws_ev["event"] == "new_message"
        assert ws_ev["message"]["media"][0]["id"] == chat_media_id

    # Private attachment access control: s2 allowed (200 local or 307 signed redirect), s3 forbidden (403), anon unauthorized (401)
    r_allowed = client.get(
        f"/api/media/{chat_media_id}/file", headers=h2, follow_redirects=False
    )
    assert r_allowed.status_code in (200, 307)
    if r_allowed.status_code == 307:
        assert r_allowed.headers["location"].startswith("https://")
    assert client.get(f"/api/media/{chat_media_id}/file", headers=h3).status_code == 403
    assert client.get(f"/api/media/{chat_media_id}/file").status_code == 401


def test_profile_picture_and_website_link(client: TestClient):
    s1 = _register_and_verify(client, uuid.uuid4().hex[:8])
    s2 = _register_and_verify(client, uuid.uuid4().hex[:8])

    h1 = {"Authorization": f"Bearer {s1['token']}"}
    h2 = {"Authorization": f"Bearer {s2['token']}"}
    png_bytes = _make_png_bytes((212, 175, 55))

    # Reject non-JPG/PNG/WebP for avatar scope (e.g. GIF)
    gif_bytes = b"GIF89a\x01\x00\x01\x00\x80\x00\x00\xff\xff\xff\x00\x00\x00!\xf9\x04\x01\x00\x00\x00\x00,\x00\x00\x00\x00\x01\x00\x01\x00\x00\x02\x02D\x01\x00;"
    bad_avatar = client.post(
        "/api/media/upload",
        files={"file": ("anim.gif", gif_bytes, "image/gif")},
        data={"scope": "avatar"},
        headers=h1,
    )
    assert bad_avatar.status_code == 400

    # Upload valid PNG avatar
    up_avatar = client.post(
        "/api/media/upload",
        files={"file": ("avatar.png", png_bytes, "image/png")},
        data={"scope": "avatar"},
        headers=h1,
    )
    assert up_avatar.status_code == 201, up_avatar.text
    avatar_url = up_avatar.json()["url"]

    # Reject unsafe website URL
    bad_url = client.put(
        "/api/users/me",
        json={"website_url": "javascript:alert(1)"},
        headers=h1,
    )
    assert bad_url.status_code == 422

    # Save profile changes with normalized website_url and new username
    new_username = f"updated_{uuid.uuid4().hex[:8]}"
    upd = client.put(
        "/api/users/me",
        json={
            "full_name": "Updated Student",
            "username": new_username,
            "bio": "Building ClassConnect",
            "website_url": "github.com/apollo-student",
            "avatar_url": avatar_url,
            "university": "The Apollo University",
            "major": "Cybersecurity",
            "graduation_year": 2028,
        },
        headers=h1,
    )
    assert upd.status_code == 200, upd.text
    data = upd.json()
    assert data["username"] == new_username
    assert data["website_url"] == "https://github.com/apollo-student"
    assert data["avatar_url"] == avatar_url

    # Another student views the public profile and accesses the avatar
    pub = client.get(f"/api/users/{new_username}", headers=h2)
    assert pub.status_code == 200, pub.text
    pub_json = pub.json()
    assert pub_json["full_name"] == "Updated Student"
    assert pub_json["website_url"] == "https://github.com/apollo-student"
    assert pub_json["avatar_url"] == avatar_url

    avatar_resp = client.get(avatar_url, headers=h2, follow_redirects=False)
    assert avatar_resp.status_code in (200, 307)

    # Remove avatar and confirm persistence
    removed = client.put("/api/users/me", json={"avatar_url": ""}, headers=h1)
    assert removed.status_code == 200
    assert removed.json()["avatar_url"] == ""
    pub_after = client.get(f"/api/users/{new_username}", headers=h2)
    assert pub_after.json()["avatar_url"] == ""


def test_search_only_user_discovery_and_privacy(client: TestClient):
    s1 = _register_and_verify(client, uuid.uuid4().hex[:8])
    unique_tag = uuid.uuid4().hex[:8]
    r2 = client.post(
        "/api/auth/register",
        json={
            "username": f"hidden_{unique_tag}",
            "email": f"hidden_{unique_tag}@apollo.edu",
            "password": "Password123!",
            "full_name": f"Hidden Scholar {unique_tag}",
            "university": "Apollo University",
            "major": "Cybersecurity",
            "graduation_year": 2028,
        },
    )
    assert r2.status_code in (200, 201), r2.text

    h1 = {"Authorization": f"Bearer {s1['token']}"}

    # Unauthenticated calls are rejected
    assert client.get("/api/users?q=hidden").status_code == 401
    assert client.get("/api/users/connections").status_code == 401

    # Empty or whitespace search must not list registered users
    assert client.get("/api/users", headers=h1).json() == []
    assert client.get("/api/users?q=   ", headers=h1).json() == []

    # Connections must not include newly registered unfollowed users
    connections = client.get("/api/users/connections", headers=h1).json()
    assert all(u["username"] != f"hidden_{unique_tag}" for u in connections)

    # University-only query does not dump all students
    uni_res = client.get("/api/users?q=Apollo", headers=h1).json()
    assert all(u["username"] != f"hidden_{unique_tag}" for u in uni_res)

    # Exact & partial search by name and username finds the user without exposing email/password
    for q in (
        f"hidden_{unique_tag}",
        f"hid_{unique_tag}"[:4] + unique_tag[:4],
        f"Hidden Scholar {unique_tag}",
        f"Scholar {unique_tag}",
    ):
        if q.startswith("hid_"):
            q = f"hidden_{unique_tag[:4]}"
        found = client.get(f"/api/users?q={q}", headers=h1).json()
        match = [u for u in found if u["username"] == f"hidden_{unique_tag}"]
        assert len(match) == 1
        assert "email" not in match[0]
        assert "password_hash" not in match[0]

    # Public profile opens cleanly without exposing sensitive fields
    prof = client.get(f"/api/users/hidden_{unique_tag}", headers=h1)
    assert prof.status_code == 200
    assert prof.json()["username"] == f"hidden_{unique_tag}"
    assert "email" not in prof.json()
    assert "password_hash" not in prof.json()


def test_stories_followers_and_avatar_auth_me(client: TestClient):
    from datetime import timedelta
    from app.database import SessionLocal
    from app.models import Story, utcnow

    s1 = _register_and_verify(client, uuid.uuid4().hex[:8])
    s2 = _register_and_verify(client, uuid.uuid4().hex[:8])
    s3 = _register_and_verify(client, uuid.uuid4().hex[:8])

    h1 = {"Authorization": f"Bearer {s1['token']}"}
    h2 = {"Authorization": f"Bearer {s2['token']}"}
    h3 = {"Authorization": f"Bearer {s3['token']}"}

    # 1. Avatar sync in /api/auth/me and /api/auth/login
    png_bytes = _make_png_bytes((212, 175, 55))
    up_av = client.post(
        "/api/media/upload",
        files={"file": ("me.png", png_bytes, "image/png")},
        data={"scope": "avatar"},
        headers=h1,
    )
    assert up_av.status_code == 201
    av_url = up_av.json()["url"]
    assert client.put("/api/users/me", json={"avatar_url": av_url}, headers=h1).status_code == 200
    assert client.get("/api/auth/me", headers=h1).json()["avatar_url"] == av_url
    relogin = client.post(
        "/api/auth/login",
        json={"identifier": s1["user"]["username"], "password": s1["password"]},
    )
    assert relogin.status_code == 200
    assert relogin.json()["user"]["avatar_url"] == av_url

    # 2. Followers & Following lists + unfollow count update
    assert client.post(f"/api/users/{s1['user']['id']}/follow", headers=h2).status_code == 200
    followers = client.get(f"/api/users/{s1['user']['username']}/followers", headers=h1).json()
    assert followers["total"] == 1
    assert followers["items"][0]["username"] == s2["user"]["username"]

    following = client.get(f"/api/users/{s2['user']['username']}/following", headers=h2).json()
    assert following["total"] == 1
    assert following["items"][0]["username"] == s1["user"]["username"]

    # 3. Photo & Video Stories + ownership + 24h expiration
    up_story_img = client.post(
        "/api/media/upload",
        files={"file": ("story.png", png_bytes, "image/png")},
        data={"scope": "story"},
        headers=h1,
    )
    assert up_story_img.status_code == 201
    st_img = client.post(
        "/api/stories",
        json={"media_id": up_story_img.json()["id"], "caption": "Campus win"},
        headers=h1,
    )
    assert st_img.status_code == 201
    st_img_id = st_img.json()["id"]

    mp4_bytes = b"\x00\x00\x00\x18ftypisom\x00\x00\x02\x00isomiso2mp41"
    up_story_vid = client.post(
        "/api/media/upload",
        files={"file": ("clip.mp4", mp4_bytes, "video/mp4")},
        data={"scope": "story"},
        headers=h1,
    )
    assert up_story_vid.status_code == 201
    st_vid = client.post(
        "/api/stories",
        json={"media_id": up_story_vid.json()["id"], "caption": "Demo clip"},
        headers=h1,
    )
    assert st_vid.status_code == 201

    # s2 (follower) sees s1's stories; s3 (non-follower) does not in /api/stories
    s2_feed = client.get("/api/stories", headers=h2).json()
    assert any(g["author"]["id"] == s1["user"]["id"] and len(g["stories"]) == 2 for g in s2_feed)
    s3_feed = client.get("/api/stories", headers=h3).json()
    assert all(g["author"]["id"] != s1["user"]["id"] for g in s3_feed)

    # Another student cannot delete s1's story (403)
    assert client.delete(f"/api/stories/{st_img_id}", headers=h2).status_code == 403

    # 4. Share a post to story -> expiring story leaves permanent post intact
    up_post_img = client.post(
        "/api/media/upload",
        files={"file": ("post.png", png_bytes, "image/png")},
        data={"scope": "post"},
        headers=h1,
    )
    assert up_post_img.status_code == 201
    shared_post = client.post(
        "/api/posts",
        json={
            "title": "Permanent Achievement",
            "content": "Shared to both feed and story",
            "category": "Project",
            "media_ids": [up_post_img.json()["id"]],
            "share_to_story": True,
        },
        headers=h1,
    )
    assert shared_post.status_code == 201
    shared_post_id = shared_post.json()["id"]

    user_stories = client.get(f"/api/users/{s1['user']['username']}/stories", headers=h2).json()
    assert len(user_stories) == 3

    # Force all s1 stories to be expired (>24h ago) in DB
    from app.database import SessionLocal
    from app.models import User

    db = SessionLocal()
    try:
        for row in db.query(Story).filter(Story.author_id == s1["user"]["id"]).all():
            row.expires_at = utcnow() - timedelta(minutes=5)
        db.commit()
    finally:
        db.close()

    # Expired stories are excluded and cleaned up, while permanent post remains!
    assert client.get(f"/api/users/{s1['user']['username']}/stories", headers=h2).json() == []
    s2_feed_after = client.get("/api/stories", headers=h2).json()
    assert all(g["author"]["id"] != s1["user"]["id"] for g in s2_feed_after)

    posts_after = client.get(f"/api/posts?tab=user&username={s1['user']['username']}", headers=h2).json()
    assert any(p["id"] == shared_post_id and len(p["media"]) == 1 for p in posts_after)

    # Unfollow updates counts
    assert client.post(f"/api/users/{s1['user']['id']}/follow", headers=h2).status_code == 200
    assert client.get(f"/api/users/{s1['user']['username']}/followers", headers=h1).json()["total"] == 0


def test_block_and_unblock_visibility_isolation(client: TestClient):
    s1 = _register_and_verify(client, uuid.uuid4().hex[:8])
    s2 = _register_and_verify(client, uuid.uuid4().hex[:8])
    s3 = _register_and_verify(client, uuid.uuid4().hex[:8])

    h1 = {"Authorization": f"Bearer {s1['token']}"}
    h2 = {"Authorization": f"Bearer {s2['token']}"}
    h3 = {"Authorization": f"Bearer {s3['token']}"}

    # s1 follows s2 and s3
    assert client.post(f"/api/users/{s2['user']['id']}/follow", headers=h1).status_code == 200
    assert client.post(f"/api/users/{s3['user']['id']}/follow", headers=h1).status_code == 200

    # Each posts an achievement
    p1 = client.post("/api/posts", json={"title": "Post by S1", "content": "Hello", "category": "Project"}, headers=h1).json()
    p2 = client.post("/api/posts", json={"title": "Post by S2", "content": "Hello", "category": "Project"}, headers=h2).json()
    p3 = client.post("/api/posts", json={"title": "Post by S3", "content": "Hello", "category": "Project"}, headers=h3).json()

    # Create a group chat with s1, s2, s3 before blocking
    grp = client.post("/api/conversations", json={"member_ids": [s2["user"]["id"], s3["user"]["id"]], "is_group": True, "name": "Study"}, headers=h1)
    assert grp.status_code == 201
    grp_id = grp.json()["id"]

    # s1 blocks s2
    blk = client.post(f"/api/users/{s2['user']['id']}/block", headers=h1)
    assert blk.status_code == 200 and blk.json()["blocked"] is True

    # Listed in /api/users/blocked
    blocked_list = client.get("/api/users/blocked", headers=h1).json()
    assert [u["id"] for u in blocked_list] == [s2["user"]["id"]]

    # s1 cannot see s2's post, but still sees s3's post
    s1_feed_ids = {p["id"] for p in client.get("/api/posts?tab=all", headers=h1).json()}
    assert p2["id"] not in s1_feed_ids
    assert p3["id"] in s1_feed_ids

    # s2 cannot see s1's post, but still sees s3's post
    s2_feed_ids = {p["id"] for p in client.get("/api/posts?tab=all", headers=h2).json()}
    assert p1["id"] not in s2_feed_ids
    assert p3["id"] in s2_feed_ids

    # Direct DM creation between s1 and s2 is blocked (403)
    assert client.post("/api/conversations", json={"member_ids": [s2["user"]["id"]], "is_group": False}, headers=h1).status_code == 403

    # In group chat, s1's message is visible to s3 but hidden from s2
    gm = client.post(f"/api/conversations/{grp_id}/messages", json={"content": "Group update", "message_type": "text"}, headers=h1)
    assert gm.status_code == 201
    s3_msgs = client.get(f"/api/conversations/{grp_id}/messages", headers=h3).json()
    s2_msgs = client.get(f"/api/conversations/{grp_id}/messages", headers=h2).json()
    assert any(m["content"] == "Group update" for m in s3_msgs)
    assert all(m["sender_id"] != s1["user"]["id"] for m in s2_msgs)

    # s1 unblocks s2
    unblk = client.post(f"/api/users/{s2['user']['id']}/block", headers=h1)
    assert unblk.status_code == 200 and unblk.json()["blocked"] is False
    assert client.get("/api/users/blocked", headers=h1).json() == []
    s2_feed_after = {p["id"] for p in client.get("/api/posts?tab=all", headers=h2).json()}
    assert p1["id"] in s2_feed_after


def test_follow_search_and_counts(client: TestClient):
    s1 = _register_and_verify(client, f"alice_{uuid.uuid4().hex[:6]}")
    s2 = _register_and_verify(client, f"bob_{uuid.uuid4().hex[:6]}")
    s3 = _register_and_verify(client, f"charlie_{uuid.uuid4().hex[:6]}")

    h1 = {"Authorization": f"Bearer {s1['token']}"}
    h2 = {"Authorization": f"Bearer {s2['token']}"}
    h3 = {"Authorization": f"Bearer {s3['token']}"}

    # Bob and Charlie follow Alice
    r2 = client.post(f"/api/users/{s1['user']['id']}/follow", headers=h2)
    assert r2.status_code == 200
    assert r2.json()["following"] is True
    assert r2.json()["followers_count"] == 1
    assert r2.json()["my_following_count"] == 1

    r3 = client.post(f"/api/users/{s1['user']['id']}/follow", headers=h3)
    assert r3.status_code == 200
    assert r3.json()["followers_count"] == 2
    assert r3.json()["my_following_count"] == 1

    # Search Alice's followers
    all_f = client.get(f"/api/users/{s1['user']['username']}/followers", headers=h1).json()
    assert all_f["total"] == 2

    bob_q = client.get(f"/api/users/{s1['user']['username']}/followers?q=bob_", headers=h1).json()
    assert bob_q["total"] == 1
    assert bob_q["items"][0]["username"] == s2["user"]["username"]

    # Alice follows Bob and Charlie, then searches her following list
    client.post(f"/api/users/{s2['user']['id']}/follow", headers=h1)
    r_al_ch = client.post(f"/api/users/{s3['user']['id']}/follow", headers=h1)
    assert r_al_ch.json()["my_following_count"] == 2

    charlie_q = client.get(f"/api/users/{s1['user']['username']}/following?q=@charlie_", headers=h1).json()
    assert charlie_q["total"] == 1
    assert charlie_q["items"][0]["username"] == s3["user"]["username"]

    # Unfollow Charlie updates my_following_count immediately
    unfollow_r = client.post(f"/api/users/{s3['user']['id']}/follow", headers=h1)
    assert unfollow_r.status_code == 200
    assert unfollow_r.json()["following"] is False
    assert unfollow_r.json()["my_following_count"] == 1


def test_microsoft_single_tenant_auth_and_validation(client: TestClient, monkeypatch):
    from datetime import datetime, timedelta, timezone
    from urllib.parse import parse_qs, urlparse
    import jwt as pyjwt
    from cryptography.hazmat.primitives.asymmetric import rsa
    from fastapi import HTTPException

    from app.config import Settings
    from app.microsoft_auth import (
        MICROSOFT_PERSONAL_TENANT_ID,
        verify_id_token_claims,
    )

    # 1. With placeholder env vars, Microsoft login cleanly reports 503 (not configured)
    cfg = client.get("/api/auth/config")
    assert cfg.status_code == 200
    assert cfg.json()["microsoft_enabled"] is False
    assert cfg.json()["legacy_login_enabled"] is True

    unconf = client.get("/api/auth/microsoft/login")
    assert unconf.status_code == 503

    # 2. Test RS256 ID token + single-tenant tid + oid + nonce validation using ephemeral test RSA keys
    private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    public_key = private_key.public_key()

    test_tenant = "11111111-2222-3333-4444-555555555555"
    test_client_id = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"
    test_settings = Settings(
        microsoft_tenant_id=test_tenant,
        microsoft_client_id=test_client_id,
        microsoft_client_secret="test-secret-only",
        microsoft_redirect_uri="http://localhost:5173/auth/microsoft/callback",
    )

    def make_id_token(tid: str, nonce: str = "nonce-123", oid: str = "oid-user-1") -> str:
        now = datetime.now(timezone.utc)
        return pyjwt.encode(
            {
                "iss": f"https://login.microsoftonline.com/{test_tenant}/v2.0",
                "aud": test_client_id,
                "sub": "sub-123",
                "oid": oid,
                "tid": tid,
                "nonce": nonce,
                "email": f"{oid}@apollouniversity.edu.in",
                "name": "Apollo Student",
                "iat": int(now.timestamp()),
                "exp": int((now + timedelta(minutes=10)).timestamp()),
            },
            private_key,
            algorithm="RS256",
        )

    # Valid Apollo University tenant token succeeds
    valid_claims = verify_id_token_claims(
        make_id_token(test_tenant), "nonce-123", test_settings, signing_key=public_key
    )
    assert valid_claims["oid"] == "oid-user-1"
    assert valid_claims["tid"] == test_tenant

    # Personal Microsoft account (MSA) is rejected with 403
    try:
        verify_id_token_claims(
            make_id_token(MICROSOFT_PERSONAL_TENANT_ID),
            "nonce-123",
            test_settings,
            signing_key=public_key,
        )
        assert False, "Personal Microsoft tenant must be rejected"
    except HTTPException as exc:
        assert exc.status_code == 403

    # External organization tenant is rejected with 403
    try:
        verify_id_token_claims(
            make_id_token("99999999-9999-9999-9999-999999999999"),
            "nonce-123",
            test_settings,
            signing_key=public_key,
        )
        assert False, "External organization tenant must be rejected"
    except HTTPException as exc:
        assert exc.status_code == 403

    # Nonce mismatch is rejected with 401
    try:
        verify_id_token_claims(
            make_id_token(test_tenant, nonce="wrong-nonce"),
            "nonce-123",
            test_settings,
            signing_key=public_key,
        )
        assert False, "Nonce mismatch must be rejected"
    except HTTPException as exc:
        assert exc.status_code == 401

    # 3. Full /api/auth/microsoft/login -> /api/auth/microsoft/callback flow (mocked token exchange)
    monkeypatch.setattr("app.routers.auth.get_settings", lambda: test_settings)
    login_res = client.get("/api/auth/microsoft/login")
    assert login_res.status_code == 200
    auth_url = login_res.json()["authorize_url"]
    parsed_q = parse_qs(urlparse(auth_url).query)
    state_val = parsed_q["state"][0]
    nonce_val = parsed_q["nonce"][0]

    oid_unique = f"oid_{uuid.uuid4().hex[:8]}"
    monkeypatch.setattr(
        "app.routers.auth.exchange_code_for_tokens",
        lambda code, verifier, settings: {
            "id_token": make_id_token(test_tenant, nonce=nonce_val, oid=oid_unique)
        },
    )
    monkeypatch.setattr(
        "app.routers.auth.verify_id_token_claims",
        lambda id_token, expected_nonce, settings: verify_id_token_claims(
            id_token, expected_nonce, settings, signing_key=public_key
        ),
    )

    cb_res = client.post(
        "/api/auth/microsoft/callback",
        json={"code": "mock-auth-code", "state": state_val},
    )
    assert cb_res.status_code == 200
    body = cb_res.json()
    assert body["access_token"]
    assert body["user"]["microsoft_linked"] is True
    assert body["user"]["roles"] == ["STUDENT"]


def test_pytest_isolated_from_dev_and_prod_db():
    from app.config import get_settings

    assert engine.url.database == "classconnect_test"
    assert "test" in (engine.url.database or "").lower()
    assert get_settings().auto_create_schema is True


def test_account_deactivate_and_permanent_delete(client):
    suffix = uuid.uuid4().hex[:8]
    password = "StrongPassword123!"
    reg = client.post(
        "/api/auth/register",
        json={
            "username": f"acct_{suffix}",
            "email": f"acct_{suffix}@apollo.edu",
            "password": password,
            "full_name": f"Acct User {suffix}",
        },
    )
    assert reg.status_code == 201
    token = reg.json()["access_token"]
    user_id = reg.json()["user"]["id"]
    headers = {"Authorization": f"Bearer {token}"}

    # Register a second user to verify visibility
    viewer_reg = client.post(
        "/api/auth/register",
        json={
            "username": f"view_{suffix}",
            "email": f"view_{suffix}@apollo.edu",
            "password": password,
            "full_name": f"Viewer {suffix}",
        },
    )
    assert viewer_reg.status_code == 201
    viewer_headers = {"Authorization": f"Bearer {viewer_reg.json()['access_token']}"}

    # Create a post as acct
    post_res = client.post(
        "/api/posts",
        json={
            "title": f"Visible Title {suffix}",
            "content": f"Visible post {suffix}",
            "category": "Project",
        },
        headers=headers,
    )
    assert post_res.status_code == 201
    post_id = post_res.json()["id"]

    # 1. Temporary deactivation hides user & their posts, and blocks old token until next login
    deact = client.post("/api/users/me/deactivate", headers=headers)
    assert deact.status_code == 200
    assert deact.json()["account_status"] == "deactivated"

    me_while_deact = client.get("/api/auth/me", headers=headers)
    assert me_while_deact.status_code == 403

    # Hidden from search, profile, and feed for other users
    assert client.get(f"/api/users?q=acct_{suffix}", headers=viewer_headers).json() == []
    assert client.get(f"/api/users/acct_{suffix}", headers=viewer_headers).status_code == 404
    feed_ids_hidden = [p["id"] for p in client.get("/api/posts", headers=viewer_headers).json()]
    assert post_id not in feed_ids_hidden

    # Logging back in reactivates the account and restores visibility
    relogin = client.post(
        "/api/auth/login",
        json={"identifier": f"acct_{suffix}@apollo.edu", "password": password},
    )
    assert relogin.status_code == 200
    assert relogin.json()["user"]["account_status"] == "active"
    new_headers = {"Authorization": f"Bearer {relogin.json()['access_token']}"}

    assert client.get(f"/api/users/acct_{suffix}", headers=viewer_headers).status_code == 200
    feed_ids_visible = [p["id"] for p in client.get("/api/posts", headers=viewer_headers).json()]
    assert post_id in feed_ids_visible

    # 2. Permanent deletion rejects wrong password
    wrong_del = client.post(
        "/api/users/me/delete",
        json={"password": "WrongPassword999!"},
        headers=new_headers,
    )
    assert wrong_del.status_code == 400

    # User still exists after wrong password
    assert client.get("/api/auth/me", headers=new_headers).status_code == 200

    # 3. Permanent deletion succeeds with correct password & removes DB row
    good_del = client.post(
        "/api/users/me/delete",
        json={"password": password},
        headers=new_headers,
    )
    assert good_del.status_code == 200
    assert good_del.json()["deleted"] is True

    # Token and login no longer work, and user row is gone from DB
    assert client.get("/api/auth/me", headers=new_headers).status_code == 401
    assert (
        client.post(
            "/api/auth/login",
            json={"identifier": f"acct_{suffix}@apollo.edu", "password": password},
        ).status_code
        == 401
    )
    from app.database import SessionLocal
    from app.models import User

    db = SessionLocal()
    try:
        assert db.query(User).filter(User.id == user_id).first() is None
    finally:
        db.close()


def test_batch1_messaging_and_stories(client):
    import base64

    suffix = uuid.uuid4().hex[:8]
    u1 = _register_and_verify(client, f"b1a_{suffix}")
    u2 = _register_and_verify(client, f"b1b_{suffix}")
    h1 = {"Authorization": f"Bearer {u1['token']}"}
    h2 = {"Authorization": f"Bearer {u2['token']}"}
    png_1x1 = base64.b64decode(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII="
    )

    # Create post by u1 and share it to DM with u2
    p = client.post(
        "/api/posts",
        json={"title": "Batch 1 Post", "content": "Check this out", "category": "Project"},
        headers=h1,
    )
    assert p.status_code == 201
    post_id = p.json()["id"]

    conv = client.post(
        "/api/conversations",
        json={"member_ids": [u2["user"]["id"]], "is_group": False},
        headers=h1,
    )
    assert conv.status_code == 201
    conv_id = conv.json()["id"]

    shared_msg = client.post(
        f"/api/conversations/{conv_id}/messages",
        json={"content": "Look at this", "message_type": "text", "shared_post_id": post_id},
        headers=h1,
    )
    assert shared_msg.status_code == 201
    assert shared_msg.json()["shared_post"]["id"] == post_id
    m1_id = shared_msg.json()["id"]

    # Reply to message + reaction + read receipt + unsend
    reply_msg = client.post(
        f"/api/conversations/{conv_id}/messages",
        json={"content": "Nice!", "message_type": "text", "reply_to_id": m1_id},
        headers=h2,
    )
    assert reply_msg.status_code == 201
    assert reply_msg.json()["reply_to"]["id"] == m1_id
    m2_id = reply_msg.json()["id"]

    react = client.post(
        f"/api/conversations/{conv_id}/messages/{m1_id}/reactions",
        json={"emoji": "👍"},
        headers=h2,
    )
    assert react.status_code == 200
    assert react.json()[0]["emoji"] == "👍"
    assert react.json()[0]["count"] == 1

    read_res = client.post(
        f"/api/conversations/{conv_id}/read",
        json={"last_read_message_id": m1_id},
        headers=h2,
    )
    assert read_res.status_code == 200

    msgs_u1 = client.get(f"/api/conversations/{conv_id}/messages", headers=h1).json()
    m1_loaded = next(m for m in msgs_u1 if m["id"] == m1_id)
    assert m1_loaded["read_by_other"] is True

    # Unsend m2 by u2
    del_res = client.delete(
        f"/api/conversations/{conv_id}/messages/{m2_id}",
        headers=h2,
    )
    assert del_res.status_code == 200
    msgs_after_del = client.get(f"/api/conversations/{conv_id}/messages", headers=h1).json()
    m2_loaded = next(m for m in msgs_after_del if m["id"] == m2_id)
    assert m2_loaded["is_deleted"] is True

    # Online endpoint works
    assert client.get("/api/conversations/online", headers=h1).status_code == 200

    # Self-DM ("Message Yourself") works and reuses existing self conversation
    self_conv1 = client.post(
        "/api/conversations",
        json={"member_ids": [u1["user"]["id"]], "is_group": False},
        headers=h1,
    )
    assert self_conv1.status_code == 201
    self_conv_id = self_conv1.json()["id"]
    self_conv2 = client.post(
        "/api/conversations",
        json={"member_ids": [u1["user"]["id"]], "is_group": False},
        headers=h1,
    )
    assert self_conv2.status_code == 201
    assert self_conv2.json()["id"] == self_conv_id
    self_msg = client.post(
        f"/api/conversations/{self_conv_id}/messages",
        json={"content": "Note to self", "message_type": "text"},
        headers=h1,
    )
    assert self_msg.status_code == 201
    assert self_msg.json()["content"] == "Note to self"

    # Story view + viewers + story reply to DM
    story_media = client.post(
        "/api/media/upload",
        data={"scope": "story"},
        files={"file": ("story.png", png_1x1, "image/png")},
        headers=h1,
    )
    assert story_media.status_code == 201
    story = client.post(
        "/api/stories",
        json={"media_id": story_media.json()["id"], "caption": "Campus view"},
        headers=h1,
    )
    assert story.status_code == 201
    story_id = story.json()["id"]

    assert client.post(f"/api/stories/{story_id}/view", headers=h2).status_code == 200
    viewers = client.get(f"/api/stories/{story_id}/viewers", headers=h1).json()
    assert len(viewers) == 1
    assert viewers[0]["id"] == u2["user"]["id"]

    s_reply = client.post(
        f"/api/stories/{story_id}/reply",
        json={"content": "Awesome view!"},
        headers=h2,
    )
    assert s_reply.status_code == 200
    assert "Awesome view!" in s_reply.json()["content"]


def test_batch2_communities_polls_edit_pin_mentions(client):
    suffix = uuid.uuid4().hex[:8]
    u1 = _register_and_verify(client, f"b2a_{suffix}")
    u2 = _register_and_verify(client, f"b2b_{suffix}")
    h1 = {"Authorization": f"Bearer {u1['token']}"}
    h2 = {"Authorization": f"Bearer {u2['token']}"}

    # 1. Communities list + create + join
    comms = client.get("/api/communities", headers=h1)
    assert comms.status_code == 200

    new_comm = client.post(
        "/api/communities",
        json={"name": f"Cloud Club {suffix}", "description": "Cloud & DevOps", "category": "Club"},
        headers=h1,
    )
    assert new_comm.status_code == 201
    comm_id = new_comm.json()["id"]
    assert new_comm.json()["joined_by_me"] is True

    join_res = client.post(f"/api/communities/{comm_id}/join", headers=h2)
    assert join_res.status_code == 200
    assert join_res.json()["joined"] is True
    assert join_res.json()["members_count"] == 2

    # 2. Post with Poll + Community + @mention + #hashtag
    post_res = client.post(
        "/api/posts",
        json={
            "title": f"Study Session {suffix}",
            "content": f"Hey @{u2['user']['username']} vote on time #StudySession{suffix}",
            "category": "Project",
            "tags": f"StudySession{suffix}",
            "community_id": comm_id,
            "poll_options": ["5 PM", "7 PM"],
        },
        headers=h1,
    )
    assert post_res.status_code == 201
    post_data = post_res.json()
    post_id = post_data["id"]
    assert post_data["community_id"] == comm_id
    assert len(post_data["poll_options"]) == 2

    # Mention notification delivered to u2
    u2_notifs = client.get("/api/notifications", headers=h2).json()
    assert any(n["type"] == "mention" and n["reference_id"] == post_id for n in u2_notifs)

    # Hashtag & community filtering
    by_tag = client.get(f"/api/posts?tab=all&q=%23StudySession{suffix}", headers=h2).json()
    assert any(p["id"] == post_id for p in by_tag)
    by_comm = client.get(f"/api/posts?tab=all&community_id={comm_id}", headers=h2).json()
    assert any(p["id"] == post_id for p in by_comm)

    # Poll voting
    opt_id = post_data["poll_options"][0]["id"]
    vote_res = client.post(
        f"/api/posts/{post_id}/vote",
        json={"option_id": opt_id},
        headers=h2,
    )
    assert vote_res.status_code == 200
    assert vote_res.json()["my_vote_option_id"] == opt_id
    assert vote_res.json()["poll_options"][0]["votes_count"] == 1

    # 3. Edit post & Pin to profile
    edit_res = client.put(
        f"/api/posts/{post_id}",
        json={"title": f"Updated Session {suffix}"},
        headers=h1,
    )
    assert edit_res.status_code == 200
    assert edit_res.json()["title"] == f"Updated Session {suffix}"

    pin_res = client.post(f"/api/posts/{post_id}/pin", headers=h1)
    assert pin_res.status_code == 200
    assert pin_res.json()["is_pinned"] is True

    user_posts = client.get(
        f"/api/posts?tab=user&username={u1['user']['username']}", headers=h2
    ).json()
    assert user_posts[0]["id"] == post_id
    assert user_posts[0]["is_pinned"] is True


def test_phase1_two_account_media_and_voice(client):
    import base64

    suffix = uuid.uuid4().hex[:8]
    student_a = _register_and_verify(client, f"p1a_{suffix}")
    student_b = _register_and_verify(client, f"p1b_{suffix}")
    student_c = _register_and_verify(client, f"p1c_{suffix}")
    ha = {"Authorization": f"Bearer {student_a['token']}"}
    hb = {"Authorization": f"Bearer {student_b['token']}"}
    hc = {"Authorization": f"Bearer {student_c['token']}"}

    conv = client.post(
        "/api/conversations",
        json={"member_ids": [student_b["user"]["id"]], "is_group": False},
        headers=ha,
    )
    assert conv.status_code == 201
    conv_id = conv.json()["id"]

    # 1. Student A sends an image to Student B
    png_1x1 = base64.b64decode(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII="
    )
    img_up = client.post(
        "/api/media/upload",
        data={"scope": "chat", "conversation_id": str(conv_id)},
        files={"file": ("photo.png", png_1x1, "image/png")},
        headers=ha,
    )
    assert img_up.status_code == 201
    img_asset = img_up.json()

    img_msg = client.post(
        f"/api/conversations/{conv_id}/messages",
        json={"content": "", "message_type": "image", "media_ids": [img_asset["id"]]},
        headers=ha,
    )
    assert img_msg.status_code == 201

    # Student B can view and download image; Student C (non-member) is forbidden (403)
    b_img = client.get(f"{img_asset['url']}?token={student_b['token']}")
    assert b_img.status_code == 200
    assert b_img.headers["content-type"].startswith("image/png")
    b_dl = client.get(f"{img_asset['download_url']}&token={student_b['token']}")
    assert b_dl.status_code == 200
    assert "attachment" in b_dl.headers.get("content-disposition", "")
    c_img = client.get(f"{img_asset['url']}?token={student_c['token']}")
    assert c_img.status_code == 403

    # 2. Student A sends a video to Student B and Student B can seek via HTTP Range
    mp4_bytes = b"\x00\x00\x00\x18ftypmp42\x00\x00\x00\x00mp42isom" + b"\x00" * 64
    vid_up = client.post(
        "/api/media/upload",
        data={"scope": "chat", "conversation_id": str(conv_id)},
        files={"file": ("clip.mp4", mp4_bytes, "video/mp4")},
        headers=ha,
    )
    assert vid_up.status_code == 201
    vid_asset = vid_up.json()

    vid_msg = client.post(
        f"/api/conversations/{conv_id}/messages",
        json={"content": "", "message_type": "video", "media_ids": [vid_asset["id"]]},
        headers=ha,
    )
    assert vid_msg.status_code == 201

    b_vid_full = client.get(f"{vid_asset['url']}?token={student_b['token']}")
    assert b_vid_full.status_code == 200
    assert b_vid_full.headers["content-type"].startswith("video/mp4")

    b_vid_range = client.get(
        f"{vid_asset['url']}?token={student_b['token']}",
        headers={"Range": "bytes=0-15"},
    )
    assert b_vid_range.status_code in (200, 206)
    if b_vid_range.status_code == 206:
        assert "bytes 0-15/" in b_vid_range.headers.get("content-range", "")

    # 3. Student A sends a 10-second and 120-second voice message; Student B receives exact durations
    for dur in (10, 120):
        v_msg = client.post(
            f"/api/conversations/{conv_id}/messages",
            json={
                "content": "Voice message",
                "message_type": "voice",
                "voice_duration_sec": dur,
                "audio_data": "data:audio/webm;base64,GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQRChYECGFOAZwH/////////",
            },
            headers=ha,
        )
        assert v_msg.status_code == 201
        assert v_msg.json()["voice_duration_sec"] == dur

    b_msgs = client.get(f"/api/conversations/{conv_id}/messages", headers=hb).json()
    durations = [m["voice_duration_sec"] for m in b_msgs if m["message_type"] == "voice"]
    assert 10 in durations
    assert 120 in durations


def test_phase2_simultaneous_reactions_and_ws_broadcast(client):
    from concurrent.futures import ThreadPoolExecutor

    suffix = uuid.uuid4().hex[:8]
    student_a = _register_and_verify(client, f"p2a_{suffix}")
    student_b = _register_and_verify(client, f"p2b_{suffix}")
    student_c = _register_and_verify(client, f"p2c_{suffix}")
    ha = {"Authorization": f"Bearer {student_a['token']}"}
    hb = {"Authorization": f"Bearer {student_b['token']}"}
    hc = {"Authorization": f"Bearer {student_c['token']}"}

    conv = client.post(
        "/api/conversations",
        json={"member_ids": [student_b["user"]["id"]], "is_group": False},
        headers=ha,
    )
    assert conv.status_code == 201
    conv_id = conv.json()["id"]

    msg_res = client.post(
        f"/api/conversations/{conv_id}/messages",
        json={"content": "React to this!", "message_type": "text"},
        headers=ha,
    )
    assert msg_res.status_code == 201
    msg_id = msg_res.json()["id"]

    # Non-member cannot react
    c_react = client.post(
        f"/api/conversations/{conv_id}/messages/{msg_id}/reactions",
        json={"emoji": "👍"},
        headers=hc,
    )
    assert c_react.status_code == 403

    # Connect Student B over WebSocket to verify authorized broadcast delivery
    with client.websocket_connect(f"/ws/chat?token={student_b['token']}") as ws_b:
        # Student A reacts with thumbs up
        res_a1 = client.post(
            f"/api/conversations/{conv_id}/messages/{msg_id}/reactions",
            json={"emoji": "👍"},
            headers=ha,
        )
        assert res_a1.status_code == 200
        assert res_a1.json() == [{"emoji": "👍", "count": 1, "reacted_by_me": True}]

        evt = ws_b.receive_json()
        assert evt["event"] == "message_reaction"
        assert evt["conversation_id"] == conv_id
        assert evt["message_id"] == msg_id
        assert evt["actor_id"] == student_a["user"]["id"]
        assert evt["emoji"] == "👍"
        assert evt["reacted"] is True
        assert evt["reactions"] == [{"emoji": "👍", "count": 1, "reacted_by_me": False}]

        # Student B also reacts with thumbs up -> count becomes 2
        res_b1 = client.post(
            f"/api/conversations/{conv_id}/messages/{msg_id}/reactions",
            json={"emoji": "👍"},
            headers=hb,
        )
        assert res_b1.status_code == 200
        assert res_b1.json() == [{"emoji": "👍", "count": 2, "reacted_by_me": True}]

        evt2 = ws_b.receive_json()
        assert evt2["event"] == "message_reaction"
        assert evt2["actor_id"] == student_b["user"]["id"]
        assert evt2["reacted"] is True
        assert evt2["reactions"] == [{"emoji": "👍", "count": 2, "reacted_by_me": False}]

    # Simultaneous reactions from Student A and Student B
    def _react(headers_arg, emoji_arg):
        return client.post(
            f"/api/conversations/{conv_id}/messages/{msg_id}/reactions",
            json={"emoji": emoji_arg},
            headers=headers_arg,
        )

    with ThreadPoolExecutor(max_workers=2) as pool:
        f_a = pool.submit(_react, ha, "❤️")
        f_b = pool.submit(_react, hb, "😂")
        assert f_a.result().status_code == 200
        assert f_b.result().status_code == 200

    # Verify final state for both accounts
    msgs_a = client.get(f"/api/conversations/{conv_id}/messages", headers=ha).json()
    msgs_b = client.get(f"/api/conversations/{conv_id}/messages", headers=hb).json()
    rx_a = {r["emoji"]: r for r in msgs_a[-1]["reactions"]}
    rx_b = {r["emoji"]: r for r in msgs_b[-1]["reactions"]}
    assert rx_a["👍"]["count"] == 2 and rx_a["👍"]["reacted_by_me"] is True
    assert rx_a["❤️"]["count"] == 1 and rx_a["❤️"]["reacted_by_me"] is True
    assert rx_a["😂"]["count"] == 1 and rx_a["😂"]["reacted_by_me"] is False
    assert rx_b["😂"]["count"] == 1 and rx_b["😂"]["reacted_by_me"] is True
    assert rx_b["❤️"]["count"] == 1 and rx_b["❤️"]["reacted_by_me"] is False




