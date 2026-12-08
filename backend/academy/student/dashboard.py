"""Student dashboard, protected lecture notes, and per-user recording progress views."""

from datetime import timedelta
import json
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from django.conf import settings
from django.contrib import messages
from django.db.models import Count, Q
from django.http import FileResponse, Http404, HttpResponse, HttpResponseBadRequest, HttpResponseForbidden, JsonResponse
from django.shortcuts import get_object_or_404, redirect, render
from django.utils import timezone
from django.views.decorators.http import require_POST

from academy.models import (
    Attendance,
    ClassSession,
    Doubt,
    Enrollment,
    Notification,
    Payment,
    Recording,
    RecordingProgress,
    TestAttempt,
)
from academy.shared.common import base_context
from academy.shared.permissions import student_required


@student_required
def my_classes_dashboard(request):
    ctx = base_context(request)
    enrollments = Enrollment.objects.filter(user=request.user, status="Active").select_related("course", "batch")
    batch_ids = [e.batch_id for e in enrollments]

    today_local = timezone.localdate()
    upcoming_sessions = ClassSession.objects.filter(
        batch_id__in=batch_ids,
        session_date__gte=today_local,
    ).select_related("faculty", "batch")[:10]

    recordings = list(Recording.objects.filter(session__batch_id__in=batch_ids).select_related("session")[:10])
    progress_map = {
        rp.recording_id: rp
        for rp in RecordingProgress.objects.filter(user=request.user, recording_id__in=[r.id for r in recordings])
    }
    for rec in recordings:
        rp = progress_map.get(rec.id)
        rec.my_progress_percent = rp.progress_percent if rp else 0
        rec.my_completed = rp.completed if rp else False

    attendance_records = Attendance.objects.filter(user=request.user).select_related("session")[:10]

    att_stats = Attendance.objects.filter(user=request.user).aggregate(
        total=Count("id"),
        present=Count("id", filter=Q(status="Present")),
    )
    total_att = att_stats["total"] or 0
    present_att = att_stats["present"] or 0
    attendance_pct = round((present_att / total_att) * 100) if total_att else 100
    recordings_watched_pct = (
        round(sum(r.my_progress_percent for r in recordings) / len(recordings)) if recordings else 0
    )

    # Study streak: consecutive IST days with attendance, CBT attempt, or recording progress
    active_dates = set(
        Attendance.objects.filter(user=request.user, status="Present").values_list("session__session_date", flat=True)
    )
    for dt in TestAttempt.objects.filter(user=request.user).values_list("submitted_at", flat=True):
        if dt:
            active_dates.add(timezone.localtime(dt).date())
    for dt in RecordingProgress.objects.filter(user=request.user, watched_seconds__gt=0).values_list(
        "updated_at", flat=True
    ):
        if dt:
            active_dates.add(timezone.localtime(dt).date())
    study_streak = 0
    cursor = today_local
    if cursor not in active_dates:
        cursor = cursor - timedelta(days=1)
    while cursor in active_dates:
        study_streak += 1
        cursor -= timedelta(days=1)

    today_sessions_count = sum(1 for s in upcoming_sessions if s.session_date == today_local)
    if today_sessions_count:
        todays_target = f"Attend {today_sessions_count} live session(s) today & review notes"
    elif recordings:
        todays_target = "Watch 1 recorded lecture & attempt 1 Prelims CBT"
    else:
        todays_target = "Complete 1 Prelims CBT & revise Daily Current Affairs"

    payments = (
        Payment.objects.filter(enrollment__user=request.user)
        .select_related("enrollment__course")
        .order_by("-created_at")[:6]
    )
    test_attempts = list(TestAttempt.objects.filter(user=request.user).select_related("test")[:6])
    chart_attempts = list(reversed(test_attempts))
    chart_labels_json = json.dumps([a.test.title[:16] for a in chart_attempts])
    chart_values_json = json.dumps([float(a.score) for a in chart_attempts])
    notifications = Notification.objects.filter(user=request.user)[:5]
    doubts = Doubt.objects.filter(user=request.user).select_related("course")[:5]

    ctx.update(
        {
            "enrollments": enrollments,
            "upcoming_sessions": upcoming_sessions,
            "recordings": recordings,
            "attendance_records": attendance_records,
            "attendance_pct": attendance_pct,
            "recordings_watched_pct": recordings_watched_pct,
            "study_streak": study_streak,
            "todays_target": todays_target,
            "payments": payments,
            "test_attempts": test_attempts,
            "chart_labels_json": chart_labels_json,
            "chart_values_json": chart_values_json,
            "notifications": notifications,
            "doubts": doubts,
        }
    )
    return render(request, "student/dashboard.html", ctx)


