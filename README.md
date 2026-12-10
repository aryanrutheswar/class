# ClassConnect

ClassConnect is a full-stack student social networking platform built with **React + Vite**, **Tailwind CSS**, **Python FastAPI**, **MySQL**, **JWT authentication**, and **WebSockets**.

Every student account includes personalized appearance settings saved in MySQL (`user_preferences`), with a minimal black-and-white default aesthetic, **Emerald Green (`#10B981`)** accent colour, and **Dark** mode selected by default.

---

## Features

- **Authentication & Verification**: Registration, 6-digit account verification, secure `bcrypt` password hashing, and JWT-authenticated sessions.
- **First-Time Student Onboarding (`/onboarding`)**:
  - 10 curated accent presets (`#10B981` Emerald default, White, Ocean Blue, Purple, Rose, Copper, Gold, Cyan, Orange, Pink) + custom HEX colour picker.
  - Appearance selector (`Dark` default, `Light`, `System` with live `prefers-color-scheme` listener).
  - Live interactive preview (navbar, student profile card, achievement post, like button, primary CTA).
  - `anime.js` entrance, stagger, indicator, and step transitions (respecting `prefers-reduced-motion`).
- **Global Theme System**: CSS custom properties (`--accent-color`, `--background`, `--surface`, `--text-primary`, `--text-secondary`) applied across every page, persisted in MySQL per authenticated student, with lightweight `localStorage` caching (`cc_theme_cache`) to prevent FOUC.
- **Appearance Settings (`Profile → Settings → Appearance`)**: Change accent/appearance, preview live, save to MySQL, or restore defaults (`#10B981`, `Dark`).
- **Social Platform**: Achievement posts, likes, comments, bookmarks, student discovery, follow/unfollow, notifications, and real-time private/group WebSocket chat with voice message recording & playback.

---

## Project Structure

```text
class web/
├── backend/
│   ├── alembic/
│   │   ├── env.py
│   │   └── versions/0001_initial_schema.py
│   ├── app/
│   │   ├── config.py
│   │   ├── database.py
│   │   ├── main.py
│   │   ├── models.py
│   │   ├── schemas.py
│   │   ├── security.py
│   │   ├── websocket_manager.py
│   │   └── routers/
│   │       ├── auth.py
│   │       ├── chat.py
│   │       ├── notifications.py
│   │       ├── posts.py
│   │       ├── preferences.py
│   │       └── users.py
│   ├── tests/test_classconnect.py
│   ├── alembic.ini
│   ├── init_db.py
│   ├── requirements.txt
│   └── .env.example
├── frontend/
│   ├── index.html
│   ├── package.json
│   ├── vite.config.js
│   └── src/
│       ├── components/
│       ├── context/
│       ├── pages/
│       └── utils/
└── README.md
```

---

## Prerequisites

- **Python** 3.11+ (tested with Python 3.14)
- **Node.js** 20+ and **npm**
- **MySQL** 8.0+ running on `127.0.0.1:3306`

---

## Setup & Running Locally

### 1. Configure Backend Environment

```powershell
cd "D:\projects\class web\backend"
Copy-Item .env.example .env
```

Edit `backend/.env` with your MySQL credentials (`DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`) and a strong `SECRET_KEY`.

### 2. Install Backend Dependencies & Run Database Migrations

```powershell
cd "D:\projects\class web\backend"
python -m venv .venv
.\.venv\Scripts\pip install -r requirements.txt
.\.venv\Scripts\python init_db.py
```

`init_db.py` creates the `classconnect` MySQL database (if missing) and executes `alembic upgrade head` to create all tables including `user_preferences`.

### 3. Start the FastAPI Backend

```powershell
cd "D:\projects\class web\backend"
.\.venv\Scripts\python -m uvicorn app.main:app --reload --port 8000
```

### 4. Install & Start the Frontend

```powershell
cd "D:\projects\class web\frontend"
npm install
npm run dev
```

Open `http://localhost:5173` in your browser. Vite proxies `/api` and `/ws` requests to `http://127.0.0.1:8000`.

---

## Backend API Endpoints

- `POST /api/auth/register` — Register student & initialize default `user_preferences`
- `POST /api/auth/verify` — Verify account with 6-digit code
- `POST /api/auth/resend-verification` — Regenerate verification code
- `POST /api/auth/login` — Authenticate & return JWT + saved preferences
- `GET /api/auth/me` — Fetch authenticated student & preferences
- `POST /api/auth/logout` — Confirm logout
- `GET /api/preferences` — Read authenticated student's theme preferences
- `PUT /api/preferences` — Update accent colour / theme mode (validated HEX & enum; `user_id` derived strictly from JWT)
- `POST /api/preferences/onboarding` — Save onboarding choices & set `onboarding_completed = true`
- `POST /api/preferences/reset` — Restore default `#10B981` + `dark`
- `GET/PUT /api/users/*`, `POST /api/users/{id}/follow` — Student discovery, profiles, and following
- `GET/POST/DELETE /api/posts/*`, `like`, `bookmark`, `comments` — Achievement feed interactions
- `GET/POST /api/conversations/*`, `WS /ws/chat` — Private/group real-time messaging & voice notes
- `GET/POST /api/notifications/*` — Activity notifications
- `GET /api/media/config`, `POST /api/media/upload`, `POST /api/media/presign`, `POST /api/media/confirm`, `GET /api/media/{media_id}/file` — Photo & video uploads, presigned S3 uploads, and authenticated delivery

---

## Photo & Video Storage Configuration

- **Local Development (`MEDIA_STORAGE_BACKEND=auto`):** Stores uploaded images (`JPG`, `PNG`, `WEBP`, `GIF`, up to `10 MB`) and videos (`MP4`, `WEBM`, `MOV`, up to `100 MB`) in `backend/media_uploads/` and serves them only via authenticated `/api/media/{id}/file` checks.
- **Production / Vercel (`S3_BUCKET` + `AWS_*`):** Configure an S3-compatible bucket (AWS S3, Cloudflare R2, Tigris, etc.) in Vercel Environment Variables:
  - `S3_BUCKET`
  - `AWS_REGION`
  - `AWS_ACCESS_KEY_ID`
  - `AWS_SECRET_ACCESS_KEY`
  - `AWS_ENDPOINT_URL_S3` (optional, for R2/Tigris/MinIO)
  - Optional limits: `MAX_IMAGE_SIZE_BYTES`, `MAX_VIDEO_SIZE_BYTES`, `MAX_POST_IMAGES`, `UPLOAD_RATE_LIMIT_PER_MINUTE`
  - Remember to enable CORS (`PUT`, `GET`, `HEAD`) on your S3 bucket for direct browser uploads (`POST /api/media/presign` → `PUT` → `POST /api/media/confirm`).

---

## Running Tests

```powershell
cd "D:\projects\class web\backend"
.\.venv\Scripts\python -m pytest -v
```

```powershell
cd "D:\projects\class web\frontend"
npm run build
```
