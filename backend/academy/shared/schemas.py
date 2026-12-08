"""Request and response validation schemas for NXT IAS."""

from dataclasses import dataclass
import re
from typing import Optional


EMAIL_REGEX = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


@dataclass
class ValidationResult:
    is_valid: bool
    error: str = ""
    cleaned: Optional[dict] = None


def validate_registration_payload(data: dict, require_consent: bool = True) -> ValidationResult:
    username = (data.get("username") or "").strip()
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""
    full_name = (data.get("full_name") or "").strip()
    consent = data.get("dpdpa_consent") in (True, "true", "True", "1", "on", "yes")

    if len(username) < 3:
        return ValidationResult(False, "Username must be at least 3 characters.")
    if not EMAIL_REGEX.match(email):
        return ValidationResult(False, "Please provide a valid email address.")
    if len(password) < 8:
        return ValidationResult(False, "Password must be at least 8 characters.")
    if require_consent and not consent:
        return ValidationResult(False, "DPDPA 2023 consent is required to register.")
    return ValidationResult(
        True,
        cleaned={"username": username, "email": email, "password": password, "full_name": full_name},
    )


def validate_login_payload(data: dict) -> ValidationResult:
    username = (data.get("username") or "").strip()
    password = data.get("password") or ""
    if not username or not password:
        return ValidationResult(False, "Username and password are required.")
    return ValidationResult(True, cleaned={"username": username, "password": password})
