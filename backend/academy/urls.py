"""Master URL routing for academy app: role-based namespaces."""

from django.urls import include, path

from academy.shared.payments import razorpay_webhook
from academy.student.dashboard import update_recording_progress

urlpatterns = [
    path("", include("academy.public.urls", namespace="public")),
    path("student/", include("academy.student.urls", namespace="student")),
    path("teacher/", include("academy.teacher.urls", namespace="teacher")),
    path("manage/", include("academy.admin_panel.urls", namespace="manage")),
    path("api/", include("academy.api.urls", namespace="api")),
    # Direct webhook & HTMX POST endpoints
    path("webhooks/razorpay", razorpay_webhook, name="razorpay_webhook"),
    path("recordings/<int:recording_id>/progress", update_recording_progress, name="recording_progress"),
]
