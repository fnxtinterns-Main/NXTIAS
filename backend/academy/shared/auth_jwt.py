"""JWT Authentication, Bcrypt Password Hashing, and RBAC Utilities."""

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


_DEV_FALLBACK_JWT_SECRET = secrets.token_urlsafe(32)


def get_jwt_secret() -> str:
    """Fetch JWT signing secret from environment; enforce in production."""
    secret = os.environ.get("JWT_SECRET_KEY", "").strip() or getattr(settings, "JWT_SECRET_KEY", "").strip()
    if secret:
        return secret
    if getattr(settings, "DEBUG", False) or "pytest" in sys.modules:
        return _DEV_FALLBACK_JWT_SECRET
    raise RuntimeError("JWT_SECRET_KEY environment variable is required in production.")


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


def create_access_token(user_id: int, username: str, role: str) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user_id),
        "username": username,
        "role": role,
        "type": "access",
        "iat": now,
        "exp": now + timedelta(minutes=ACCESS_TOKEN_MINUTES),
    }
    return jwt.encode(payload, get_jwt_secret(), algorithm=JWT_ALGORITHM)


def create_refresh_token(user_id: int, username: str, role: str) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user_id),
        "username": username,
        "role": role,
        "type": "refresh",
        "iat": now,
        "exp": now + timedelta(days=REFRESH_TOKEN_DAYS),
    }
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


def extract_token_from_request(request) -> str:
    """Extract Bearer token from Authorization header or HttpOnly cookie."""
    auth_header = request.headers.get("Authorization", "")
    if auth_header.startswith("Bearer "):
        return auth_header.split(" ", 1)[1].strip()
    return request.COOKIES.get("nxtias_access_token", "").strip()


def set_auth_cookies(response, access_token: str, refresh_token: str) -> None:
    """Attach HttpOnly JWT cookies to an HTTP response."""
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


def clear_auth_cookies(response) -> None:
    response.delete_cookie("nxtias_access_token")
    response.delete_cookie("nxtias_refresh_token")


def jwt_required(roles: Optional[Iterable[str]] = None):
    """Decorator protecting API endpoints with JWT validation and optional RBAC."""
    allowed_roles = set(roles) if roles else None

    def decorator(view_func):
        @wraps(view_func)
        def wrapper(request, *args, **kwargs):
            token = extract_token_from_request(request)
            payload, err = decode_jwt_token(token, expected_type="access")
            if err:
                return JsonResponse({"error": err}, status=401)
            from django.contrib.auth.models import User
            from academy.shared.common import get_user_role

            user = User.objects.filter(id=payload.get("sub")).first()
            if not user or not user.is_active:
                return JsonResponse({"error": "User account is inactive or missing."}, status=401)
            db_role = get_user_role(user)
            if allowed_roles and db_role not in allowed_roles:
                return JsonResponse({"error": "Insufficient permissions for this resource."}, status=403)
            request.jwt_user = {**payload, "role": db_role}
            return view_func(request, *args, **kwargs)

        return wrapper

    return decorator
