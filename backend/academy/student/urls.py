"""URL configuration for student portal."""

from django.urls import path

from . import dashboard, doubts, invoices, mains, profile, take_test, test_result, tests_list

app_name = "student"

urlpatterns = [
    path("dashboard", dashboard.my_classes_dashboard, name="dashboard"),
    path("profile", profile.student_profile, name="profile"),
    path("doubts", doubts.student_doubts, name="doubts"),
    path("mains", mains.student_mains, name="mains"),
    path("mains/status/<int:submission_id>", mains.student_essay_status, name="mains_status"),
    path("mains/<int:submission_id>/answer-file", mains.download_answer_file, name="download_answer_file"),
    path("mains/<int:submission_id>/checked-pdf", mains.download_checked_pdf, name="download_checked_pdf"),
    path("tests", tests_list.test_list, name="tests_list"),
    path("tests/<int:test_id>/take", take_test.take_test, name="take_test"),
    path("tests/attempt/<int:attempt_id>", test_result.test_result, name="test_result"),
    path("mistakes", test_result.mistake_bank, name="mistakes"),
    path("invoices", invoices.invoices_list, name="invoices_list"),
    path("payments/<int:payment_id>/invoice", invoices.download_invoice_pdf, name="download_invoice_pdf"),
    path("classes/<int:session_id>/notes", dashboard.download_session_notes, name="download_session_notes"),
    path("classes/<int:session_id>/join", dashboard.join_live_session, name="join_live_session"),
    path("recordings/<int:recording_id>/watch", dashboard.watch_recording, name="watch_recording"),
    path("recordings/<int:recording_id>/stream", dashboard.stream_recording_video, name="stream_recording_video"),
    path("recordings/<int:recording_id>/progress", dashboard.update_recording_progress, name="update_recording_progress"),
]
