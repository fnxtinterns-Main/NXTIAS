"""Mains Answer Evaluation views with shared daily-limit helper and background ThreadPool worker."""

from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta

from django.contrib import messages
from django.db import close_old_connections
from django.http import HttpResponseForbidden
from django.shortcuts import get_object_or_404, redirect, render
from django.utils import timezone

from academy.models import EssaySubmission, Faculty
from academy.shared.common import base_context, is_teacher
from academy.shared.permissions import role_required, student_required
from academy.shared.security import ALLOWED_IMAGE_EXTENSIONS, validate_uploaded_file
from academy.shared.services import evaluate_essay_rubric

# shortcut: in-process 2-thread pool per Gunicorn worker; in-flight jobs lost on restart are marked Failed after 3 min by _expire_stale_pending; move to Celery/RQ if Mains volume grows.
_ESSAY_EXECUTOR = ThreadPoolExecutor(max_workers=2, thread_name_prefix="essay-eval")


def _run_async_essay_eval(submission_id: int, essay_text: str, topic: str, paper_type: str) -> None:
    """Background worker to evaluate essay with Gemini without blocking HTTP request."""
    close_old_connections()
    try:
        sub = EssaySubmission.objects.get(id=submission_id)
        report = evaluate_essay_rubric(topic=topic, paper_type=paper_type, essay_text=essay_text)
        if report:
            sub.ai_report_json = report
            sub.status = "Awaiting mentor review"
        else:
            sub.ai_report_json = {}
            sub.status = "Failed"
        sub.save(update_fields=["ai_report_json", "status"])
    finally:
        close_old_connections()


def _expire_stale_pending(user) -> None:
    """Mark in-flight Pending evaluations older than 3 minutes as Failed (e.g. after worker restart)."""
    cutoff = timezone.now() - timedelta(minutes=3)
    EssaySubmission.objects.filter(user=user, status="Pending", created_at__lt=cutoff).update(status="Failed")


def handle_essay_submission(request, redirect_target: str):
    """Shared Mains essay submission handler: counts only non-Failed evaluations toward 3/day limit."""
    _expire_stale_pending(request.user)
    used_today = (
        EssaySubmission.objects.filter(user=request.user, created_at__date=timezone.localdate())
        .exclude(status="Failed")
        .count()
    )
    if used_today >= 3:
        messages.error(request, "Daily evaluation limit (3/day) reached. Please try again tomorrow.")
        return None, redirect(redirect_target)

    answer_file = request.FILES.get("answer_file")
    if answer_file:
        ok, err = validate_uploaded_file(answer_file, ALLOWED_IMAGE_EXTENSIONS | {".pdf"}, max_mb=10)
        if not ok:
            messages.error(request, err)
            return None, redirect(redirect_target)

    topic = request.POST.get("topic", "Digital Public Infrastructure (DPI) & Inclusive Governance").strip()
    paper_type = request.POST.get("paper_type", "GS-2").strip()
    student_name = request.POST.get("student_name", request.user.first_name or request.user.username).strip()
    essay_text = request.POST.get("essay_text", "").strip()

    submission = EssaySubmission.objects.create(
        user=request.user,
        topic=topic,
        paper_type=paper_type,
        student_name=student_name,
        word_count=len(essay_text.split()) if essay_text else 0,
        transcription=essay_text or "(Uploaded answer sheet pending review)",
        answer_file=answer_file,
        ai_report_json={},
        mentor_notes="",
        status="Pending",
    )
    _ESSAY_EXECUTOR.submit(_run_async_essay_eval, submission.id, essay_text, topic, paper_type)
    return submission, None


@student_required
def human_intervention(request):
    ctx = base_context(request)
    latest_submission = None

    if request.method == "POST":
        latest_submission, err_resp = handle_essay_submission(request, "/human-intervention")
        if err_resp is not None:
            return err_resp

    history = EssaySubmission.objects.filter(user=request.user).order_by("-created_at")[:5]
    if latest_submission is None and history:
        latest_submission = history[0]

    ctx.update(
        {
            "submission": latest_submission,
            "submission_history": history,
            "mentors": Faculty.objects.all()[:4],
        }
    )
    return render(request, "public/human_intervention.html", ctx)


@role_required("student", "teacher", "admin")
def essay_status_partial(request, submission_id: int):
    sub = get_object_or_404(EssaySubmission, id=submission_id)
    if sub.user_id != request.user.id and not (request.user.is_staff or is_teacher(request.user)):
        return HttpResponseForbidden("Access denied.")
    if sub.status == "Pending" and sub.created_at < timezone.now() - timedelta(minutes=3):
        sub.status = "Failed"
        sub.save(update_fields=["status"])
    return render(request, "partials/essay_report.html", {"submission": sub})
