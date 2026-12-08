"""Teacher class recording upload view (scoped to teacher's Faculty profile)."""

from urllib.parse import urlparse

from django.conf import settings
from django.contrib import messages
from django.http import HttpResponseForbidden
from django.shortcuts import get_object_or_404, redirect, render
from django.views.decorators.http import require_http_methods

from academy.models import ClassSession, Recording
from academy.shared.common import base_context, get_teacher_faculty
from academy.shared.permissions import teacher_required
from academy.shared.security import ALLOWED_VIDEO_EXTENSIONS, validate_uploaded_file

ALLOWED_VIDEO_HOSTS = {
    "youtube.com",
    "www.youtube.com",
    "youtu.be",
    "vimeo.com",
    "player.vimeo.com",
    "drive.google.com",
}


def _is_valid_video_url(url: str) -> bool:
    parsed = urlparse(url)
    return parsed.scheme == "https" and (parsed.hostname or "").lower() in ALLOWED_VIDEO_HOSTS


@teacher_required
@require_http_methods(["GET", "POST"])
def upload_recording(request):
    fac = get_teacher_faculty(request.user)
    sessions = ClassSession.objects.filter(faculty=fac).select_related("batch__course") if fac else ClassSession.objects.none()
    if request.method == "POST":
        session = get_object_or_404(ClassSession, id=request.POST.get("session_id"))
        if not fac or session.faculty_id != fac.id:
            return HttpResponseForbidden("You can only upload recordings for your own sessions.")
        video_url = request.POST.get("video_url", "").strip()
        duration = int(request.POST.get("duration_minutes", 120) or 120)
        video_file = request.FILES.get("video_file")
        if not video_file and not video_url:
            messages.error(request, "Please upload a video file or provide a valid HTTPS YouTube/Vimeo/Drive link.")
            return redirect("teacher:recordings")
        if video_url and not _is_valid_video_url(video_url):
            messages.error(request, "Video URL must use https:// from YouTube, Vimeo, or Google Drive.")
            return redirect("teacher:recordings")
        if video_file:
            max_vid_mb = getattr(settings, "MAX_VIDEO_UPLOAD_MB", 100) if hasattr(settings, "MAX_VIDEO_UPLOAD_MB") else 100
            ok, err = validate_uploaded_file(video_file, ALLOWED_VIDEO_EXTENSIONS, max_mb=max_vid_mb)
            if not ok:
                messages.error(request, err)
                return redirect("teacher:recordings")

        rec, _ = Recording.objects.get_or_create(session=session)
        rec.video_url = video_url
        rec.duration_minutes = duration
        if video_file:
            rec.video_file = video_file
        rec.save()

        session.mode = "Recorded"
        session.is_live_now = False
        session.save(update_fields=["mode", "is_live_now"])
        messages.success(request, f"Recording uploaded for '{session.title}'!")
        return redirect("teacher:recordings")

    ctx = base_context(request)
    ctx.update({"sessions": sessions[:25]})
    return render(request, "teacher/recordings.html", ctx)
