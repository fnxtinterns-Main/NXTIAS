"""Security utilities: Client IP detection, Audit logging, Upload validation, Rate limiting."""

from functools import wraps
import logging
from pathlib import Path
from typing import Iterable

from django.conf import settings
from django.core.cache import cache
from django.http import HttpResponse

from academy.models import AuditLog

logger = logging.getLogger(__name__)

ALLOWED_DOC_EXTENSIONS = {".pdf", ".txt", ".md"}
ALLOWED_IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp"}
ALLOWED_VIDEO_EXTENSIONS = {".mp4", ".webm", ".mkv"}


def get_client_ip(request) -> str | None:
    """Resolve client IP respecting TRUSTED_PROXY_COUNT."""
    trusted_proxies = getattr(settings, "TRUSTED_PROXY_COUNT", 0)
    xff = request.META.get("HTTP_X_FORWARDED_FOR")
    if xff and trusted_proxies > 0:
        parts = [p.strip() for p in xff.split(",") if p.strip()]
        if len(parts) >= trusted_proxies:
            return parts[-trusted_proxies]
        return parts[0]
    return request.META.get("REMOTE_ADDR")


def log_audit(request, action: str, target_model: str = "", target_id: str = "", metadata: dict | None = None) -> None:
    """Record an immutable audit log entry without blocking the primary request."""
    try:
        actor = request.user if getattr(request, "user", None) and request.user.is_authenticated else None
        AuditLog.objects.create(
            actor=actor,
            action=action,
            target_model=target_model,
            target_id=str(target_id),
            ip_address=get_client_ip(request) if request else None,
            metadata_json=metadata or {},
        )
    except Exception as exc:
        logger.warning("AuditLog write skipped: %s", exc)


def _matches_signature(ext: str, header: bytes) -> bool:
    """Verify file magic bytes match the declared extension."""
    if ext == ".pdf":
        return header.startswith(b"%PDF")
    if ext == ".png":
        return header.startswith(b"\x89PNG\r\n\x1a\n")
    if ext in (".jpg", ".jpeg"):
        return header.startswith(b"\xff\xd8\xff")
    if ext == ".webp":
        return len(header) >= 12 and header[:4] == b"RIFF" and header[8:12] == b"WEBP"
    if ext == ".mp4":
        return b"ftyp" in header[:16]
    if ext in (".webm", ".mkv"):
        return header.startswith(b"\x1a\x45\xdf\xa3")
    if ext in (".txt", ".md"):
        return b"\x00" not in header
    if ext == ".docx":
        return header.startswith(b"PK\x03\x04")
    return True


def validate_uploaded_file(
    uploaded_file, allowed_extensions: Iterable[str], max_mb: int | None = None
) -> tuple[bool, str]:
    """Validate file extension, size, and magic-byte signature before persisting."""
    if not uploaded_file:
        return False, "No file provided."
    ext = Path(uploaded_file.name).suffix.lower()
    if ext not in set(allowed_extensions):
        return False, f"Unsupported file type '{ext}'. Allowed: {', '.join(sorted(allowed_extensions))}"
    limit_mb = max_mb or getattr(settings, "MAX_UPLOAD_SIZE_MB", 15)
    if uploaded_file.size > limit_mb * 1024 * 1024:
        return False, f"File exceeds maximum allowed size of {limit_mb} MB."
    pos = uploaded_file.tell() if hasattr(uploaded_file, "tell") else 0
    header = uploaded_file.read(32)
    if hasattr(uploaded_file, "seek"):
        uploaded_file.seek(pos)
    if not _matches_signature(ext, header):
        return False, f"File content does not match declared type '{ext}'."
    return True, ""


def is_rate_limited(cache_key: str, limit: int = 30, window_seconds: int = 60) -> bool:
    """Atomically increment a fixed-window rate-limit counter; return True if limit exceeded."""
    if cache.add(cache_key, 1, timeout=window_seconds):
        return 1 > limit
    try:
        new_count = cache.incr(cache_key)
    except Exception:
        if cache.add(cache_key, 1, timeout=window_seconds):
            return 1 > limit
        new_count = cache.get(cache_key, 0) + 1
        cache.set(cache_key, new_count, timeout=window_seconds)
    return new_count > limit


def rate_limit(key_prefix: str, limit: int = 30, window_seconds: int = 60):
    """Simple IP-based rate limiter backed by Django cache."""

    def decorator(view_func):
        @wraps(view_func)
        def wrapper(request, *args, **kwargs):
            ip = get_client_ip(request) or "unknown"
            if is_rate_limited(f"rl:{key_prefix}:{ip}", limit=limit, window_seconds=window_seconds):
                return HttpResponse("Too many requests. Please slow down.", status=429)
            return view_func(request, *args, **kwargs)

        return wrapper

    return decorator
