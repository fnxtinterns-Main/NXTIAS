"""Strict role-based permission decorators enforcing Session Key + OAuth 2.0 Token + RBAC uniformly across all decks."""

from functools import wraps
from urllib.parse import urlencode

from django.conf import settings
from django.contrib.auth import logout
from django.http import JsonResponse
from django.shortcuts import redirect, render, resolve_url

from academy.shared.auth_jwt import (
    authenticate_jwt_request,
    clear_auth_cookies,
    create_access_token,
    decode_jwt_token,
    extract_token_from_request,
    get_deck_url_for_role,
    is_session_active,
    set_auth_cookies,
)
from academy.shared.common import get_user_role
from academy.shared.security import log_audit


def _wants_json(request) -> bool:
    accept = request.headers.get("Accept", "")
    return "application/json" in accept or request.path.startswith("/api/")


def _redirect_to_login(request):
    login_url = resolve_url(getattr(settings, "LOGIN_URL", "/login"))
    query = urlencode({"next": request.get_full_path()})
    return redirect(f"{login_url}?{query}")


def role_required(*allowed_roles: str):
    """Enforce Session Key + OAuth 2.0/JWT token + database-backed RBAC across Student, Teacher, and Admin decks.

    - Anonymous / invalid token -> redirect to LOGIN_URL?next=<path> (or HTTP 401 JSON for API clients)
    - Wrong role -> log AuditLog ("PERMISSION_DENIED") and render errors/403.html with HTTP 403
    """
    allowed = set(allowed_roles)

    def decorator(view_func):
        @wraps(view_func)
        def wrapper(request, *args, **kwargs):
            auth_header = request.headers.get("Authorization", "")
            refreshed_access_token = None

            # 1. Explicit OAuth 2.0 Bearer Token authentication (headless / API / token-authenticated requests)
            if auth_header.startswith("Bearer "):
                user, jwt_user, err, status_code = authenticate_jwt_request(request, allowed_roles=None)
                if err:
                    if _wants_json(request):
                        return JsonResponse({"error": err}, status=status_code)
                    return _redirect_to_login(request)
                request.user = user
                request.jwt_user = jwt_user
                role = jwt_user["role"]
                session_key = jwt_user.get("session_key") or ""
            else:
                # 2. Browser Session Key authentication
                if not getattr(request, "user", None) or not request.user.is_authenticated:
                    if _wants_json(request):
                        return JsonResponse({"error": "Authentication required."}, status=401)
                    return _redirect_to_login(request)

                if not request.user.is_active:
                    logout(request)
                    resp = _redirect_to_login(request)
                    clear_auth_cookies(resp)
                    return resp

                role = get_user_role(request.user)
                session_key = request.session.session_key or ""

                # If OAuth/JWT access cookie is present, enforce binding to user, role, and session_key
                cookie_token = request.COOKIES.get("nxtias_access_token", "").strip()
                if cookie_token:
                    payload, err = decode_jwt_token(cookie_token, expected_type="access")
                    if err == "Token has expired.":
                        refresh_tok = request.COOKIES.get("nxtias_refresh_token", "").strip()
                        ref_payload, ref_err = decode_jwt_token(refresh_tok, expected_type="refresh")
                        if (
                            not ref_err
                            and ref_payload.get("sub") == str(request.user.id)
                            and ref_payload.get("role") == role
                            and (
                                not ref_payload.get("session_key")
                                or (
                                    ref_payload.get("session_key") == session_key
                                    and is_session_active(session_key, request.user.id)
                                )
                            )
                        ):
                            refreshed_access_token = create_access_token(
                                request.user.id, request.user.username, role, session_key=session_key
                            )
                            payload = {
                                "sub": str(request.user.id),
                                "username": request.user.username,
                                "role": role,
                                "session_key": session_key,
                            }
                            err = None

                    if err or not payload:
                        log_audit(
                            request,
                            "TOKEN_SESSION_INVALID",
                            target_model="View",
                            target_id=view_func.__name__,
                            metadata={"path": request.path, "error": err or "invalid"},
                        )
                        logout(request)
                        resp = (
                            JsonResponse({"error": err or "Invalid authentication token."}, status=401)
                            if _wants_json(request)
                            else _redirect_to_login(request)
                        )
                        clear_auth_cookies(resp)
                        return resp

                    token_sub = str(payload.get("sub", ""))
                    token_role = payload.get("role")
                    token_sk = payload.get("session_key")
                    if (
                        token_sub != str(request.user.id)
                        or (token_role and token_role != role)
                        or (token_sk and session_key and token_sk != session_key)
                    ):
                        log_audit(
                            request,
                            "TOKEN_SESSION_MISMATCH",
                            target_model="View",
                            target_id=view_func.__name__,
                            metadata={"path": request.path, "user_id": request.user.id},
                        )
                        logout(request)
                        resp = (
                            JsonResponse({"error": "Session key mismatch."}, status=401)
                            if _wants_json(request)
                            else _redirect_to_login(request)
                        )
                        clear_auth_cookies(resp)
                        return resp

                    request.jwt_user = {**payload, "role": role}

            # 3. Strict Role-Based Access Control (exclusive deck isolation)
            if role not in allowed:
                own_deck_url = get_deck_url_for_role(role)
                log_audit(
                    request,
                    "PERMISSION_DENIED",
                    target_model="View",
                    target_id=view_func.__name__,
                    metadata={
                        "path": request.path,
                        "user_role": role,
                        "required": sorted(allowed),
                        "redirect_to": own_deck_url,
                    },
                )
                if _wants_json(request):
                    resp = JsonResponse(
                        {
                            "error": "Insufficient permissions for this deck.",
                            "role": role,
                            "redirect_to": own_deck_url,
                        },
                        status=403,
                    )
                    resp["X-Redirect-To"] = own_deck_url
                    return resp
                resp = render(
                    request,
                    "errors/403.html",
                    {
                        "required_roles": sorted(allowed),
                        "user_role": role,
                        "own_deck_url": own_deck_url,
                    },
                    status=403,
                )
                resp["X-Redirect-To"] = own_deck_url
                return resp

            request.auth_context = {
                "user_id": request.user.id,
                "role": role,
                "session_key": session_key,
            }
            response = view_func(request, *args, **kwargs)
            if refreshed_access_token and response is not None:
                set_auth_cookies(
                    response,
                    refreshed_access_token,
                    request.COOKIES.get("nxtias_refresh_token", "").strip(),
                    session_key=session_key,
                )
            return response

        return wrapper

    return decorator


