"""Root URL Configuration for NXT IAS."""

import os
from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.contrib.sitemaps.views import sitemap
from django.http import HttpResponse
from django.shortcuts import render
from django.urls import include, path

from academy.api.health import healthz
from academy.shared.sitemaps import CourseSitemap, CurrentAffairsSitemap, StaticViewSitemap

sitemaps = {
    "static": StaticViewSitemap,
    "courses": CourseSitemap,
    "current_affairs": CurrentAffairsSitemap,
}


def robots_txt(request):
    lines = [
        "User-agent: *",
        "Allow: /",
        "Disallow: /manage",
        "Disallow: /teacher",
        "Disallow: /student",
        f"Sitemap: {request.build_absolute_uri('/sitemap.xml')}",
    ]
    return HttpResponse("\n".join(lines), content_type="text/plain")


urlpatterns = [
    path("healthz", healthz, name="healthz"),
    path(settings.ADMIN_URL_PATH, admin.site.urls),
    path("sitemap.xml", sitemap, {"sitemaps": sitemaps}, name="django.contrib.sitemaps.views.sitemap"),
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
