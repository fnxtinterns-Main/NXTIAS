"""Tests for teacher/faculty portal and upload validation."""

from django.contrib.auth.models import Group, User
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import Client

from academy.models import ClassSession


def test_teacher_deck_live_recording_and_notes():
    client = Client()
    res_anon = client.get("/teacher/dashboard")
    assert res_anon.status_code == 302
    assert "/login" in res_anon.url

    faculty_group, _ = Group.objects.get_or_create(name="Faculty")
    teacher, _ = User.objects.get_or_create(username="faculty_ramanathan")
    teacher.groups.add(faculty_group)
    client.force_login(teacher)
    res_deck = client.get("/teacher/dashboard")
    assert res_deck.status_code == 200
    assert b"NXT IAS Teacher Deck" in res_deck.content

    session = ClassSession.objects.first()

    res_live = client.post(
        "/teacher/dashboard",
        {"action": "go_live", "session_id": session.id, "live_url": "https://meet.google.com/test-live"},
    )
    assert res_live.status_code == 302
    session.refresh_from_db()
    assert session.is_live_now is True
    assert session.live_url == "https://meet.google.com/test-live"

    res_rec = client.post(
        "/teacher/dashboard",
        {"action": "upload_recording", "session_id": session.id, "video_url": "https://youtube.com/embed/demo", "duration_minutes": 90},
    )
    assert res_rec.status_code == 302
    session.refresh_from_db()
    assert session.is_live_now is False
    assert session.mode == "Recorded"

    res_notes = client.post(
        "/teacher/dashboard",
        {"action": "upload_notes", "session_id": session.id, "notes_url": "https://nxtias.in/notes/polity.pdf"},
    )
    assert res_notes.status_code == 302
    session.refresh_from_db()
    assert session.notes_url == "https://nxtias.in/notes/polity.pdf"


def test_upload_validation_rejects_executable():
    client = Client()
    faculty_group, _ = Group.objects.get_or_create(name="Faculty")
    teacher, _ = User.objects.get_or_create(username="faculty_ramanathan")
    teacher.groups.add(faculty_group)
    client.force_login(teacher)
    session = ClassSession.objects.first()
    bad_file = SimpleUploadedFile("malware.exe", b"MZ...", content_type="application/octet-stream")
    res = client.post(
        "/teacher/dashboard",
        {"action": "upload_notes", "session_id": session.id, "notes_file": bad_file},
    )
    assert res.status_code == 302
    session.refresh_from_db()
    assert not session.notes_file
