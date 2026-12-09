from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import User
from app.schemas import (
    DEFAULT_ACCENT_COLOR,
    DEFAULT_THEME_MODE,
    PreferencesResponse,
    PreferencesUpdate,
)
from app.security import ensure_user_preferences, get_current_user, get_verified_user

router = APIRouter(prefix="/api/preferences", tags=["preferences"])


@router.get("", response_model=PreferencesResponse)
def get_my_preferences(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    prefs = ensure_user_preferences(db, current_user.id)
    return prefs


@router.put("", response_model=PreferencesResponse)
def update_my_preferences(
    payload: PreferencesUpdate,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    prefs = ensure_user_preferences(db, current_user.id)

    if payload.accent_color is not None:
        prefs.accent_color = payload.accent_color
    if payload.theme_mode is not None:
        prefs.theme_mode = payload.theme_mode
    if payload.onboarding_completed is not None:
        prefs.onboarding_completed = payload.onboarding_completed

    db.commit()
    db.refresh(prefs)
    return prefs


@router.post("/onboarding", response_model=PreferencesResponse)
def complete_onboarding(
    payload: PreferencesUpdate,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    prefs = ensure_user_preferences(db, current_user.id)
    prefs.accent_color = payload.accent_color or prefs.accent_color or DEFAULT_ACCENT_COLOR
    prefs.theme_mode = payload.theme_mode or prefs.theme_mode or DEFAULT_THEME_MODE
    prefs.onboarding_completed = True

    db.commit()
    db.refresh(prefs)
    return prefs


@router.post("/reset", response_model=PreferencesResponse)
def reset_my_preferences(
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    prefs = ensure_user_preferences(db, current_user.id)
    prefs.accent_color = DEFAULT_ACCENT_COLOR
    prefs.theme_mode = DEFAULT_THEME_MODE
    db.commit()
    db.refresh(prefs)
    return prefs
