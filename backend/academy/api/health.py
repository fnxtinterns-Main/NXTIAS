"""Healthcheck endpoint (/healthz/) verifying PostgreSQL/DB and Redis/Cache connectivity."""

from django.core.cache import cache
from django.db import connection
from django.http import JsonResponse


def healthz(request):
    status = {"status": "ok", "db": "ok", "cache": "ok"}
    http_code = 200

    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
            cursor.fetchone()
    except Exception as exc:
        status["db"] = f"error: {type(exc).__name__}"
        status["status"] = "degraded"
        http_code = 503

    try:
        cache.set("nxtias_healthz", "1", timeout=10)
        if cache.get("nxtias_healthz") != "1":
            raise RuntimeError("cache read mismatch")
    except Exception as exc:
        status["cache"] = f"error: {type(exc).__name__}"
        status["status"] = "degraded"
        http_code = 503

    return JsonResponse(status, status=http_code)
