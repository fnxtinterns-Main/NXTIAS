"""Teacher lecture notes upload view (scoped to teacher's Faculty profile)."""

from django.contrib import messages
from django.core.exceptions import ValidationError
from django.core.validators import URLValidator
from django.http import HttpResponseForbidden
from django.shortcuts import get_object_or_404, redirect, render
from django.views.decorators.http import require_http_methods

from academy.models import ClassSession
from academy.shared.common import base_context, get_teacher_faculty
from academy.shared.permissions import teacher_required
from academy.shared.security import ALLOWED_DOC_EXTENSIONS, validate_uploaded_file

_url_validator = URLValidator(schemes=["http", "https"])


@teacher_required
@require_http_methods(["GET", "POST"])
def upload_notes(request):
    fac = get_teacher_faculty(request.user)
    sessions = ClassSession.objects.filter(faculty=fac).select_related("batch__course") if fac else ClassSession.objects.none()
    if request.method == "POST":
        session = get_object_or_404(ClassSession, id=request.POST.get("session_id"))
        if not fac or session.faculty_id != fac.id:
            return HttpResponseForbidden("You can only upload notes for your own sessions.")
        notes_file = request.FILES.get("notes_file")
        notes_url = request.POST.get("notes_url", "").strip()
        if notes_file:
            ok, err = validate_uploaded_file(notes_file, ALLOWED_DOC_EXTENSIONS, max_mb=20)
            if not ok:
                messages.error(request, err)
                return redirect("teacher:notes")
            session.notes_file = notes_file
            # Never store public /media/ URL; files are served via protected student download view
            if session.notes_url.startswith("/media/"):
                session.notes_url = ""
        elif notes_url:
            try:
                _url_validator(notes_url)
            except ValidationError:
                messages.error(request, "Notes URL must be a valid http:// or https:// link.")
                return redirect("teacher:notes")
            session.notes_url = notes_url
        session.save()
        messages.success(request, f"Lecture notes updated for '{session.title}'!")
        return redirect("teacher:notes")

    ctx = base_context(request)
    ctx.update({"sessions": sessions[:25]})
    return render(request, "teacher/notes.html", ctx)