def build_live_embed_url(raw_url: str) -> tuple[str | None, str]:
    """Normalize Cloudflare Stream, Vimeo Live, or YouTube URLs into an iframe embed URL."""
    url = (raw_url or "").strip()
    if not url:
        return None, ""
    parsed = urlparse(url)
    host = (parsed.hostname or "").lower()
    path = (parsed.path or "").strip("/")

    if host.endswith("cloudflarestream.com") or host.endswith("videodelivery.net"):
        video_id = path.split("/")[0] if path else ""
        if video_id:
            if host.endswith("cloudflarestream.com") and "customer-" in host:
                return f"https://{host}/{video_id}/iframe", "Cloudflare Stream"
            return f"https://iframe.videodelivery.net/{video_id}", "Cloudflare Stream"

    if host in {"vimeo.com", "www.vimeo.com", "player.vimeo.com"}:
        parts = [p for p in path.split("/") if p]
        if len(parts) >= 2 and parts[0] == "event" and parts[1].isdigit():
            return f"https://vimeo.com/event/{parts[1]}/embed", "Vimeo Live"
        video_id = parts[-1] if parts and parts[-1].isdigit() else (parts[0] if parts else "")
        if video_id:
            return f"https://player.vimeo.com/video/{video_id}", "Vimeo Live"

    if host in {"youtube.com", "www.youtube.com", "youtu.be", "www.youtube-nocookie.com"}:
        vid = ""
        if host == "youtu.be":
            vid = path.split("/")[0]
        elif path.startswith("watch"):
            vid = parse_qs(parsed.query).get("v", [""])[0]
        elif path.startswith(("live/", "embed/")):
            vid = path.split("/")[1] if "/" in path else ""
        if vid:
            return f"https://www.youtube-nocookie.com/embed/{vid}?rel=0&modestbranding=1", "YouTube Live"

    return None, "external"


@student_required
def join_live_session(request, session_id: int):
    """Auto-mark student Present only while live, and open In-App Live Classroom or external Meet."""
    session = get_object_or_404(ClassSession.objects.select_related("batch__course", "faculty"), id=session_id)
    enrolled = Enrollment.objects.filter(user=request.user, batch=session.batch, status="Active").exists()
    if not enrolled:
        return HttpResponseForbidden("Active batch enrollment is required to join this live class.")
    if not session.is_live_now:
        messages.info(request, "This class is not live right now.")
        return redirect("/student/dashboard")
    Attendance.objects.update_or_create(
        session=session,
        user=request.user,
        defaults={"status": "Present"},
    )
    embed_url, provider = build_live_embed_url(session.live_url)
    if embed_url:
        ctx = base_context(request)
        ctx.update(
            {
                "session": session,
                "embed_url": embed_url,
                "provider": provider,
            }
        )
        return render(request, "student/live_class.html", ctx)
    return redirect(session.live_url or "/student/dashboard")


def _serve_protected_media(file_field, as_attachment: bool = False) -> HttpResponse:
    """Serve protected media via FileResponse in DEBUG or Nginx X-Accel-Redirect in production."""
    if settings.DEBUG:
        return FileResponse(file_field.open("rb"), as_attachment=as_attachment)
    resp = HttpResponse()
    resp["X-Accel-Redirect"] = f"/protected-media/{file_field.name}"
    if as_attachment:
        filename = Path(file_field.name).name
        resp["Content-Disposition"] = f'attachment; filename="{filename}"'
    resp["Content-Type"] = ""
    return resp


