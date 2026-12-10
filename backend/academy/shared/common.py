"""Shared template context, Django i18n language switcher, and role helpers."""

from django.conf import settings
from django.shortcuts import redirect
from django.utils import translation
from django.utils.http import url_has_allowed_host_and_scheme


def seo_context(request) -> dict[str, str]:
    return {"canonical_site_url": settings.CANONICAL_SITE_URL}


def safe_referer_redirect(request, fallback: str = "/"):
    """Redirect to HTTP_REFERER only if it targets this host."""
    referer = request.META.get("HTTP_REFERER", "")
    if referer and url_has_allowed_host_and_scheme(
        referer, allowed_hosts={request.get_host()}, require_https=request.is_secure()
    ):
        return redirect(referer)
    return redirect(fallback)


def base_context(request) -> dict:
    from django.core.cache import cache
    from django.db.models import Q
    from django.utils import timezone
    from academy.models import Coupon

    lang = request.session.get("lang") or translation.get_language() or "en"
    if lang.startswith("hi"):
        lang = "hi"
    else:
        lang = "en"
    translation.activate(lang)
    promo_coupon = cache.get("active_promo_coupon", "__missing__")
    if promo_coupon == "__missing__":
        promo_coupon = (
            Coupon.objects.filter(is_active=True)
            .filter(Q(expires_at__isnull=True) | Q(expires_at__gte=timezone.now()))
            .order_by("-discount_percent")
            .first()
        )
        cache.set("active_promo_coupon", promo_coupon, 60)
    return {
        "lang": lang,
        "user_role": get_user_role(getattr(request, "user", None)),
        "active_promo_coupon": promo_coupon,
        "company": {
            "gstin": getattr(settings, "COMPANY_GSTIN", ""),
            "cin": getattr(settings, "COMPANY_CIN", ""),
            "address": getattr(settings, "COMPANY_ADDRESS", "Ranchi & Patna"),
            "phone": getattr(settings, "COMPANY_PHONE", "+91 11 4000 0000"),
            "whatsapp": getattr(settings, "COMPANY_WHATSAPP", "911140000000"),
        },
    }


def toggle_language(request):
    """Toggle session & Django i18n language between English ('en') and Hindi ('hi')."""
    current = request.session.get("lang", "en")
    new_lang = "hi" if current == "en" else "en"
    request.session["lang"] = new_lang
    request.session["_language"] = new_lang
    translation.activate(new_lang)
    response = safe_referer_redirect(request, "/")
    response.set_cookie(settings.LANGUAGE_COOKIE_NAME, new_lang)
    return response


def get_user_role(user) -> str:
    """Resolve user role strictly from database records (superuser/staff, Faculty group, or UserProfile)."""
    if not user or not user.is_authenticated:
        return "anonymous"
    if user.is_staff or user.is_superuser:
        return "admin"
    if user.groups.filter(name="Faculty").exists():
        return "teacher"
    profile = getattr(user, "profile", None)
    if profile:
        if profile.role == "faculty":
            return "teacher"
        return profile.role
    return "student"


def is_teacher(user) -> bool:
    return get_user_role(user) in {"teacher", "admin"}


def get_teacher_faculty(user):
    """Return the Faculty profile linked to this teacher user, or None."""
    if not user or not user.is_authenticated:
        return None
    from academy.models import Faculty

    return Faculty.objects.filter(user=user).first()
