"""JWT authentication and OTP REST API endpoints."""

import json

from django.contrib.auth.models import User
from django.db import IntegrityError
from django.http import JsonResponse
from django.urls import reverse
from django.utils import timezone
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_GET, require_POST

from academy.models import UserProfile
from academy.public.login import _hit_rate_limit, authenticate_user_identifier
from academy.shared.auth_jwt import (
    create_access_token,
    create_refresh_token,
    decode_jwt_token,
    jwt_required,
)
from academy.shared.common import get_user_role
from academy.shared.notifications import (
    create_email_verification_token,
    send_otp,
    send_verification_email,
    send_welcome_email,
    verify_otp,
)
from academy.shared.schemas import validate_login_payload, validate_registration_payload
from academy.shared.security import get_client_ip, log_audit, rate_limit


@csrf_exempt
@require_POST
@rate_limit("api_register", limit=5, window_seconds=60)
def api_jwt_register(request):
    try:
        data = json.loads(request.body.decode("utf-8"))
    except Exception:
        return JsonResponse({"error": "Invalid JSON payload."}, status=400)

    val = validate_registration_payload(data, require_consent=True)
    if not val.is_valid:
        return JsonResponse({"error": val.error}, status=400)

    cleaned = val.cleaned
    if User.objects.filter(username__iexact=cleaned["username"]).exists():
        return JsonResponse({"error": "Username already exists."}, status=409)
    if User.objects.filter(email__iexact=cleaned["email"]).exists():
        return JsonResponse({"error": "This email is already registered. Please log in."}, status=409)

    try:
        user = User.objects.create_user(
            username=cleaned["username"],
            email=cleaned["email"],
            password=cleaned["password"],
            first_name=cleaned["full_name"],
        )
    except IntegrityError:
        return JsonResponse({"error": "Account already exists."}, status=409)

    UserProfile.objects.update_or_create(
        user=user,
        defaults={
            "role": "student",
            "dpdpa_consent": True,
            "dpdpa_consent_at": timezone.now(),
            "dpdpa_policy_version": "2026-v1",
            "email_verified": False,
        },
    )
    token = create_email_verification_token(user)
    verify_url = request.build_absolute_uri(reverse("public:verify_email", args=[token]))
    send_verification_email(user, verify_url)
    send_welcome_email(user)
    log_audit(request, "JWT_USER_REGISTERED", "User", user.id)

    role = "student"
    access_token = create_access_token(user.id, user.username, role)
    refresh_token = create_refresh_token(user.id, user.username, role)
    return JsonResponse(
        {
            "user": {"id": user.id, "username": user.username, "email": user.email, "role": role},
            "access_token": access_token,
            "refresh_token": refresh_token,
            "token_type": "Bearer",
        },
        status=201,
    )


@csrf_exempt
@require_POST
@rate_limit("api_login", limit=5, window_seconds=60)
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

    role = get_user_role(user)
    access_token = create_access_token(user.id, user.username, role)
    refresh_token = create_refresh_token(user.id, user.username, role)
    return JsonResponse(
        {
            "user": {"id": user.id, "username": user.username, "email": user.email, "role": role},
            "access_token": access_token,
            "refresh_token": refresh_token,
            "token_type": "Bearer",
        }
    )


@csrf_exempt
@require_POST
def api_jwt_refresh(request):
    try:
        data = json.loads(request.body.decode("utf-8"))
    except Exception:
        data = {}

    refresh_token = (data.get("refresh_token") or request.COOKIES.get("nxtias_refresh_token") or "").strip()
    payload, err = decode_jwt_token(refresh_token, expected_type="refresh")
    if err:
        return JsonResponse({"error": err}, status=401)

    user = User.objects.filter(id=int(payload["sub"])).first()
    if not user or not user.is_active:
        return JsonResponse({"error": "User account is inactive or missing."}, status=401)

    new_access = create_access_token(user.id, user.username, get_user_role(user))
    return JsonResponse({"access_token": new_access, "token_type": "Bearer"})


@require_GET
@jwt_required()
def api_jwt_me(request):
    return JsonResponse({"user": request.jwt_user})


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
