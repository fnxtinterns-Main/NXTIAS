"""Teacher Mains & Essay review view (scoped to teacher's Faculty profile)."""

from django.contrib import messages
from django.db.models import Q
from django.http import HttpResponseForbidden
from django.shortcuts import get_object_or_404, redirect, render
from django.views.decorators.http import require_http_methods

from academy.models import EssaySubmission, MentorFeedback
from academy.shared.common import base_context, get_teacher_faculty
from academy.shared.permissions import teacher_required
from academy.shared.security import validate_uploaded_file


@teacher_required
@require_http_methods(["GET", "POST"])
def review_essay(request):
    fac = get_teacher_faculty(request.user)
    if request.method == "POST":
        sub = get_object_or_404(EssaySubmission, id=request.POST.get("submission_id"))
        is_assigned = fac and (
            sub.mentor_name == fac.name or sub.feedback_entries.filter(mentor=request.user).exists()
        )
        if not is_assigned:
            return HttpResponseForbidden("You can only review Mains submissions assigned to you.")
        checked_pdf = request.FILES.get("checked_pdf")
        if checked_pdf:
            ok, err = validate_uploaded_file(checked_pdf, {".pdf"}, max_mb=15)
            if not ok:
                messages.error(request, err)
                return redirect("teacher:mains_review")
            sub.checked_pdf = checked_pdf
        sub.mentor_notes = request.POST.get("mentor_notes", sub.mentor_notes).strip()
        mentor_score = request.POST.get("mentor_score", "").strip()
        if mentor_score:
            report = dict(sub.ai_report_json or {})
            report["mentorScore"] = mentor_score
            sub.ai_report_json = report
        sub.status = "Review Completed"
        sub.save(update_fields=["mentor_notes", "ai_report_json", "status", "checked_pdf"])
        MentorFeedback.objects.create(submission=sub, mentor=request.user, comments=sub.mentor_notes)
        messages.success(request, f"Mains review completed for '{sub.topic[:35]}'.")
        return redirect("teacher:mains_review")

    essays = (
        EssaySubmission.objects.filter(Q(mentor_name=fac.name) | Q(feedback_entries__mentor=request.user))
        .distinct()
        .order_by("-created_at")[:10]
        if fac
        else EssaySubmission.objects.none()
    )
    ctx = base_context(request)
    ctx.update({"essays": essays})
    return render(request, "teacher/mains_review.html", ctx)
