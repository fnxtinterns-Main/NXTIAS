"""OAuth 2.0 Authorization Code flow with Session Key binding and exclusive role-based deck routing."""

import secrets
from typing import Optional
from urllib.parse import urlencode

from django.conf import settings
from django.contrib import messages
from django.contrib.auth.models import User
from django.shortcuts import redirect
from django.urls import reverse
from django.views.decorators.http import require_GET
import requests

from academy.shared.auth_jwt import (
    issue_auth_session_and_tokens,
    resolve_post_login_redirect,
    set_auth_cookies,
)
from academy.shared.security import log_audit


def is_oauth_configured() -> bool:
    """Return True when OAuth 2.0 client credentials are configured."""
    return bool(
        getattr(settings, "OAUTH_CLIENT_ID", "").strip()
        and getattr(settings, "OAUTH_CLIENT_SECRET", "").strip()
    )


def get_oauth_redirect_uri(request) -> str:
    configured = getattr(settings, "OAUTH_REDIRECT_URI", "").strip()
    if configured:
        return configured
    return request.build_absolute_uri(reverse("public:oauth_callback"))


def exchange_oauth_code_for_email(code: str, redirect_uri: str) -> tuple[Optional[str], Optional[str]]:
    """Exchange an OAuth 2.0 authorization code for a verified user email address."""
    if not is_oauth_configured():
        return None, "OAuth 2.0 is not configured on this server."
    if not code:
        return None, "Missing OAuth authorization code."

    try:
        token_resp = requests.post(
            settings.OAUTH_TOKEN_URL,
            data={
                "code": code,
                "client_id": settings.OAUTH_CLIENT_ID,
                "client_secret": settings.OAUTH_CLIENT_SECRET,
                "redirect_uri": redirect_uri,
                "grant_type": "authorization_code",
            },
            timeout=10,
        )
        if token_resp.status_code != 200:
            return None, "Failed to exchange OAuth authorization code."
        provider_access_token = (token_resp.json() or {}).get("access_token", "").strip()
        if not provider_access_token:
            return None, "OAuth provider did not return an access token."

        userinfo_resp = requests.get(
            settings.OAUTH_USERINFO_URL,
            headers={"Authorization": f"Bearer {provider_access_token}"},
            timeout=10,
        )
        if userinfo_resp.status_code != 200:
            return None, "Failed to retrieve verified profile from OAuth provider."
        info = userinfo_resp.json() or {}
        email = (info.get("email") or "").strip().lower()
        email_verified = info.get("email_verified")
        if not email or email_verified is not True:
            return None, "OAuth account must have a verified email address."
        return email, None
    except requests.RequestException:
        return None, "Unable to reach OAuth 2.0 identity provider."


@require_GET
def oauth_login_view(request):
    """Initiate OAuth 2.0 authorization code flow with CSRF state protection."""
    if not is_oauth_configured():
        messages.error(request, "OAuth 2.0 sign-in is not configured in this environment.")
        return redirect("public:login")

    state = secrets.token_urlsafe(24)
    request.session["oauth_state"] = state
    next_url = (request.GET.get("next") or "").strip()
    if next_url:
        request.session["oauth_next"] = next_url
    request.session.save()

    params = urlencode(
        {
            "client_id": settings.OAUTH_CLIENT_ID,
            "redirect_uri": get_oauth_redirect_uri(request),
            "response_type": "code",
            "scope": getattr(settings, "OAUTH_SCOPE", "openid email profile"),
            "state": state,
            "access_type": "offline",
            "prompt": "select_account",
        }
    )
    authorize_url = settings.OAUTH_AUTHORIZE_URL
    sep = "&" if "?" in authorize_url else "?"
    return redirect(f"{authorize_url}{sep}{params}")


@require_GET
def oauth_callback_view(request):
    """Handle OAuth 2.0 callback, bind session key + OAuth tokens to role, and route to exclusive deck."""
    expected_state = request.session.pop("oauth_state", "")
    next_url = request.session.pop("oauth_next", "")
    returned_state = (request.GET.get("state") or "").strip()

    if not expected_state or not returned_state or not secrets.compare_digest(returned_state, expected_state):
        log_audit(request, "OAUTH_LOGIN_FAILED", target_model="User", metadata={"reason": "invalid_state"})
        messages.error(request, "Invalid or expired OAuth state. Please try signing in again.")
        return redirect("public:login")

    if request.GET.get("error"):
        log_audit(
            request,
            "OAUTH_LOGIN_FAILED",
            target_model="User",
            metadata={"reason": request.GET.get("error", "")[:64]},
        )
        messages.error(request, "OAuth sign-in was cancelled or denied.")
        return redirect("public:login")

    code = (request.GET.get("code") or "").strip()
    email, err = exchange_oauth_code_for_email(code, get_oauth_redirect_uri(request))
    if err or not email:
        log_audit(request, "OAUTH_LOGIN_FAILED", target_model="User", metadata={"reason": err or "missing_email"})
        messages.error(request, err or "OAuth verification failed.")
        return redirect("public:login")

    user = User.objects.filter(email__iexact=email, is_active=True).first()
    if not user:
        log_audit(request, "OAUTH_LOGIN_FAILED", target_model="User", metadata={"reason": "unknown_account"})
        messages.error(request, "No active NXT IAS account is associated with this verified email.")
        return redirect("public:login")

    auth_bundle = issue_auth_session_and_tokens(request, user, auth_method="oauth2")
    role = auth_bundle["role"]
    target_url = resolve_post_login_redirect(role, next_url)
    log_audit(
        request,
        "OAUTH_LOGIN_SUCCESS",
        target_model="User",
        target_id=user.id,
        metadata={"role": role, "deck_url": target_url},
    )

    resp = redirect(target_url)
    set_auth_cookies(
        resp,
        auth_bundle["access_token"],
        auth_bundle["refresh_token"],
        session_key=auth_bundle["session_key"],
    )
    return resp
