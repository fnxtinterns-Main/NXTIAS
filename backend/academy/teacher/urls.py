"""URL configuration for teacher / faculty portal."""

from django.urls import path

from . import attendance, current_affairs, dashboard, doubts, go_live, mains_review, notes, recordings, test_builder

app_name = "teacher"

urlpatterns = [
    path("dashboard", dashboard.teacher_dashboard, name="dashboard"),
    path("go-live", go_live.go_live_session, name="go_live"),
    path("end-live", go_live.end_live_session, name="end_live"),
    path("recordings", recordings.upload_recording, name="recordings"),
    path("notes", notes.upload_notes, name="notes"),
    path("attendance", attendance.mark_attendance, name="attendance"),
    path("mains-review", mains_review.review_essay, name="mains_review"),
    path("doubts", doubts.resolve_doubt, name="doubts"),
    path("test-builder", test_builder.create_test, name="test_builder"),
    path("current-affairs", current_affairs.teacher_current_affairs, name="current_affairs"),
]
