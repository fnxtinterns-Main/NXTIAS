"""Public Course Detail view with JSON-LD SEO schema."""

import json

from django.conf import settings
from django.db.models import Prefetch
from django.shortcuts import get_object_or_404, render

from academy.models import Batch, Course
from academy.shared.common import base_context


def course_detail(request, slug: str):
    ctx = base_context(request)
    course = get_object_or_404(
        Course.objects.prefetch_related(
            Prefetch("batches", queryset=Batch.objects.filter(is_active=True)),
            "faculty",
        ),
        slug=slug,
        is_published=True,
    )
    related_courses = Course.objects.filter(stage=course.stage, is_published=True).exclude(id=course.id)[:3]
    if related_courses.count() < 3:
        related_courses = Course.objects.filter(is_published=True).exclude(id=course.id)[:3]

    schema_json = json.dumps(
        {
            "@context": "https://schema.org",
            "@type": "Course",
            "name": course.title,
            "description": course.description,
            "provider": {
                "@type": "Organization",
                "name": "NXT IAS Academy",
                "sameAs": settings.CANONICAL_SITE_URL,
            },
            "url": f"{settings.CANONICAL_SITE_URL}/courses/{course.slug}",
        }
    ).replace("</", "<\\/")

    ctx.update(
        {
            "course": course,
            "batches": course.batches.all(),
            "faculty_list": course.faculty.all(),
            "related_courses": related_courses,
            "schema_json": schema_json,
        }
    )
    return render(request, "public/course_detail.html", ctx)
