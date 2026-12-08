"""Teacher attendance marking view (scoped to teacher's Faculty profile)."""

from django.contrib import messages
from django.contrib.auth.models import User
from django.http import HttpResponseForbidden
from django.shortcuts import get_object_or_404, redirect, render
from django.views.decorators.http import require_http_methods

from academy.models import Attendance, ClassSession, Enrollment
from academy.shared.common import base_context, get_teacher_faculty
from academy.shared.permissions import teacher_required


@teacher_required
@require_http_methods(["GET", "POST"])
def mark_attendance(request):
    fac = get_teacher_faculty(request.user)
    sessions = ClassSession.objects.filter(faculty=fac).select_related("batch__course") if fac else ClassSession.objects.none()
    if request.method == "POST":
        session = get_object_or_404(ClassSession, id=request.POST.get("session_id"))
        if not fac or session.faculty_id != fac.id:
            return HttpResponseForbidden("You can only mark attendance for your own sessions.")
        student = get_object_or_404(User, id=request.POST.get("user_id"))
        if not Enrollment.objects.filter(user=student, batch=session.batch, status="Active").exists():
            return HttpResponseForbidden("Student is not actively enrolled in this batch.")
        status = (request.POST.get("status", "Present") or "").strip()
        if status not in {"Present", "Absent"}:
            messages.error(request, "Attendance status must be Present or Absent.")
            return redirect("teacher:attendance")
        Attendance.objects.update_or_create(user=student, session=session, defaults={"status": status})
        messages.success(request, f"Attendance marked {status} for {student.first_name or student.username}.")
        return redirect("teacher:attendance")

    ctx = base_context(request)
    batch_ids = list(sessions.values_list("batch_id", flat=True).distinct())
    students = (
        User.objects.filter(enrollments__batch_id__in=batch_ids, enrollments__status="Active")
        .distinct()
        .order_by("first_name", "username")[:50]
        if batch_ids
        else User.objects.none()
    )
    if not students.exists():
        students = User.objects.filter(is_staff=False).exclude(groups__name="Faculty")[:20]
    ctx.update({"sessions": sessions[:25], "students": students})
    return render(request, "teacher/attendance.html", ctx)
