"""Student doubts submission & history view."""

from django.contrib import messages
from django.shortcuts import get_object_or_404, redirect, render

from academy.models import Course, Doubt
from academy.shared.common import base_context
from academy.shared.permissions import student_required


@student_required
def student_doubts(request):
    ctx = base_context(request)
    if request.method == "POST":
        course = get_object_or_404(Course, id=request.POST.get("course_id"))
        q_text = request.POST.get("question_text", "").strip()
        if q_text:
            Doubt.objects.create(user=request.user, course=course, question_text=q_text)
            messages.success(request, "Your doubt has been sent to course faculty.")
        return redirect("/student/doubts")
    doubts = Doubt.objects.filter(user=request.user).select_related("course", "answered_by")
    courses = Course.objects.all()
    ctx.update({"doubts": doubts, "courses": courses})
    return render(request, "student/doubts.html", ctx)
