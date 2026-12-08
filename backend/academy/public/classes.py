"""Public Class Schedule & ICS Calendar export views."""

from django.http import HttpResponse
from django.shortcuts import get_object_or_404, render

from academy.models import ClassSession, Faculty, Recording
from academy.shared.common import base_context
from academy.shared.services import generate_session_ics


def class_schedule(request):
    ctx = base_context(request)
    sessions = ClassSession.objects.select_related("batch__course", "faculty").prefetch_related("recording").all()

    session_date = request.GET.get("date", "").strip()
    subject = request.GET.get("subject", "").strip()
    faculty_id = request.GET.get("faculty", "").strip()
    mode = request.GET.get("mode", "").strip()

    if session_date:
        sessions = sessions.filter(session_date=session_date)
    if subject:
        sessions = sessions.filter(subject__icontains=subject)
    if faculty_id:
        sessions = sessions.filter(faculty_id=faculty_id)
    if mode:
        sessions = sessions.filter(mode=mode)

    subjects = ClassSession.objects.values_list("subject", flat=True).distinct().order_by("subject")
    recordings = Recording.objects.select_related("session__faculty", "session__batch").all()[:12]

    ctx.update(
        {
            "sessions": sessions[:30],
            "recordings": recordings,
            "subjects": subjects,
            "faculty_list": Faculty.objects.all(),
            "selected_date": session_date,
            "selected_subject": subject,
            "selected_faculty": faculty_id,
            "selected_mode": mode,
        }
    )

    if request.headers.get("HX-Request") == "true":
        return render(request, "partials/schedule_table.html", ctx)
    return render(request, "public/classes.html", ctx)


def download_session_ics(request, session_id: int):
    session = get_object_or_404(ClassSession.objects.select_related("faculty", "batch"), id=session_id)
    ics_content = generate_session_ics(session)
    response = HttpResponse(ics_content, content_type="text/calendar")
    response["Content-Disposition"] = f'attachment; filename="nxtias-class-{session.id}.ics"'
    return response
