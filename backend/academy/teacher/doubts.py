"""Teacher doubt resolution view (scoped to courses taught by this Faculty)."""

from django.contrib import messages
from django.http import HttpResponseForbidden
from django.shortcuts import get_object_or_404, redirect, render
from django.views.decorators.http import require_http_methods

from academy.models import Doubt, Notification
from academy.shared.common import base_context, get_teacher_faculty
from academy.shared.permissions import teacher_required


@teacher_required
@require_http_methods(["GET", "POST"])
def resolve_doubt(request):
    fac = get_teacher_faculty(request.user)
    if request.method == "POST":
        doubt = get_object_or_404(Doubt.objects.select_related("course"), id=request.POST.get("doubt_id"))
        if not fac or not doubt.course.faculty.filter(id=fac.id).exists():
            return HttpResponseForbidden("You can only resolve doubts for your assigned courses.")
        doubt.answer_text = request.POST.get("answer_text", "").strip()
        doubt.answered_by = request.user
        doubt.status = "Resolved"
        doubt.save()
        Notification.objects.create(
            user=doubt.user,
            title=f"Doubt Answered: {doubt.course.title}",
            message=doubt.answer_text[:180],
        )
        messages.success(request, "Doubt resolved and student notified!")
        return redirect("teacher:doubts")

    open_doubts = (
        Doubt.objects.filter(course__faculty=fac)
        .select_related("user", "course")
        .order_by("status", "-created_at")[:15]
        if fac
        else Doubt.objects.none()
    )
    ctx = base_context(request)
    ctx.update({"open_doubts": open_doubts})
    return render(request, "teacher/doubts.html", ctx)
