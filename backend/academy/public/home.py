"""Public home page view."""

from django.shortcuts import render

from academy.models import (
    CBTSubmission,
    Course,
    CurrentAffairsArticle,
    Faculty,
    PrelimsQuestion,
    TestAttempt,
    Testimonial,
)
from academy.shared.common import base_context


def home(request):
    ctx = base_context(request)
    real_cbt_count = TestAttempt.objects.count() + CBTSubmission.objects.count()
    cbt_display_count = 1500 + real_cbt_count
    ctx.update(
        {
            "featured_courses": Course.objects.filter(is_featured=True, is_published=True)
            .prefetch_related("batches")[:3],
            "total_courses_count": Course.objects.filter(is_published=True).count(),
            "mentors": Faculty.objects.all()[:4],
            "total_mentors_count": Faculty.objects.count(),
            "prelims_questions": PrelimsQuestion.objects.filter(is_public=True)[:3],
            "latest_affairs": CurrentAffairsArticle.objects.filter(is_published=True)[:3],
            "testimonials": Testimonial.objects.filter(consent_confirmed=True)[:6],
            "total_cbt": cbt_display_count,
        }
    )
    return render(request, "public/home.html", ctx)
