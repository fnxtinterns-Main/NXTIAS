"""Published CBT Tests list view."""

from django.shortcuts import render

from academy.models import Enrollment, Test
from academy.shared.common import base_context
from academy.shared.permissions import student_required


@student_required
def test_list(request):
    ctx = base_context(request)
    tests = list(Test.objects.filter(is_published=True).prefetch_related("test_questions"))
    enrolled_course_ids = set(
        Enrollment.objects.filter(user=request.user, status="Active").values_list("course_id", flat=True)
    )
    has_any = bool(enrolled_course_ids) or ctx.get("user_role") in {"teacher", "admin"}
    for t in tests:
        if t.course_id:
            t.is_unlocked = (t.course_id in enrolled_course_ids) or ctx.get("user_role") in {"teacher", "admin"}
        else:
            t.is_unlocked = has_any
    ctx.update({"tests": tests})
    return render(request, "student/tests_list.html", ctx)
