"""Teacher Go-Live & End-Live session views (scoped to teacher's Faculty profile)."""

from urllib.parse import urlparse

from django.conf import settings
from django.contrib import messages
from django.core.mail import EmailMessage
from django.http import HttpResponseForbidden
from django.shortcuts import get_object_or_404, redirect, render
from django.views.decorators.http import require_http_methods

from academy.models import ClassSession, Enrollment, Notification
from academy.shared.common import base_context, get_teacher_faculty
from academy.shared.permissions import teacher_required


@teacher_required
@require_http_methods(["GET", "POST"])
def go_live_session(request):
    fac = get_teacher_faculty(request.user)
    sessions = ClassSession.objects.filter(faculty=fac).select_related("batch__course") if fac else ClassSession.objects.none()
    if request.method == "POST":
        session = get_object_or_404(ClassSession, id=request.POST.get("session_id"))
        if not fac or session.faculty_id != fac.id:
            return HttpResponseForbidden("You can only manage your own class sessions.")
        live_url = request.POST.get("live_url", "https://meet.google.com/nxt-ias-live").strip()
        parsed = urlparse(live_url)
        if parsed.scheme not in ("https", "http") or not parsed.netloc:
            messages.error(request, "Live URL must be a valid https:// or http:// link.")
            return redirect("teacher:go_live")
        session.mode = "Live"
        session.is_live_now = True
        session.live_url = live_url
        session.save(update_fields=["mode", "is_live_now", "live_url"])

        enrolled_students = Enrollment.objects.filter(batch=session.batch, status="Active").select_related("user")
        notifications = []
        emails = []
        for enr in enrolled_students:
            notifications.append(
                Notification(
                    user=enr.user,
                    title=f"Live Class Started: {session.title}",
                    message=f"Join now from your Student Dashboard ({session.batch.name}).",
                )
            )
            if enr.user.email:
                emails.append(enr.user.email)
        if notifications:
            Notification.objects.bulk_create(notifications)
        if emails:
            EmailMessage(
                subject=f"Live Now: {session.title} — NXT IAS",
                body=f"Your live class '{session.title}' has started. Log in to your Student Dashboard to join.",
                from_email=settings.DEFAULT_FROM_EMAIL,
                to=[settings.DEFAULT_FROM_EMAIL],
                bcc=emails,
            ).send(fail_silently=True)

        messages.success(request, f"LIVE STARTED: '{session.title}' is now streaming to students!")
        return redirect("teacher:go_live")
    ctx = base_context(request)
    ctx.update({"sessions": sessions[:25], "live_now_sessions": sessions.filter(is_live_now=True)})
    return render(request, "teacher/go_live.html", ctx)


@teacher_required
@require_http_methods(["POST"])
def end_live_session(request):
    fac = get_teacher_faculty(request.user)
    session = get_object_or_404(ClassSession, id=request.POST.get("session_id"))
    if not fac or session.faculty_id != fac.id:
        return HttpResponseForbidden("You can only end your own live sessions.")
    session.is_live_now = False
    session.save(update_fields=["is_live_now"])
    messages.success(request, f"Live session '{session.title}' ended. You can now upload its recording.")
    return redirect("teacher:go_live")
