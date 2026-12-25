from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.config import get_settings
from app.database import Base, engine
import app.models  # noqa: F401
from app.schema_sync import ensure_batch_features_schema
from app.routers import (
    auth,
    chat,
    communities,
    media,
    notifications,
    posts,
    preferences,
    stories,
    super_admin,
    users,
)

settings = get_settings()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    if settings.auto_create_schema:
        Base.metadata.create_all(bind=engine)
    ensure_batch_features_schema(engine)
    yield


app = FastAPI(
    title=settings.app_name,
    version="1.0.0",
    description="ClassConnect Student Community Platform API",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers.setdefault(
        "Content-Security-Policy",
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
        "font-src 'self' https://fonts.gstatic.com data:; "
        "img-src 'self' data: blob: https://*.supabase.co https://*.supabase.in; "
        "media-src 'self' blob: https://*.supabase.co https://*.supabase.in; "
        "connect-src 'self' https://*.supabase.co https://login.microsoftonline.com ws: wss:; "
        "frame-ancestors 'self'; base-uri 'self'; object-src 'none'",
    )
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault(
        "Permissions-Policy", "camera=(self), microphone=(self), geolocation=()"
    )
    return response

app.include_router(auth.router)
app.include_router(preferences.router)
app.include_router(users.router)
app.include_router(posts.router)
app.include_router(communities.router)
app.include_router(stories.router)
app.include_router(chat.router)
app.include_router(media.router)
app.include_router(notifications.router)
app.include_router(super_admin.router)


@app.get("/api/health")
def health_check():
    return {"status": "ok", "app": settings.app_name}


_STATIC_CANDIDATES = [
    Path(__file__).resolve().parent.parent / "static",
    Path(__file__).resolve().parent.parent.parent / "frontend" / "dist",
]
FRONTEND_DIST = next(
    (p for p in _STATIC_CANDIDATES if (p / "index.html").is_file()),
    _STATIC_CANDIDATES[1],
)
if (FRONTEND_DIST / "index.html").is_file():
    assets_dir = FRONTEND_DIST / "assets"
    if assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    def serve_spa(full_path: str):
        if full_path == "api" or full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="Not Found")
        candidate = (FRONTEND_DIST / full_path).resolve()
        if (
            full_path
            and candidate.is_file()
            and str(candidate).startswith(str(FRONTEND_DIST.resolve()))
        ):
            return FileResponse(candidate)
        return FileResponse(FRONTEND_DIST / "index.html")
