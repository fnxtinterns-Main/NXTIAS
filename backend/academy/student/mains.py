"""Student Mains Evaluation page (inside student portal layout)."""

from django.contrib.auth.decorators import login_required
from django.http import Http404, HttpResponseForbidden
from django.shortcuts import get_object_or_404, render

from academy.models import EssaySubmission
from academy.public.mains import handle_essay_submission
from academy.shared.common import base_context, is_teacher
from academy.shared.permissions import student_required
from academy.student.dashboard import _serve_protected_media


@student_required
def student_mains(request):
    ctx = base_context(request)
    latest_submission = None

    if request.method == "POST":
        latest_submission, err_resp = handle_essay_submission(request, "student:mains")
        if err_resp is not None:
            return err_resp

    history = EssaySubmission.objects.filter(user=request.user).order_by("-created_at")[:5]
    if latest_submission is None and history:
        latest_submission = history[0]

    ctx.update({"submission": latest_submission, "submission_history": history})
    return render(request, "student/mains.html", ctx)


@student_required
def student_essay_status(request, submission_id: int):
    sub = get_object_or_404(EssaySubmission, id=submission_id)
    if sub.user_id != request.user.id:
        return HttpResponseForbidden("Access denied.")
    return render(request, "partials/essay_report.html", {"submission": sub})


@student_required
def download_checked_pdf(request, submission_id: int):
    """Serve mentor-annotated checked answer copy PDF only to submission owner or faculty/admin."""
    sub = get_object_or_404(EssaySubmission, id=submission_id)
    if sub.user_id != request.user.id and not (request.user.is_staff or is_teacher(request.user)):
        return HttpResponseForbidden("Access denied.")
    if not sub.checked_pdf:
        raise Http404("Checked answer PDF not available.")
    return _serve_protected_media(sub.checked_pdf, as_attachment=True)


@login_required(login_url="/login")
def download_answer_file(request, submission_id: int):
    """Serve student-uploaded answer sheet only to submission owner or faculty/admin."""
    sub = get_object_or_404(EssaySubmission, id=submission_id)
    if sub.user_id != request.user.id and not (request.user.is_staff or is_teacher(request.user)):
        return HttpResponseForbidden("Access denied.")
    if not sub.answer_file:
        raise Http404("Uploaded answer file not available.")
    return _serve_protected_media(sub.answer_file, as_attachment=True)
