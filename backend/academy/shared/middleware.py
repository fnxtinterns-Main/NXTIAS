"""Middleware to strip trailing slashes on GET/HEAD requests for clean slashless URLs."""

from django.conf import settings
from django.http import HttpResponsePermanentRedirect


class RemoveTrailingSlashMiddleware:
    """Redirect GET/HEAD requests with a trailing slash (except root/admin/static/media) to the slashless URL."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        path = request.path
        admin_prefix = "/" + getattr(settings, "ADMIN_URL_PATH", "admin/").lstrip("/")
        excluded_prefixes = (admin_prefix, "/static/", "/media/")
        if (
            request.method in ("GET", "HEAD")
            and path != "/"
            and path.endswith("/")
            and not path.startswith(excluded_prefixes)
        ):
            target = path.rstrip("/") or "/"
            qs = request.META.get("QUERY_STRING", "")
            if qs:
                target = f"{target}?{qs}"
            return HttpResponsePermanentRedirect(target)
        return self.get_response(request)
