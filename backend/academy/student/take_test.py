"""CBT Test attempt & submission view."""

from django.http import HttpResponseForbidden
from django.shortcuts import get_object_or_404, redirect, render
from django.utils import timezone

from academy.models import Enrollment, Test, TestAttempt
from academy.shared.common import base_context
from academy.shared.permissions import student_required
from academy.shared.security import log_audit
from academy.shared.services import score_cbt_attempt


@student_required
def take_test(request, test_id: int):
    ctx = base_context(request)
    test_obj = get_object_or_404(Test, id=test_id, is_published=True)
    if ctx.get("user_role") not in {"teacher", "admin"}:
        if test_obj.course_id:
            enrolled = Enrollment.objects.filter(
                user=request.user, course_id=test_obj.course_id, status="Active"
            ).exists()
        else:
            enrolled = Enrollment.objects.filter(user=request.user, status="Active").exists()
        if not enrolled:
            return HttpResponseForbidden("Active course enrollment is required to take this CBT test.")
    test_questions = test_obj.test_questions.select_related("question").all()

    if request.method == "POST":
        attempt = TestAttempt.objects.create(user=request.user, test=test_obj, submitted_at=timezone.now())
        score_cbt_attempt(attempt, request.POST)
        log_audit(request, "CBT_TEST_SUBMITTED", "TestAttempt", attempt.id, {"score": str(attempt.score)})
        return redirect(f"/student/tests/attempt/{attempt.id}")

    ctx.update({"test_obj": test_obj, "test_questions": test_questions})
    return render(request, "student/take_test.html", ctx)
