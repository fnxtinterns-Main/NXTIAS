"""Admin course creation & list view."""

from datetime import date, timedelta
import uuid

from django.contrib import messages
from django.shortcuts import get_object_or_404, redirect, render
from django.utils.text import slugify
from django.views.decorators.http import require_http_methods

from academy.models import Batch, Course
from academy.shared.common import base_context
from academy.shared.permissions import admin_required
from academy.shared.security import ALLOWED_IMAGE_EXTENSIONS, log_audit, validate_uploaded_file


@admin_required
@require_http_methods(["GET", "POST"])
def create_course(request):
    if request.method == "POST":
        action = request.POST.get("action", "create_course").strip()
        if action == "delete_course":
            course_id = request.POST.get("course_id", "").strip()
            if course_id.isdigit():
                course = get_object_or_404(Course, id=int(course_id))
                course_title = course.title
                deleted_id = str(course.id)
                course.delete()
                log_audit(request, "COURSE_DELETED", "Course", deleted_id, {"title": course_title})
                messages.success(request, f"Course '{course_title}' deleted.")
            return redirect("manage:create_course")

        if action == "edit_course":
            course_id = (request.POST.get("course_id") or "").strip()
            if course_id.isdigit():
                course = get_object_or_404(Course, id=int(course_id))
                new_title = (request.POST.get("title") or "").strip()
                if new_title:
                    course.title = new_title
                try:
                    course.fee = max(0, int(request.POST.get("fee", course.fee) or course.fee))
                except (TypeError, ValueError):
                    pass
                course.duration = (request.POST.get("duration") or course.duration).strip()
                course.stage = request.POST.get("stage", course.stage)
                course.mode = request.POST.get("mode", course.mode)
                course.medium = request.POST.get("medium", course.medium)
                course.is_featured = request.POST.get("is_featured") == "on"
                course.is_published = request.POST.get(
                    "is_published", "on" if course.is_published else "off"
                ) == "on"
                poster = request.FILES.get("poster")
                if poster:
                    ok, err = validate_uploaded_file(poster, ALLOWED_IMAGE_EXTENSIONS, max_mb=20)
                    if not ok:
                        messages.error(request, err)
                        return redirect("manage:create_course")
                    course.poster = poster
                course.save()
                log_audit(request, "COURSE_UPDATED", "Course", course.id, {"title": course.title})
                messages.success(request, f"Course '{course.title}' updated!")
            return redirect("manage:create_course")

        title = request.POST.get("title", "").strip()
        if title:
            poster = request.FILES.get("poster")
            if poster:
                ok, err = validate_uploaded_file(poster, ALLOWED_IMAGE_EXTENSIONS, max_mb=20)
                if not ok:
                    messages.error(request, err)
                    return redirect("manage:create_course")
            base_slug = slugify(title) or f"course-{uuid.uuid4().hex[:6]}"
            slug = (
                base_slug
                if not Course.objects.filter(slug=base_slug).exists()
                else f"{base_slug}-{uuid.uuid4().hex[:4]}"
            )
            try:
                fee = max(0, int(request.POST.get("fee", 15000) or 15000))
            except (TypeError, ValueError):
                fee = 15000
            course = Course.objects.create(
                slug=slug,
                title=title,
                stage=request.POST.get("stage", "Foundation"),
                mode=request.POST.get("mode", "Online"),
                medium=request.POST.get("medium", "English"),
                duration=request.POST.get("duration", "6 Months"),
                fee=fee,
                description=request.POST.get("description", "Structured UPSC CSE batch.").strip(),
                poster=poster,
                is_featured=request.POST.get("is_featured") == "on",
                is_published=request.POST.get("is_published", "on") == "on",
            )
            Batch.objects.create(
                course=course,
                name="Batch 01",
                start_date=date.today() + timedelta(days=7),
                timing="08:00 AM - 10:30 AM IST",
                mode=course.mode,
                seats_total=120,
                seats_filled=0,
            )
            log_audit(request, "COURSE_CREATED", "Course", course.id)
            messages.success(request, f"Course '{title}' created!")
        return redirect("manage:create_course")

    ctx = base_context(request)
    ctx.update({"courses": Course.objects.prefetch_related("batches").all()})
    return render(request, "admin_panel/courses.html", ctx)
