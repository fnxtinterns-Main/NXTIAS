"""Unified JWT / OAuth 2.0 Authentication, Session Key Binding, Bcrypt Hashing, and RBAC Utilities."""

from datetime import datetime, timedelta, timezone
from functools import wraps
import os
import secrets
import sys
from typing import Iterable, Optional

import bcrypt
import jwt
from django.conf import settings
from django.http import JsonResponse

JWT_ALGORITHM = "HS256"
ACCESS_TOKEN_MINUTES = int(os.environ.get("JWT_ACCESS_MINUTES", "30"))
REFRESH_TOKEN_DAYS = int(os.environ.get("JWT_REFRESH_DAYS", "7"))

DECK_BY_ROLE = {
    "student": "/student/dashboard",
    "teacher": "/teacher/dashboard",
    "admin": "/manage/dashboard",
}

ALLOWED_DECK_PREFIXES = {
    "student": ("/student/", "/courses/"),
    "teacher": ("/teacher/",),
    "admin": ("/manage/",),
}

_DEV_FALLBACK_JWT_SECRET = secrets.token_urlsafe(32)


def get_jwt_secret() -> str:
    """Fetch JWT signing secret from environment; enforce in production."""
    secret = os.environ.get("JWT_SECRET_KEY", "").strip() or getattr(settings, "JWT_SECRET_KEY", "").strip()
    if secret:
        return secret
    if getattr(settings, "DEBUG", False) or "pytest" in sys.modules:
        return _DEV_FALLBACK_JWT_SECRET
    raise RuntimeError("JWT_SECRET_KEY environment variable is required in production.")


def get_deck_url_for_role(role: str) -> str:
    """Return the exclusive home deck URL for a validated role."""
    return DECK_BY_ROLE.get(role, "/login")


def resolve_post_login_redirect(role: str, next_url: str = "") -> str:
    """Resolve post-login redirect strictly within the user's authorized role deck."""
    default_url = get_deck_url_for_role(role)
    candidate = (next_url or "").strip()
    if not candidate or not candidate.startswith("/") or candidate.startswith("//"):
        return default_url
    allowed_prefixes = ALLOWED_DECK_PREFIXES.get(role, ())
    if any(candidate.startswith(prefix) for prefix in allowed_prefixes):
        return candidate
    return default_url


def hash_password_bcrypt(plain_password: str) -> str:
    """Hash a plaintext password using bcrypt."""
    salt = bcrypt.gensalt(rounds=12)
    return bcrypt.hashpw(plain_password.encode("utf-8"), salt).decode("utf-8")


def verify_password_bcrypt(plain_password: str, hashed_password: str) -> bool:
    """Verify plaintext password against a bcrypt hash."""
    try:
        return bcrypt.checkpw(plain_password.encode("utf-8"), hashed_password.encode("utf-8"))
    except Exception:
        return False


def _build_token_payload(
    user_id: int,
    username: str,
    role: str,
    token_type: str,
    expires_delta: timedelta,
    session_key: Optional[str] = None,
) -> dict:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user_id),
        "username": username,
        "role": role,
        "type": token_type,
        "jti": secrets.token_urlsafe(16),
        "iat": now,
        "exp": now + expires_delta,
    }
    if session_key:
        payload["session_key"] = session_key
    return payload


def create_access_token(
    user_id: int,
    username: str,
    role: str,
    session_key: Optional[str] = None,
) -> str:
    payload = _build_token_payload(
        user_id=user_id,
        username=username,
        role=role,
        token_type="access",
        expires_delta=timedelta(minutes=ACCESS_TOKEN_MINUTES),
        session_key=session_key,
    )
    return jwt.encode(payload, get_jwt_secret(), algorithm=JWT_ALGORITHM)


def create_refresh_token(
    user_id: int,
    username: str,
    role: str,
    session_key: Optional[str] = None,
) -> str:
    payload = _build_token_payload(
        user_id=user_id,
        username=username,
        role=role,
        token_type="refresh",
        expires_delta=timedelta(days=REFRESH_TOKEN_DAYS),
        session_key=session_key,
    )
    return jwt.encode(payload, get_jwt_secret(), algorithm=JWT_ALGORITHM)


def decode_jwt_token(token: str, expected_type: str = "access") -> tuple[Optional[dict], Optional[str]]:
    """Decode and validate JWT signature, expiration, and token type."""
    if not token:
        return None, "Missing authentication token."
    try:
        payload = jwt.decode(token, get_jwt_secret(), algorithms=[JWT_ALGORITHM])
    except jwt.ExpiredSignatureError:
        return None, "Token has expired."
    except jwt.InvalidTokenError:
        return None, "Invalid authentication token."

    if payload.get("type") != expected_type:
        return None, f"Invalid token type; expected '{expected_type}'."
    return payload, None


def is_session_active(session_key: str, user_id: Optional[int] = None) -> bool:
    """Verify that a Django Session Key exists, is unexpired, and belongs to user_id (if given)."""
    if not session_key:
        return False
    from django.contrib.sessions.models import Session
    from django.utils import timezone as dj_timezone

    session = Session.objects.filter(session_key=session_key, expire_date__gt=dj_timezone.now()).first()
    if not session:
        return False
    if user_id is not None:
        try:
            decoded = session.get_decoded()
        except Exception:
            return False
        if str(decoded.get("_auth_user_id", "")) != str(user_id):
            return False
    return True


