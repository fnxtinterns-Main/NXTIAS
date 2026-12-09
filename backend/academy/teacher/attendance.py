"""Teacher attendance marking view (scoped to teacher's Faculty profile)."""

from django.contrib import messages
from django.contrib.auth.models import User
from django.http import HttpResponseForbidden
from django.shortcuts import get_object_or_404, redirect, render
from django.views.decorators.http import require_http_methods

from academy.models import Attendance, ClassSession, Enrollment
from academy.shared.common import base_context, get_teacher_faculty
from academy.shared.permissions import teacher_required


def _bulk_upsert_attendance(session: ClassSession, status_by_uid: dict[int, str]) -> int:
    """Insert or update Attendance rows in bulk (3 queries max instead of 2*N)."""
    if not status_by_uid:
        return 0
    existing = {
        a.user_id: a
        for a in Attendance.objects.filter(session=session, user_id__in=status_by_uid.keys())
    }
    to_create = []
    to_update = []
    for uid, st in status_by_uid.items():
        if uid in existing:
            if existing[uid].status != st:
                existing[uid].status = st
                to_update.append(existing[uid])
        else:
            to_create.append(Attendance(user_id=uid, session=session, status=st))
    if to_create:
        Attendance.objects.bulk_create(to_create)
    if to_update:
        Attendance.objects.bulk_update(to_update, ["status"])
    return len(status_by_uid)


@teacher_required
@require_http_methods(["GET", "POST"])
def mark_attendance(request):
    fac = get_teacher_faculty(request.user)
    sessions = ClassSession.objects.filter(faculty=fac).select_related("batch__course") if fac else ClassSession.objects.none()
    if request.method == "POST":
        action = (request.POST.get("action") or "single").strip()
        session = get_object_or_404(ClassSession, id=request.POST.get("session_id"))
        if not fac or session.faculty_id != fac.id:
            return HttpResponseForbidden("You can only mark attendance for your own sessions.")

        if action == "mark_all_present":
            active_uids = list(
                User.objects.filter(enrollments__batch=session.batch, enrollments__status="Active")
                .values_list("id", flat=True)
                .distinct()
            )
            count = _bulk_upsert_attendance(session, {uid: "Present" for uid in active_uids})
            messages.success(request, f"Marked Present for {count} active student(s) in '{session.title}'.")
            return redirect(f"/teacher/attendance?session_id={session.id}")

        if action == "bulk_save":
            active_uids = list(
                User.objects.filter(enrollments__batch=session.batch, enrollments__status="Active")
                .values_list("id", flat=True)
                .distinct()
            )
            status_by_uid = {}
            for uid in active_uids:
                st = (request.POST.get(f"status_{uid}") or "").strip()
                if st in {"Present", "Absent"}:
                    status_by_uid[uid] = st
            saved = _bulk_upsert_attendance(session, status_by_uid)
            messages.success(request, f"Saved bulk attendance for {saved} student(s) in '{session.title}'.")
            return redirect(f"/teacher/attendance?session_id={session.id}")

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
    sessions_list = list(sessions[:25])
    raw_sid = (request.GET.get("session_id") or "").strip()
    selected_session = (
        next((s for s in sessions_list if str(s.id) == raw_sid), None)
        if raw_sid.isdigit()
        else (sessions_list[0] if sessions_list else None)
    )
    batch_ids = list(sessions.values_list("batch_id", flat=True).distinct())
    students = (
        User.objects.filter(enrollments__batch_id__in=batch_ids, enrollments__status="Active")
        .distinct()
        .order_by("first_name", "username")[:50]
        if batch_ids
        else User.objects.none()
    )

    session_students = []
    if selected_session:
        att_map = {
            a.user_id: a.status
            for a in Attendance.objects.filter(session=selected_session)
        }
        for stu in (
            User.objects.filter(enrollments__batch=selected_session.batch, enrollments__status="Active")
            .distinct()
            .order_by("first_name", "username")[:100]
        ):
            stu.current_attendance = att_map.get(stu.id, "Present")
            session_students.append(stu)

    ctx.update(
        {
            "sessions": sessions_list,
            "selected_session": selected_session,
            "session_students": session_students,
            "students": students,
        }
    )
    return render(request, "teacher/attendance.html", ctx)
