"""Request and response validation schemas for NXT IAS."""

from dataclasses import dataclass
from typing import Optional


@dataclass
class ValidationResult:
    is_valid: bool
    error: str = ""
    cleaned: Optional[dict] = None


def validate_login_payload(data: dict) -> ValidationResult:
    username = (data.get("username") or "").strip()
    password = data.get("password") or ""
    if not username or not password:
        return ValidationResult(False, "Username and password are required.")
    return ValidationResult(True, cleaned={"username": username, "password": password})
