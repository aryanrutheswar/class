import base64
import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Optional, Tuple
from urllib.parse import urlencode

import httpx
import jwt
from fastapi import HTTPException, status

from app.config import Settings

MICROSOFT_PERSONAL_TENANT_ID = "9188040d-6c67-4c5b-b112-36a304b66dad"
MS_STATE_COOKIE_NAME = "cc_ms_auth_state"

_jwk_clients: Dict[str, jwt.PyJWKClient] = {}


def _get_jwk_client(tenant_id: str) -> jwt.PyJWKClient:
    if tenant_id not in _jwk_clients:
        jwks_url = f"https://login.microsoftonline.com/{tenant_id}/discovery/v2.0/keys"
        _jwk_clients[tenant_id] = jwt.PyJWKClient(jwks_url, cache_keys=True)
    return _jwk_clients[tenant_id]


def _pkce_challenge(verifier: str) -> str:
    digest = hashlib.sha256(verifier.encode("ascii")).digest()
    return base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")


def ensure_microsoft_configured(settings: Settings) -> None:
    if not settings.microsoft_auth_configured:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Microsoft Entra ID authentication is not configured yet. "
                "Set MICROSOFT_TENANT_ID, MICROSOFT_CLIENT_ID, MICROSOFT_CLIENT_SECRET, "
                "and MICROSOFT_REDIRECT_URI on the backend."
            ),
        )
    if settings.microsoft_tenant_id.strip().lower() in (
        "common",
        "consumers",
        "organizations",
        MICROSOFT_PERSONAL_TENANT_ID,
    ):
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Invalid single-tenant MICROSOFT_TENANT_ID configuration.",
        )


def build_microsoft_authorize_url(settings: Settings) -> Tuple[str, str]:
    ensure_microsoft_configured(settings)
    tenant_id = settings.microsoft_tenant_id.strip()
    state = secrets.token_urlsafe(32)
    nonce = secrets.token_urlsafe(32)
    code_verifier = secrets.token_urlsafe(48)

    now = datetime.now(timezone.utc)
    state_token = jwt.encode(
        {
            "state": state,
            "nonce": nonce,
            "code_verifier": code_verifier,
            "iat": int(now.timestamp()),
            "exp": int((now + timedelta(minutes=10)).timestamp()),
        },
        settings.secret_key,
        algorithm=settings.jwt_algorithm,
    )

    params = urlencode(
        {
            "client_id": settings.microsoft_client_id.strip(),
            "response_type": "code",
            "redirect_uri": settings.microsoft_redirect_uri.strip(),
            "response_mode": "query",
            "scope": "openid profile email",
            "state": state,
            "nonce": nonce,
            "code_challenge": _pkce_challenge(code_verifier),
            "code_challenge_method": "S256",
            "prompt": "select_account",
        }
    )
    authorize_url = f"https://login.microsoftonline.com/{tenant_id}/oauth2/v2.0/authorize?{params}"
    return authorize_url, state_token


def verify_state_cookie(state_param: str, state_cookie: Optional[str], settings: Settings) -> Dict[str, Any]:
    if not state_cookie or not state_param:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Missing Microsoft OAuth state parameter or session cookie.",
        )
    try:
        payload = jwt.decode(
            state_cookie,
            settings.secret_key,
            algorithms=[settings.jwt_algorithm],
            options={"require": ["exp", "state", "nonce", "code_verifier"]},
        )
    except jwt.PyJWTError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Expired or invalid Microsoft OAuth state.",
        )

    if not hmac.compare_digest(str(payload["state"]), str(state_param)):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Microsoft OAuth state mismatch.",
        )
    return payload


def exchange_code_for_tokens(
    code: str, code_verifier: str, settings: Settings
) -> Dict[str, Any]:
    ensure_microsoft_configured(settings)
    tenant_id = settings.microsoft_tenant_id.strip()
    token_url = f"https://login.microsoftonline.com/{tenant_id}/oauth2/v2.0/token"
    try:
        with httpx.Client(timeout=15.0) as client:
            resp = client.post(
                token_url,
                data={
                    "client_id": settings.microsoft_client_id.strip(),
                    "client_secret": settings.microsoft_client_secret.strip(),
                    "grant_type": "authorization_code",
                    "code": code,
                    "redirect_uri": settings.microsoft_redirect_uri.strip(),
                    "code_verifier": code_verifier,
                    "scope": "openid profile email",
                },
            )
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Unable to reach Microsoft Entra ID token endpoint.",
        ) from exc

    if resp.status_code != 200:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Microsoft authorization code exchange failed.",
        )
    data = resp.json()
    if "id_token" not in data:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Microsoft token response did not include an id_token.",
        )
    return data


def verify_id_token_claims(
    id_token: str,
    expected_nonce: str,
    settings: Settings,
    signing_key: Any = None,
) -> Dict[str, str]:
    ensure_microsoft_configured(settings)
    tenant_id = settings.microsoft_tenant_id.strip()
    expected_issuer = f"https://login.microsoftonline.com/{tenant_id}/v2.0"

    try:
        if signing_key is None:
            jwk_client = _get_jwk_client(tenant_id)
            key = jwk_client.get_signing_key_from_jwt(id_token).key
        else:
            key = signing_key

        claims = jwt.decode(
            id_token,
            key,
            algorithms=["RS256"],
            audience=settings.microsoft_client_id.strip(),
            issuer=expected_issuer,
            options={"require": ["exp", "iss", "aud", "sub"]},
        )
    except jwt.PyJWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid Microsoft ID token signature or claims.",
        ) from exc

    token_nonce = str(claims.get("nonce") or "")
    if not token_nonce or not hmac.compare_digest(token_nonce, str(expected_nonce)):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Microsoft ID token nonce mismatch.",
        )

    tid = str(claims.get("tid") or "").strip()
    if not tid or tid.lower() == MICROSOFT_PERSONAL_TENANT_ID or tid.lower() != tenant_id.lower():
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only authorized Apollo University Microsoft accounts are permitted.",
        )

    oid = str(claims.get("oid") or "").strip()
    if not oid:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Microsoft ID token is missing required object identifier (oid).",
        )

    email = str(
        claims.get("email") or claims.get("preferred_username") or claims.get("upn") or ""
    ).strip().lower()
    if not email or "@" not in email:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Microsoft account did not provide an organizational email address.",
        )

    full_name = str(claims.get("name") or email.split("@")[0]).strip()[:100]
    return {
        "oid": oid,
        "tid": tid,
        "email": email,
        "full_name": full_name,
    }
