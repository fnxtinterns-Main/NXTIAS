"""Admin class session scheduling view."""

from datetime import date, time

from django.contrib import messages
from django.shortcuts import redirect, render
from django.views.decorators.http import require_http_methods

from academy.models import Batch, ClassSession, Faculty, Recording
from academy.shared.common import base_context
from academy.shared.permissions import admin_required
from academy.shared.security import log_audit


@admin_required
@require_http_methods(["GET", "POST"])
def create_session(request):
    if request.method == "POST":
        batch_id = request.POST.get("batch_id")
        title = request.POST.get("title", "").strip()
        if batch_id and title:
            session = ClassSession.objects.create(
                batch_id=batch_id,
                faculty_id=request.POST.get("faculty_id") or None,
                title=title,
                subject=request.POST.get("subject", "Indian Polity"),
                session_date=request.POST.get("session_date") or date.today(),
                start_time=time(9, 0),
                end_time=time(11, 0),
                mode=request.POST.get("mode", "Live"),
            )
            Recording.objects.create(session=session, duration_minutes=120)
            log_audit(request, "SESSION_SCHEDULED", "ClassSession", session.id)
            messages.success(request, f"Class session '{title}' scheduled!")
        return redirect("manage:create_session")

    ctx = base_context(request)
    ctx.update(
        {
            "batches": Batch.objects.select_related("course").all(),
            "faculty_list": Faculty.objects.all(),
            "sessions": ClassSession.objects.select_related("batch__course", "faculty").all()[:20],
        }
    )
    return render(request, "admin_panel/sessions.html", ctx)
