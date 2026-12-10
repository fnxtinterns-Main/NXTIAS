"""Notification services: Welcome/Receipt emails and pluggable Mobile OTP (MSG91 / Twilio / Console)."""

import logging
import os
import secrets

from django.conf import settings
from django.core import signing
from django.core.cache import cache
from django.core.mail import send_mail

from academy.shared.security import is_rate_limited

logger = logging.getLogger(__name__)
EMAIL_VERIFY_SALT = "nxtias-email-verify"


def create_email_verification_token(user) -> str:
    return signing.dumps({"uid": user.id, "email": (user.email or "").lower()}, salt=EMAIL_VERIFY_SALT)


def verify_email_token(token: str, max_age_seconds: int = 172800) -> dict | None:
    try:
        return signing.loads(token, salt=EMAIL_VERIFY_SALT, max_age=max_age_seconds)
    except signing.BadSignature:
        return None


def send_verification_email(user, verify_url: str) -> bool:
    """Send account email verification link."""
    if not getattr(user, "email", ""):
        return False
    sent_count = send_mail(
        subject="Verify your email — NXT IAS",
        message=(
            f"Dear {user.first_name or user.username},\n\n"
            "Please verify your email address to enable course enrollment on NXT IAS:\n"
            f"{verify_url}\n\n"
            "This link expires in 48 hours."
        ),
        from_email=settings.DEFAULT_FROM_EMAIL,
        recipient_list=[user.email],
        fail_silently=True,
    )
    return sent_count > 0


def send_welcome_email(user) -> None:
    """Send a welcome email upon user registration."""
    if not getattr(user, "email", ""):
        return
    send_mail(
        subject="Welcome to NXT IAS Academy — Learn • Lead • Serve",
        message=(
            f"Dear {user.first_name or user.username},\n\n"
            "Welcome to NXT IAS Academy! Your aspirant portal is active.\n"
            "Explore courses, live classes, and Prelims/Mains evaluation at https://nxtias.in.\n"
        ),
        from_email=settings.DEFAULT_FROM_EMAIL,
        recipient_list=[user.email],
        fail_silently=True,
    )


def send_otp(phone: str) -> tuple[bool, str]:
    """Generate a 6-digit OTP, enforce 5/hour rate limit, and dispatch via configured provider."""
    clean_phone = (phone or "").strip()
    if len(clean_phone) < 10:
        return False, "Invalid phone number."

    if is_rate_limited(f"otp_rl:{clean_phone}", limit=5, window_seconds=3600):
        return False, "OTP rate limit exceeded (max 5 per hour). Please try again later."

    otp_code = f"{secrets.randbelow(900000) + 100000}"
    cache.set(f"otp_code:{clean_phone}", otp_code, timeout=300)

    provider = os.environ.get("OTP_PROVIDER", "console").lower()
    if provider == "msg91" and os.environ.get("MSG91_AUTH_KEY"):
        import requests

        try:
            requests.post(
                "https://control.msg91.com/api/v5/otp",
                headers={"authkey": os.environ["MSG91_AUTH_KEY"], "content-type": "application/json"},
                json={
                    "template_id": os.environ.get("MSG91_TEMPLATE_ID", ""),
                    "mobile": clean_phone.lstrip("+"),
                    "otp": otp_code,
                },
                timeout=5,
            )
        except requests.RequestException as exc:
            logger.warning("MSG91 OTP dispatch failed: %s", exc)
            return False, "Unable to send OTP right now."
    elif provider == "twilio" and os.environ.get("TWILIO_ACCOUNT_SID"):
        import requests

        sid = os.environ["TWILIO_ACCOUNT_SID"]
        token = os.environ.get("TWILIO_AUTH_TOKEN", "")
        try:
            requests.post(
                f"https://api.twilio.com/2010-04-01/Accounts/{sid}/Messages.json",
                auth=(sid, token),
                data={
                    "From": os.environ.get("TWILIO_FROM_NUMBER", ""),
                    "To": clean_phone,
                    "Body": f"Your NXT IAS verification OTP is {otp_code}. Valid for 5 minutes.",
                },
                timeout=5,
            )
        except requests.RequestException as exc:
            logger.warning("Twilio OTP dispatch failed: %s", exc)
            return False, "Unable to send OTP right now."
    elif settings.DEBUG:
        logger.info("[DEV OTP] Phone=%s OTP=%s", clean_phone, otp_code)
    else:
        return False, "OTP provider is not configured for production."

    return True, "OTP sent successfully."


def verify_otp(phone: str, code: str) -> bool:
    """Verify 6-digit OTP against cache, invalidating after 5 failed attempts."""
    clean_phone = (phone or "").strip()
    if not clean_phone:
        return False
    code_key = f"otp_code:{clean_phone}"
    fail_key = f"otp_fail:{clean_phone}"
    expected = cache.get(code_key)
    if not expected:
        return False
    if secrets.compare_digest(str(expected), str(code or "").strip()):
        cache.delete(code_key)
        cache.delete(fail_key)
        return True
    cache.add(fail_key, 0, timeout=300)
    try:
        fails = cache.incr(fail_key)
    except Exception:
        fails = cache.get(fail_key, 0) + 1
        cache.set(fail_key, fails, timeout=300)
    if fails >= 5:
        cache.delete(code_key)
        cache.delete(fail_key)
    return False