@student_required
def download_session_notes(request, session_id: int):
    session = get_object_or_404(ClassSession.objects.select_related("batch"), id=session_id)
    enrolled = Enrollment.objects.filter(user=request.user, batch=session.batch, status="Active").exists()
    if not enrolled:
        return HttpResponseForbidden("Active batch enrollment is required to download lecture notes.")
    if session.notes_file:
        return _serve_protected_media(session.notes_file, as_attachment=True)
    if session.notes_url and session.notes_url.startswith(("http://", "https://")):
        return redirect(session.notes_url)
    return redirect("/classes")


@student_required
def stream_recording_video(request, recording_id: int):
    """Serve paid class recording video only to actively enrolled students."""
    recording = get_object_or_404(Recording.objects.select_related("session__batch"), id=recording_id)
    enrolled = Enrollment.objects.filter(user=request.user, batch=recording.session.batch, status="Active").exists()
    if not enrolled:
        return HttpResponseForbidden("Active batch enrollment is required to access this recording.")
    if recording.video_file:
        return _serve_protected_media(recording.video_file, as_attachment=False)
    if recording.video_url:
        return redirect(recording.video_url)
    raise Http404("Recording media not found.")


@student_required
def watch_recording(request, recording_id: int):
    """In-App Recorded Lecture Player with resume position and 15s auto-progress sync."""
    recording = get_object_or_404(
        Recording.objects.select_related("session__batch__course", "session__faculty"),
        id=recording_id,
    )
    enrolled = Enrollment.objects.filter(user=request.user, batch=recording.session.batch, status="Active").exists()
    if not enrolled:
        return HttpResponseForbidden("Active batch enrollment is required to watch this recording.")
    rp = RecordingProgress.objects.filter(user=request.user, recording=recording).first()
    embed_url, provider = build_live_embed_url(recording.video_url) if not recording.video_file else (None, "Local")
    ctx = base_context(request)
    ctx.update(
        {
            "recording": recording,
            "watched_seconds": rp.watched_seconds if rp else 0,
            "progress_percent": rp.progress_percent if rp else 0,
            "embed_url": embed_url,
            "provider": provider,
        }
    )
    return render(request, "student/watch_recording.html", ctx)


@student_required
@require_POST
def update_recording_progress(request, recording_id: int):
    recording = get_object_or_404(Recording.objects.select_related("session__batch__course"), id=recording_id)
    enrolled = Enrollment.objects.filter(
        user=request.user,
        batch=recording.session.batch,
        status="Active",
    ).exists()
    if not enrolled:
        return HttpResponseForbidden("Active batch enrollment is required to track recording progress.")

    max_seconds = max(60, recording.duration_minutes * 60)
    rp, _ = RecordingProgress.objects.get_or_create(user=request.user, recording=recording)
    if "watched_seconds" in request.POST:
        try:
            secs = int(request.POST["watched_seconds"])
        except (TypeError, ValueError):
            return HttpResponseBadRequest("Invalid watched_seconds value.")
        rp.watched_seconds = max(0, min(max_seconds, secs))
    else:
        raw_minutes = request.POST.get("minutes", "15")
        try:
            added_minutes = int(raw_minutes)
        except (TypeError, ValueError):
            return HttpResponseBadRequest("Invalid minutes value.")
        added_minutes = max(1, min(60, added_minutes))
        rp.watched_seconds = min(max_seconds, rp.watched_seconds + added_minutes * 60)
    rp.completed = rp.progress_percent >= 90
    rp.save(update_fields=["watched_seconds", "completed"])

    recording.my_progress_percent = rp.progress_percent
    recording.my_completed = rp.completed

    if request.headers.get("HX-Request") == "true":
        return render(request, "partials/recording_card.html", {"rec": recording})
    return JsonResponse(
        {
            "success": True,
            "progress": rp.progress_percent,
            "progress_percent": rp.progress_percent,
            "completed": rp.completed,
        }
    )
