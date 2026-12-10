"""Unified OAuth 2.0 / JWT authentication, Session Key binding, and OTP REST API endpoints."""

import json

from django.contrib.auth import logout
from django.contrib.auth.models import User
from django.contrib.sessions.models import Session
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_GET, require_POST

from academy.public.login import _hit_rate_limit, authenticate_user_identifier
from academy.public.oauth import exchange_oauth_code_for_email, get_oauth_redirect_uri
from academy.shared.auth_jwt import (
    ACCESS_TOKEN_MINUTES,
    clear_auth_cookies,
    create_access_token,
    decode_jwt_token,
    extract_token_from_request,
    get_deck_url_for_role,
    is_session_active,
    issue_auth_session_and_tokens,
    jwt_required,
    set_auth_cookies,
)
from academy.shared.common import get_user_role
from academy.shared.notifications import send_otp, verify_otp
from academy.shared.permissions import api_role_required
from academy.shared.schemas import validate_login_payload
from academy.shared.security import get_client_ip, log_audit, rate_limit


def _parse_request_payload(request) -> dict:
    """Parse JSON or form-encoded payload for OAuth 2.0 / auth API endpoints."""
    if request.POST:
        return request.POST.dict()
    try:
        raw = request.body.decode("utf-8") if request.body else ""
        return json.loads(raw) if raw else {}
    except Exception:
        return {}


def _refresh_access_token_response(request, refresh_token: str) -> JsonResponse:
    """Validate refresh token + bound session key and issue a new access token."""
    payload, err = decode_jwt_token(refresh_token, expected_type="refresh")
    if err:
        return JsonResponse({"error": err}, status=401)

    try:
        user_id = int(payload["sub"])
    except (KeyError, TypeError, ValueError):
        return JsonResponse({"error": "Invalid refresh token subject."}, status=401)

    user = User.objects.filter(id=user_id).first()
    if not user or not user.is_active:
        return JsonResponse({"error": "User account is inactive or missing."}, status=401)

    session_key = payload.get("session_key")
    req_session_key = getattr(getattr(request, "session", None), "session_key", None)
    if session_key and not is_session_active(session_key, user.id):
        return JsonResponse({"error": "Session key expired or revoked."}, status=401)
    if session_key and req_session_key and req_session_key != session_key:
        return JsonResponse({"error": "Session key mismatch."}, status=401)

    role = get_user_role(user)
    if payload.get("role") and payload.get("role") != role:
        return JsonResponse({"error": "Token role no longer matches account role."}, status=401)

    new_access = create_access_token(user.id, user.username, role, session_key=session_key)
    resp = JsonResponse(
        {
            "access_token": new_access,
            "refresh_token": refresh_token,
            "token_type": "Bearer",
            "expires_in": ACCESS_TOKEN_MINUTES * 60,
            "scope": role,
            "session_key": session_key,
            "role": role,
            "deck_url": get_deck_url_for_role(role),
        }
    )
    set_auth_cookies(resp, new_access, refresh_token, session_key=session_key)
    return resp


@csrf_exempt
@require_POST
def api_jwt_login(request):
    try:
        data = json.loads(request.body.decode("utf-8"))
    except Exception:
        return JsonResponse({"error": "Invalid JSON payload."}, status=400)

    val = validate_login_payload(data)
    if not val.is_valid:
        return JsonResponse({"error": val.error}, status=400)

    cleaned = val.cleaned
    ip = get_client_ip(request) or "unknown"
    if _hit_rate_limit("api_login_user", cleaned["username"].lower(), limit=5, window=60) or _hit_rate_limit(
        "api_login_ip", ip, limit=5, window=60
    ):
        return JsonResponse({"error": "Too many login attempts."}, status=429)

    user, locked = authenticate_user_identifier(request, cleaned["username"], cleaned["password"])
    if user is None:
        return JsonResponse(
            {"error": "Invalid credentials or account temporarily locked."},
            status=429 if locked else 401,
        )

    auth_bundle = issue_auth_session_and_tokens(request, user, auth_method="password")
    log_audit(
        request,
        "API_LOGIN_SUCCESS",
        target_model="User",
        target_id=user.id,
        metadata={"role": auth_bundle["role"], "deck_url": auth_bundle["deck_url"]},
    )
    resp = JsonResponse(auth_bundle)
    set_auth_cookies(
        resp,
        auth_bundle["access_token"],
        auth_bundle["refresh_token"],
        session_key=auth_bundle["session_key"],
    )
    return resp