def issue_auth_session_and_tokens(request, user, auth_method: str = "password") -> dict:
    """Bind a Django session key and OAuth 2.0 access/refresh tokens to the user's database role."""
    from django.contrib.auth import login
    from academy.shared.common import get_user_role

    role = get_user_role(user)
    login(request, user, backend="django.contrib.auth.backends.ModelBackend")
    request.session["auth_role"] = role
    request.session["auth_method"] = auth_method
    request.session.save()
    session_key = request.session.session_key

    access_token = create_access_token(user.id, user.username, role, session_key=session_key)
    refresh_token = create_refresh_token(user.id, user.username, role, session_key=session_key)

    return {
        "user": {
            "id": user.id,
            "username": user.username,
            "email": user.email,
            "role": role,
        },
        "role": role,
        "session_key": session_key,
        "access_token": access_token,
        "refresh_token": refresh_token,
        "token_type": "Bearer",
        "expires_in": ACCESS_TOKEN_MINUTES * 60,
        "scope": role,
        "deck_url": get_deck_url_for_role(role),
        "auth_method": auth_method,
    }


def extract_token_from_request(request) -> str:
    """Extract Bearer token from Authorization header or HttpOnly cookie."""
    auth_header = request.headers.get("Authorization", "")
    if auth_header.startswith("Bearer "):
        return auth_header.split(" ", 1)[1].strip()
    return request.COOKIES.get("nxtias_access_token", "").strip()


def set_auth_cookies(
    response,
    access_token: str,
    refresh_token: str,
    session_key: Optional[str] = None,
) -> None:
    """Attach HttpOnly OAuth/JWT and session-key cookies to an HTTP response."""
    secure_flag = not getattr(settings, "DEBUG", True)
    response.set_cookie(
        "nxtias_access_token",
        access_token,
        max_age=ACCESS_TOKEN_MINUTES * 60,
        httponly=True,
        secure=secure_flag,
        samesite="Lax",
    )
    response.set_cookie(
        "nxtias_refresh_token",
        refresh_token,
        max_age=REFRESH_TOKEN_DAYS * 86400,
        httponly=True,
        secure=secure_flag,
        samesite="Lax",
    )
    if session_key:
        response.set_cookie(
            "nxtias_session_key",
            session_key,
            max_age=REFRESH_TOKEN_DAYS * 86400,
            httponly=True,
            secure=secure_flag,
            samesite="Lax",
        )


def clear_auth_cookies(response) -> None:
    response.delete_cookie("nxtias_access_token")
    response.delete_cookie("nxtias_refresh_token")
    response.delete_cookie("nxtias_session_key")


def authenticate_jwt_request(
    request,
    allowed_roles: Optional[Iterable[str]] = None,
) -> tuple[Optional[object], Optional[dict], Optional[str], int]:
    """Validate Bearer/cookie OAuth token, bound session key, active user, and RBAC role."""
    token = extract_token_from_request(request)
    payload, err = decode_jwt_token(token, expected_type="access")
    if err:
        return None, None, err, 401

    from django.contrib.auth.models import User
    from academy.shared.common import get_user_role

    try:
        user_id = int(payload.get("sub"))
    except (TypeError, ValueError):
        return None, None, "Invalid authentication subject.", 401

    user = User.objects.select_related("profile").prefetch_related("groups").filter(id=user_id).first()
    if not user or not user.is_active:
        return None, None, "User account is inactive or missing.", 401

    bound_session_key = payload.get("session_key")
    if bound_session_key and not is_session_active(bound_session_key, user.id):
        return None, None, "Session key expired or revoked.", 401

    db_role = get_user_role(user)
    token_role = payload.get("role")
    if token_role and token_role != db_role:
        return None, None, "Token role no longer matches account role.", 401

    jwt_user = {
        **payload,
        "role": db_role,
        "deck_url": get_deck_url_for_role(db_role),
    }
    allowed_set = set(allowed_roles) if allowed_roles else None
    if allowed_set and db_role not in allowed_set:
        return user, jwt_user, "Insufficient permissions for this resource.", 403

    return user, jwt_user, None, 200


def jwt_required(roles: Optional[Iterable[str]] = None):
    """Decorator protecting API endpoints with OAuth/JWT + Session Key validation and optional RBAC."""
    allowed_roles = set(roles) if roles else None

    def decorator(view_func):
        @wraps(view_func)
        def wrapper(request, *args, **kwargs):
            user, jwt_user, err, status_code = authenticate_jwt_request(request, allowed_roles=allowed_roles)
            if err:
                payload = {"error": err}
                if status_code == 403 and jwt_user:
                    deck_url = jwt_user["deck_url"]
                    payload["role"] = jwt_user["role"]
                    payload["redirect_to"] = deck_url
                    resp = JsonResponse(payload, status=403)
                    resp["X-Redirect-To"] = deck_url
                    return resp
                return JsonResponse(payload, status=status_code)
            request.jwt_user = jwt_user
            request.user = user
            request.auth_context = {
                "user_id": user.id,
                "role": jwt_user["role"],
                "session_key": jwt_user.get("session_key"),
            }
            return view_func(request, *args, **kwargs)

        return wrapper

    return decorator
