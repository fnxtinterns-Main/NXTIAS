"""Browser authentication views with Session Key + OAuth 2.0 token binding and exclusive role deck redirects."""

from django.contrib import messages
from django.contrib.auth import authenticate, logout
from django.contrib.auth.models import User
from django.core.cache import cache
from django.http import HttpResponse
from django.shortcuts import redirect, render
from django.views.decorators.http import require_POST

from academy.models import UserProfile
from academy.public.oauth import is_oauth_configured
from academy.shared.auth_jwt import (
    clear_auth_cookies,
    issue_auth_session_and_tokens,
    resolve_post_login_redirect,
    set_auth_cookies,
)
from academy.shared.common import base_context, get_user_role
from academy.shared.notifications import verify_email_token
from academy.shared.security import get_client_ip, is_rate_limited, log_audit


def _hit_rate_limit(scope: str, key: str, limit: int = 5, window: int = 60) -> bool:
    """Return True if rate limit exceeded for (scope, key)."""
    return is_rate_limited(f"rl:{scope}:{key}", limit=limit, window_seconds=window)


def authenticate_user_identifier(request, identifier: str, password: str):
    """Authenticate by username or email (case-insensitive) with 10-failure 15-min lockout."""
    norm_id = (identifier or "").strip().lower()
    lock_key = f"auth_lock:{norm_id}"
    fail_key = f"auth_fail:{norm_id}"
    if cache.get(lock_key):
        return None, True

    user = authenticate(request, username=identifier.strip(), password=password)
    if user is None and "@" in identifier:
        matched = User.objects.filter(email__iexact=norm_id).first()
        if matched:
            user = authenticate(request, username=matched.username, password=password)

    if user is None:
        fails = cache.get(fail_key, 0) + 1
        cache.set(fail_key, fails, timeout=900)
        if fails >= 10:
            cache.set(lock_key, True, timeout=900)
        return None, False

    cache.delete(fail_key)
    cache.delete(lock_key)
    return user, False


def _handle_login_request(request, admin_only: bool = False):
    ctx = base_context(request)
    ctx["oauth_enabled"] = False if admin_only else is_oauth_configured()
    ctx["admin_login_mode"] = admin_only

    if request.method == "GET" and request.user.is_authenticated:
        role = get_user_role(request.user)
        next_url = (request.GET.get("next") or "").strip()
        return redirect(resolve_post_login_redirect(role, next_url))

    if request.method == "POST":
        ip = get_client_ip(request) or "unknown"
        identifier = (request.POST.get("username") or "").strip()
        password = request.POST.get("password", "")
        if not identifier or not password:
            messages.error(request, "Enter your Email/User ID and password.")
            return render(request, "public/login.html", ctx, status=400)
        if _hit_rate_limit("login_ip", ip, limit=5, window=60) or _hit_rate_limit(
            "login_user", identifier.lower(), limit=5, window=60
        ):
            return HttpResponse("Too many login attempts. Please wait a minute.", status=429)

        user, locked = authenticate_user_identifier(request, identifier, password)
        if user is None:
            messages.error(
                request,
                "Invalid credentials or account temporarily locked. Please try again later.",
            )
            return render(request, "public/login.html", ctx, status=429 if locked else 200)

        role = get_user_role(user)
        if admin_only and role != "admin":
            log_audit(
                request,
                "ADMIN_LOGIN_DENIED",
                target_model="User",
                target_id=user.id,
                metadata={"role": role, "path": request.path},
            )
            messages.error(request, "Administrator access required for this login portal.")
            return render(request, "public/login.html", ctx, status=403)

        auth_bundle = issue_auth_session_and_tokens(request, user, auth_method="password")
        next_url = (request.GET.get("next") or request.POST.get("next") or "").strip()
        target_url = resolve_post_login_redirect(role, next_url)
        log_audit(
            request,
            "ADMIN_LOGIN_SUCCESS" if admin_only else "LOGIN_SUCCESS",
            target_model="User",
            target_id=user.id,
            metadata={"role": role, "auth_method": "password", "deck_url": target_url},
        )

        resp = redirect(target_url)
        set_auth_cookies(
            resp,
            auth_bundle["access_token"],
            auth_bundle["refresh_token"],
            session_key=auth_bundle["session_key"],
        )
        return resp

    return render(request, "public/login.html", ctx)


def login_view(request):
    return _handle_login_request(request, admin_only=False)


def admin_login_view(request):
    return _handle_login_request(request, admin_only=True)


def verify_email_view(request, token: str):
    data = verify_email_token(token)
    if not data:
        messages.error(request, "Verification link is invalid or expired.")
        return redirect("public:login")
    user = User.objects.filter(id=data.get("uid"), email__iexact=data.get("email", "")).first()
    if not user:
        messages.error(request, "Account not found for verification.")
        return redirect("public:login")
    profile, _ = UserProfile.objects.get_or_create(user=user, defaults={"role": "student"})
    profile.email_verified = True
    profile.save(update_fields=["email_verified"])
    messages.success(request, "Email verified successfully! You can now enroll in courses.")
    return redirect("student:dashboard" if request.user.is_authenticated else "public:login")


@require_POST
def logout_view(request):
    logout(request)
    resp = redirect("/")
    clear_auth_cookies(resp)
    return resp