@csrf_exempt
@require_POST
@rate_limit("api_oauth_token", limit=10, window_seconds=60)
def api_oauth_token(request):
    """OAuth 2.0 token endpoint supporting password, refresh_token, and authorization_code grants."""
    data = _parse_request_payload(request)
    grant_type = (data.get("grant_type") or "").strip()

    if grant_type == "refresh_token":
        refresh_tok = (data.get("refresh_token") or request.COOKIES.get("nxtias_refresh_token") or "").strip()
        return _refresh_access_token_response(request, refresh_tok)

    if grant_type == "password":
        identifier = (data.get("username") or data.get("email") or "").strip()
        password = data.get("password") or ""
        if not identifier or not password:
            return JsonResponse({"error": "invalid_request", "error_description": "Username and password required."}, status=400)
        if _hit_rate_limit("api_login_user", identifier.lower(), limit=5, window=60):
            return JsonResponse(
                {"error": "invalid_grant", "error_description": "Too many login attempts."},
                status=429,
            )
        user, locked = authenticate_user_identifier(request, identifier, password)
        if user is None:
            return JsonResponse(
                {"error": "invalid_grant", "error_description": "Invalid credentials or account locked."},
                status=429 if locked else 401,
            )
        auth_bundle = issue_auth_session_and_tokens(request, user, auth_method="oauth2_password")
        resp = JsonResponse(auth_bundle)
        set_auth_cookies(
            resp,
            auth_bundle["access_token"],
            auth_bundle["refresh_token"],
            session_key=auth_bundle["session_key"],
        )
        return resp

    if grant_type == "authorization_code":
        code = (data.get("code") or "").strip()
        redirect_uri = (data.get("redirect_uri") or get_oauth_redirect_uri(request)).strip()
        email, err = exchange_oauth_code_for_email(code, redirect_uri)
        if err or not email:
            return JsonResponse({"error": "invalid_grant", "error_description": err or "OAuth verification failed."}, status=401)
        user = User.objects.filter(email__iexact=email, is_active=True).first()
        if not user:
            return JsonResponse({"error": "invalid_grant", "error_description": "No active account for email."}, status=401)
        auth_bundle = issue_auth_session_and_tokens(request, user, auth_method="oauth2")
        resp = JsonResponse(auth_bundle)
        set_auth_cookies(
            resp,
            auth_bundle["access_token"],
            auth_bundle["refresh_token"],
            session_key=auth_bundle["session_key"],
        )
        return resp

    return JsonResponse({"error": "unsupported_grant_type"}, status=400)


@csrf_exempt
@require_POST
def api_jwt_refresh(request):
    data = _parse_request_payload(request)
    refresh_token = (data.get("refresh_token") or request.COOKIES.get("nxtias_refresh_token") or "").strip()
    return _refresh_access_token_response(request, refresh_token)


@csrf_exempt
@require_POST
def api_jwt_logout(request):
    """Revoke active Session Key and clear OAuth/JWT cookies."""
    token = extract_token_from_request(request)
    if token:
        payload, _ = decode_jwt_token(token, expected_type="access")
        if payload and payload.get("session_key"):
            Session.objects.filter(session_key=payload["session_key"]).delete()
    if getattr(request, "user", None) and request.user.is_authenticated:
        logout(request)
    resp = JsonResponse({"success": True})
    clear_auth_cookies(resp)
    return resp


@require_GET
@jwt_required()
def api_jwt_me(request):
    return JsonResponse({"user": request.jwt_user})


@require_GET
@api_role_required("student", "teacher", "admin")
def api_session_status(request):
    """Verify active session key and return current role & exclusive deck URL for frontend guards."""
    role = get_user_role(request.user)
    session_key = (
        getattr(request, "jwt_user", {}).get("session_key")
        or getattr(getattr(request, "session", None), "session_key", "")
        or ""
    )
    return JsonResponse(
        {
            "authenticated": True,
            "role": role,
            "session_key": session_key,
            "deck_url": get_deck_url_for_role(role),
        }
    )


@csrf_exempt
@require_POST
@rate_limit("api_otp_send", limit=5, window_seconds=60)
def api_send_otp(request):
    phone = request.POST.get("phone", "").strip()
    if not phone:
        try:
            phone = json.loads(request.body.decode("utf-8")).get("phone", "").strip()
        except Exception:
            pass
    ok, msg = send_otp(phone)
    return JsonResponse({"success": ok, "message": msg}, status=200 if ok else 429 if "rate limit" in msg else 400)


@csrf_exempt
@require_POST
@rate_limit("api_otp_verify", limit=15, window_seconds=60)
def api_verify_otp(request):
    phone = request.POST.get("phone", "").strip()
    code = request.POST.get("code", "").strip()
    if not phone:
        try:
            body = json.loads(request.body.decode("utf-8"))
            phone = body.get("phone", "").strip()
            code = body.get("code", "").strip()
        except Exception:
            pass
    if verify_otp(phone, code):
        return JsonResponse({"verified": True})
    return JsonResponse({"verified": False, "error": "Invalid or expired OTP."}, status=400)
