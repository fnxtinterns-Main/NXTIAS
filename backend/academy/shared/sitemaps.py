"""Sitemaps for NXT IAS SEO."""

from django.contrib.sitemaps import Sitemap
from django.urls import reverse

from academy.models import Course, CurrentAffairsArticle


class StaticViewSitemap(Sitemap):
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
        ]

    def location(self, item):
        return reverse(item)


class CourseSitemap(Sitemap):
    priority = 0.9
    changefreq = "daily"

    def items(self):
        return Course.objects.all()

    def location(self, obj):
        return reverse("public:course_detail", args=[obj.slug])


class CurrentAffairsSitemap(Sitemap):
    priority = 0.7
    changefreq = "daily"

    def items(self):
        return CurrentAffairsArticle.objects.filter(is_published=True)

    def location(self, obj):
        return "/current-affairs"
