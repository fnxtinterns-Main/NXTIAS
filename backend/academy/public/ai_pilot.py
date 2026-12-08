"""Public Prelims AI Pilot practice & published test preview view."""

from django.shortcuts import render

from academy.models import PrelimsQuestion, Test
from academy.shared.common import base_context


def ai_pilot(request):
    ctx = base_context(request)
    subject = request.GET.get("subject", "").strip()
    questions = PrelimsQuestion.objects.filter(is_public=True)
    if subject and subject != "All":
        questions = questions.filter(subject__icontains=subject)

    published_tests = Test.objects.filter(is_published=True)[:4]
    ctx.update({"questions": questions[:30], "selected_subject": subject, "published_tests": published_tests})
    return render(request, "public/ai_pilot.html", ctx)
