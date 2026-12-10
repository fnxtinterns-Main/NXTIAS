"""Root URL Configuration for NXT IAS."""

from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.http import HttpResponse
from django.shortcuts import render
from django.urls import include, path

from academy.api.health import healthz
from academy.shared.sitemaps import sitemap_section, sitemap_xml


def robots_txt(request):
    lines = [
        "User-agent: *",
        "Allow: /",
        "Disallow: /manage",
        "Disallow: /teacher",
        "Disallow: /student",
        "Disallow: /dashboard/",
        "Disallow: /api/",
        "Disallow: /admin/",
        f"Disallow: /{settings.ADMIN_LOGIN_PATH}",
        "Disallow: /login",
        "Disallow: /logout",
        "Disallow: /password-reset",
        "Disallow: /reset/",
        "Disallow: /verify-email/",
        "Disallow: /human-intervention",
        "Disallow: /courses/*/enroll",
        "Disallow: /toggle-lang",
        "Disallow: /healthz",
        f"Sitemap: {settings.CANONICAL_SITE_URL}/sitemap.xml",
    ]
    return HttpResponse("\n".join(lines) + "\n", content_type="text/plain; charset=utf-8")


urlpatterns = [
    path("healthz", healthz, name="healthz"),
    path(settings.ADMIN_URL_PATH, admin.site.urls),
    path("sitemap.xml", sitemap_xml, name="sitemap_xml"),
    path("sitemap/<str:section>.xml", sitemap_section, name="sitemap_section"),
    path("robots.txt", robots_txt, name="robots_txt"),
    path("", include("academy.urls")),
]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)


def custom_404(request, exception):
    return render(request, "errors/404.html", status=404)


def custom_500(request):
    return render(request, "errors/500.html", status=500)


handler404 = "nxtias.urls.custom_404"
handler500 = "nxtias.urls.custom_500"
