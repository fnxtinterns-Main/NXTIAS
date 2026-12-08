"""Browser login, registration, email verification, and logout views with role-based redirects."""

from django.conf import settings
from django.contrib import messages
from django.contrib.auth import authenticate, login, logout
from django.contrib.auth.models import Group, User
from django.core.cache import cache
from django.db import IntegrityError
from django.http import HttpResponse, HttpResponseForbidden
from django.shortcuts import redirect, render
from django.urls import reverse
from django.utils import timezone
from django.views.decorators.http import require_POST

from academy.models import Notification, UserProfile
from academy.shared.auth_jwt import (
    clear_auth_cookies,
    create_access_token,
    create_refresh_token,
    set_auth_cookies,
)
from academy.shared.common import base_context, get_user_role
from academy.shared.notifications import (
    create_email_verification_token,
    send_verification_email,
    send_welcome_email,
    verify_email_token,
)
from academy.shared.schemas import validate_registration_payload
from academy.shared.security import get_client_ip, is_rate_limited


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


def login_view(request):
    ctx = base_context(request)
    ctx["debug_mode"] = settings.DEBUG

    if request.method == "POST":
        action = request.POST.get("action", "login")
        if action in ("demo_student", "demo_admin", "demo_teacher") and not settings.DEBUG:
            return HttpResponseForbidden("Demo login is disabled in production.")

        ip = get_client_ip(request) or "unknown"
        user = None
        target_url = "/student/dashboard"

        if action == "demo_student":
            user, _ = User.objects.get_or_create(
                username="aarav_ias",
                defaults={"first_name": "Aarav Sharma", "email": "aarav@nxtias.in"},
            )
            UserProfile.objects.update_or_create(
                user=user,
                defaults={"role": "student", "dpdpa_consent": True, "email_verified": True},
            )
            target_url = "/student/dashboard"
        elif action == "demo_admin":
            user, _ = User.objects.get_or_create(
                username="admin",
                defaults={"first_name": "NXT IAS Admin", "email": "admin@nxtias.in", "is_staff": True, "is_superuser": True},
            )
            if not user.is_staff:
                user.is_staff = True
                user.is_superuser = True
                user.save(update_fields=["is_staff", "is_superuser"])
            target_url = "/manage/dashboard"
        elif action == "demo_teacher":
            faculty_group, _ = Group.objects.get_or_create(name="Faculty")
            user, created = User.objects.get_or_create(
                username="faculty_ramanathan",
                defaults={"first_name": "Dr. V. K. Ramanathan (Faculty)", "email": "ramanathan@nxtias.in"},
            )
            if created:
                user.set_unusable_password()
                user.save()
            user.groups.add(faculty_group)
            from academy.models import Faculty

            fac = Faculty.objects.filter(user__isnull=True).first()
            if fac and not Faculty.objects.filter(user=user).exists():
                fac.user = user
                fac.save(update_fields=["user"])
            target_url = "/teacher/dashboard"
        elif action == "register":
            if _hit_rate_limit("register_ip", ip, limit=5, window=60):
                return HttpResponse("Too many registration attempts. Please try again later.", status=429)
            val = validate_registration_payload(request.POST, require_consent=True)
            if not val.is_valid:
                messages.error(request, val.error)
                return render(request, "public/login.html", ctx, status=400)
            cleaned = val.cleaned
            if User.objects.filter(username__iexact=cleaned["username"]).exists():
                messages.error(request, "Username already exists.")
                return render(request, "public/login.html", ctx, status=409)
            if User.objects.filter(email__iexact=cleaned["email"]).exists():
                messages.error(request, "This email is already registered. Please log in.")
                return render(request, "public/login.html", ctx, status=409)
            try:
                user = User.objects.create_user(
                    username=cleaned["username"],
                    email=cleaned["email"],
                    password=cleaned["password"],
                    first_name=cleaned["full_name"],
                )
            except IntegrityError:
                messages.error(request, "Account with this username or email already exists.")
                return render(request, "public/login.html", ctx, status=409)
            requested_role = (request.POST.get("requested_role", "student") or "student").strip().lower()
            if requested_role not in {"student", "faculty", "admin"}:
                requested_role = "student"
            needs_approval = requested_role in {"faculty", "admin"}
            UserProfile.objects.update_or_create(
                user=user,
                defaults={
                    "role": "student",
                    "requested_role": requested_role,
                    "approval_status": "Pending" if needs_approval else "Approved",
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
            if needs_approval:
                for adm in User.objects.filter(is_staff=True):
                    Notification.objects.create(
                        user=adm,
                        title=f"New {requested_role.title()} Approval Request",
                        message=f"{user.first_name or user.username} ({user.email}) requested {requested_role} access. Review in Admin Deck -> Roles.",
                    )
                messages.info(
                    request,
                    f"Account created! Your {requested_role.title()} access request is pending Admin approval.",
                )
            else:
                messages.info(request, "Account created! Please check your email to verify your address before enrolling.")
            target_url = "/student/dashboard"
        else:
            identifier = request.POST.get("username", "").strip()
            password = request.POST.get("password", "").strip()
            if _hit_rate_limit("login_ip", ip, limit=5, window=60) or _hit_rate_limit(
                "login_user", identifier.lower() or "empty", limit=5, window=60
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
        default_url = (
            "/manage/dashboard"
            if role == "admin"
            else "/teacher/dashboard"
            if role == "teacher"
            else "/student/dashboard"
        )
        next_url = (request.GET.get("next") or request.POST.get("next") or "").strip()
        allowed_prefixes = {
            "student": ("/student", "/courses"),
            "teacher": ("/teacher",),
            "admin": ("/manage",),
        }.get(role, ())
        target_url = next_url if any(next_url.startswith(p) for p in allowed_prefixes) else default_url

        login(request, user)
        access_tok = create_access_token(user.id, user.username, role)
        refresh_tok = create_refresh_token(user.id, user.username, role)
        resp = redirect(target_url)
        set_auth_cookies(resp, access_tok, refresh_tok)
        return resp

    return render(request, "public/login.html", ctx)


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
