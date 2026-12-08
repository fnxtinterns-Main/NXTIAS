"""Public Course Detail view with JSON-LD SEO schema."""

import json

from django.shortcuts import get_object_or_404, render

from academy.models import Course
from academy.shared.common import base_context


def course_detail(request, slug: str):
    ctx = base_context(request)
    course = get_object_or_404(Course.objects.prefetch_related("batches", "faculty"), slug=slug)
    related_courses = Course.objects.filter(stage=course.stage).exclude(id=course.id)[:3]
    if related_courses.count() < 3:
        related_courses = Course.objects.exclude(id=course.id)[:3]

    schema_json = json.dumps(
        {
            "@context": "https://schema.org",
            "@type": "Course",
            "name": course.title,
            "description": course.description,
            "provider": {
                "@type": "Organization",
                "name": "NXT IAS Academy",
                "sameAs": "https://nxtias.in",
            },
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