def student_required(view_func):
    """Allow student role ONLY."""
    return role_required("student")(view_func)


def teacher_required(view_func):
    """Allow teacher (Faculty) role ONLY."""
    return role_required("teacher")(view_func)


def admin_required(view_func):
    """Allow admin role ONLY."""
    return role_required("admin")(view_func)


def api_role_required(*allowed_roles: str):
    """Enforce database-backed role check uniformly for OAuth/JWT and session API endpoints."""
    allowed = set(allowed_roles)

    def decorator(view_func):
        @wraps(view_func)
        def wrapper(request, *args, **kwargs):
            token = extract_token_from_request(request)
            if token:
                user, jwt_user, err, status_code = authenticate_jwt_request(request, allowed_roles=None)
                if err:
                    return JsonResponse({"error": err}, status=status_code)
                request.user = user
                request.jwt_user = jwt_user
                role = jwt_user["role"]
            elif getattr(request, "user", None) and request.user.is_authenticated:
                role = get_user_role(request.user)
            else:
                return JsonResponse({"error": "Authentication required."}, status=401)

            if role not in allowed:
                own_deck_url = get_deck_url_for_role(role)
                log_audit(
                    request,
                    "API_PERMISSION_DENIED",
                    target_model="API",
                    target_id=view_func.__name__,
                    metadata={
                        "path": request.path,
                        "user_role": role,
                        "required": sorted(allowed),
                        "redirect_to": own_deck_url,
                    },
                )
                resp = JsonResponse(
                    {
                        "error": "Insufficient permissions for this resource.",
                        "role": role,
                        "redirect_to": own_deck_url,
                    },
                    status=403,
                )
                resp["X-Redirect-To"] = own_deck_url
                return resp
            return view_func(request, *args, **kwargs)

        return wrapper

    return decorator
