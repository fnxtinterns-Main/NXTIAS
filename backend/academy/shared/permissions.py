"""Strict role-based permission decorators for HTML views and API endpoints."""

from functools import wraps
from urllib.parse import urlencode

from django.conf import settings
from django.http import JsonResponse
from django.shortcuts import redirect, render, resolve_url

from academy.shared.common import get_user_role
from academy.shared.security import log_audit


def role_required(*allowed_roles: str):
    """Enforce database-backed role access on Django views.

    - Anonymous users -> redirect to LOGIN_URL?next=<path>
    - Wrong role -> log AuditLog ("PERMISSION_DENIED") and render errors/403.html with HTTP 403
    """
    allowed = set(allowed_roles)

    def decorator(view_func):
        @wraps(view_func)
        def wrapper(request, *args, **kwargs):
            if not request.user.is_authenticated:
                login_url = resolve_url(getattr(settings, "LOGIN_URL", "/login"))
                query = urlencode({"next": request.get_full_path()})
                return redirect(f"{login_url}?{query}")

            role = get_user_role(request.user)
            if role not in allowed:
                log_audit(
                    request,
                    "PERMISSION_DENIED",
                    target_model="View",
                    target_id=view_func.__name__,
                    metadata={"path": request.path, "user_role": role, "required": sorted(allowed)},
                )
                return render(
                    request,
                    "errors/403.html",
                    {"required_roles": sorted(allowed), "user_role": role},
                    status=403,
                )
            return view_func(request, *args, **kwargs)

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
    """Enforce database-backed role check uniformly for JWT and session API endpoints."""
    allowed = set(allowed_roles)

    def decorator(view_func):
        @wraps(view_func)
        def wrapper(request, *args, **kwargs):
            jwt_payload = getattr(request, "jwt_user", None)
            if jwt_payload:
                from django.contrib.auth.models import User

                user = User.objects.filter(id=jwt_payload.get("sub")).first()
                role = get_user_role(user)
            elif getattr(request, "user", None) and request.user.is_authenticated:
                role = get_user_role(request.user)
            else:
                return JsonResponse({"error": "Authentication required."}, status=401)

            if role not in allowed:
                log_audit(
                    request,
                    "API_PERMISSION_DENIED",
                    target_model="API",
                    target_id=view_func.__name__,
                    metadata={"path": request.path, "user_role": role, "required": sorted(allowed)},
                )
                return JsonResponse({"error": "Insufficient permissions for this resource."}, status=403)
            return view_func(request, *args, **kwargs)

        return wrapper

    return decorator
