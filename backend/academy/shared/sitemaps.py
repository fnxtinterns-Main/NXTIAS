"""Sitemaps for NXT IAS SEO."""

from urllib.parse import urlsplit

from django.conf import settings
from django.contrib.sitemaps import Sitemap
from django.contrib.sitemaps.views import SitemapIndexItem, sitemap as django_sitemap
from django.db.models import Max
from django.template.response import TemplateResponse
from django.urls import reverse

from academy.models import Batch, Course, CurrentAffairsArticle


SITEMAP_URL_LIMIT = 50_000


class CanonicalSitemap(Sitemap):
    protocol = "https"

    def get_domain(self, site=None):
        return urlsplit(settings.CANONICAL_SITE_URL).netloc


class StaticViewSitemap(CanonicalSitemap):
    priority = 0.8
    changefreq = "weekly"

    def items(self):
        return [
            "public:home",
            "public:course_list",
            "public:class_schedule",
            "public:current_affairs",
            "public:free_resources",
            "public:about_us",
            "public:contact_us",
            "public:ai_pilot",
            "public:privacy_policy",
            "public:terms_of_use",
            "public:refund_policy",
            "public:grievance_officer",
        ]

    def location(self, item):
        return reverse(item)


class CourseSitemap(CanonicalSitemap):
    priority = 0.9
    changefreq = "daily"

    def items(self):
        return Course.objects.filter(is_published=True).only("slug", "updated_at")

    def location(self, obj):
        return reverse("public:course_detail", args=[obj.slug])

    def lastmod(self, obj):
        return obj.updated_at

    def get_latest_lastmod(self):
        return self.items().aggregate(lastmod=Max("updated_at"))["lastmod"]


class CurrentAffairsSitemap(CanonicalSitemap):
    priority = 0.7
    changefreq = "daily"

    def items(self):
        return CurrentAffairsArticle.objects.filter(is_published=True).only("slug", "updated_at")

    def location(self, obj):
        return reverse("public:current_affairs_detail", args=[obj.slug])

    def lastmod(self, obj):
        return obj.updated_at

    def get_latest_lastmod(self):
        return self.items().aggregate(lastmod=Max("updated_at"))["lastmod"]


class BatchSitemap(CanonicalSitemap):
    priority = 0.8
    changefreq = "weekly"

    def items(self):
        return Batch.objects.filter(
            is_active=True,
            course__is_published=True,
        ).select_related("course").only("id", "updated_at", "course__slug")

    def location(self, obj):
        return reverse("public:batch_detail", args=[obj.course.slug, obj.pk])

    def lastmod(self, obj):
        return obj.updated_at

    def get_latest_lastmod(self):
        return self.items().aggregate(lastmod=Max("updated_at"))["lastmod"]


SITEMAPS = {
    "static": StaticViewSitemap,
    "courses": CourseSitemap,
    "batches": BatchSitemap,
    "current_affairs": CurrentAffairsSitemap,
}


def sitemap_xml(request):
    sitemap_instances = {name: sitemap_class() for name, sitemap_class in SITEMAPS.items()}
    total_urls = sum(sitemap.paginator.count for sitemap in sitemap_instances.values())
    if total_urls <= SITEMAP_URL_LIMIT:
        return django_sitemap(request, SITEMAPS)

    sitemap_index = []
    for section, sitemap in sitemap_instances.items():
        section_url = f"{settings.CANONICAL_SITE_URL}{reverse('sitemap_section', kwargs={'section': section})}"
        lastmod = sitemap.get_latest_lastmod()
        sitemap_index.append(SitemapIndexItem(section_url, lastmod))
        for page in range(2, sitemap.paginator.num_pages + 1):
            sitemap_index.append(SitemapIndexItem(f"{section_url}?p={page}", lastmod))

    response = TemplateResponse(
        request,
        "sitemap_index.xml",
        {"sitemaps": sitemap_index},
        content_type="application/xml",
    )
    response.headers["X-Robots-Tag"] = "noindex, nofollow"
    return response


def sitemap_section(request, section):
    return django_sitemap(request, SITEMAPS, section=section)
