"""Teacher / Faculty Control Deck summary dashboard view."""

from django.db.models import Q
from django.shortcuts import redirect, render

from academy.models import ClassSession, Doubt, EssaySubmission, Recording, Test
from academy.shared.common import base_context, get_teacher_faculty
from academy.shared.permissions import teacher_required

from .attendance import mark_attendance
from .doubts import resolve_doubt
from .go_live import end_live_session, go_live_session
from .mains_review import review_essay
from .notes import upload_notes
from .recordings import upload_recording
from .test_builder import create_test

_ACTION_MAP = {
    "go_live": go_live_session,
    "end_live": end_live_session,
    "upload_recording": upload_recording,
    "upload_notes": upload_notes,
    "mark_attendance": mark_attendance,
    "review_essay": review_essay,
    "resolve_doubt": resolve_doubt,
    "create_test": create_test,
}


@teacher_required
def teacher_dashboard(request):
    if request.method == "POST":
        handler = _ACTION_MAP.get(request.POST.get("action", ""))
        if handler:
            return handler(request)
        return redirect("teacher:dashboard")

    fac = get_teacher_faculty(request.user)
    sessions = (
        ClassSession.objects.filter(faculty=fac)
        .select_related("batch__course", "faculty")
        .prefetch_related("recording")
        if fac
        else ClassSession.objects.none()
    )
    live_now_sessions = sessions.filter(is_live_now=True)
    essays = (
        EssaySubmission.objects.filter(Q(mentor_name=fac.name) | Q(feedback_entries__mentor=request.user))
        .distinct()
        .order_by("-created_at")[:6]
        if fac
        else EssaySubmission.objects.none()
    )
    open_doubts = (
        Doubt.objects.filter(course__faculty=fac)
        .select_related("user", "course")
        .order_by("status", "-created_at")[:8]
        if fac
        else Doubt.objects.none()
    )

    ctx = base_context(request)
    ctx.update(
        {
            "faculty_profile": fac,
            "sessions": sessions[:10],
            "live_now_sessions": live_now_sessions,
            "live_count": live_now_sessions.count(),
            "recorded_count": Recording.objects.filter(session__faculty=fac).count() if fac else 0,
            "essays": essays,
            "open_doubts": open_doubts,
            "tests": Test.objects.filter(created_by=request.user)[:6],
        }
    )
    return render(request, "teacher/dashboard.html", ctx)
