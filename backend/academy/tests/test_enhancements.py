"""Tests for Teacher MCQ builder, Student live auto-attendance, CA bookmarks, invoice email PDF, and security fixes."""

from django.contrib.auth.models import Group, User
from django.core import mail
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import Client
from django.utils.html import escape
import pytest

from academy.models import (
    ArticleBookmark,
    Attendance,
    ClassSession,
    Course,
    CurrentAffairsArticle,
    Enrollment,
    Payment,
    PrelimsQuestion,
    Recording,
    Test,
)
from academy.shared.payments import finalize_paid_enrollment

pytestmark = pytest.mark.django_db


def test_teacher_new_test_starts_empty_and_validates_duration():
    faculty_group, _ = Group.objects.get_or_create(name="Faculty")
    teacher = User.objects.create_user(username="fac_empty", password="Password123!")
    teacher.groups.add(faculty_group)

    client = Client()
    client.force_login(teacher)

    # Invalid duration (non-int or out of 5..300) should not 500 and not create test
    res_bad = client.post("/teacher/test-builder", {"action": "create_test", "test_title": "Bad Dur", "duration_minutes": "2"})
    assert res_bad.status_code == 302
    assert not Test.objects.filter(title="Bad Dur").exists()

    res_nan = client.post("/teacher/test-builder", {"action": "create_test", "test_title": "NaN Dur", "duration_minutes": "abc"})
    assert res_nan.status_code == 302
    assert not Test.objects.filter(title="NaN Dur").exists()

    res_ok = client.post("/teacher/test-builder", {"action": "create_test", "test_title": "Clean Empty Test", "duration_minutes": "45"})
    assert res_ok.status_code == 302
    t = Test.objects.get(title="Clean Empty Test")
    assert t.test_questions.count() == 0


def test_teacher_can_add_custom_mcq_and_not_leaked_on_ai_pilot():
    faculty_group, _ = Group.objects.get_or_create(name="Faculty")
    teacher = User.objects.create_user(username="fac_q1", password="Password123!")
    other_teacher = User.objects.create_user(username="fac_q2", password="Password123!")
    teacher.groups.add(faculty_group)
    other_teacher.groups.add(faculty_group)
    test_obj = Test.objects.create(title="Polity Custom Test", subject="Polity", created_by=teacher)

    client = Client()
    client.force_login(teacher)
    res = client.post(
        "/teacher/test-builder",
        {
            "action": "add_question",
            "test_id": test_obj.id,
            "q_subject": "Polity",
            "topic": "Article 21",
            "question_text": "SECRET_FACULTY_ONLY_MCQ_ARTICLE_21",
            "option_a": "Article 19",
            "option_b": "Article 21",
            "option_c": "Article 25",
            "option_d": "Article 32",
            "correct_answer": "B",
            "explanation": "Article 21 of the Constitution of India.",
        },
    )
    assert res.status_code == 302
    assert test_obj.test_questions.count() == 1
    pq = test_obj.test_questions.first().question
    assert pq.correct_answer == "B"
    assert pq.is_public is False
    assert pq.created_by == teacher

    # Another teacher cannot add to this test
    other_client = Client()
    other_client.force_login(other_teacher)
    res_403 = other_client.post(
        "/teacher/test-builder",
        {
            "action": "add_question",
            "test_id": test_obj.id,
            "question_text": "Hijack Q",
            "option_a": "A",
            "option_b": "B",
        },
    )
    assert res_403.status_code == 403

    # Must NOT leak on public /ai-pilot
    pub_res = Client().get("/ai-pilot")
    assert pub_res.status_code == 200
    assert b"SECRET_FACULTY_ONLY_MCQ_ARTICLE_21" not in pub_res.content
    assert PrelimsQuestion.objects.filter(is_public=True).exists()


def test_paid_notes_and_recordings_protected_and_uuid_named():
    student_enrolled = User.objects.get(username="aarav_ias")
    student_other = User.objects.create_user(username="unenrolled_stu", email="unenrolled@nxtias.in", password="Password123!")
    enr = Enrollment.objects.filter(user=student_enrolled, status="Active").first()
    session = ClassSession.objects.create(
        batch=enr.batch,
        title="Protected Session",
        subject="Polity",
        session_date="2026-12-21",
        start_time="09:00:00",
        end_time="10:30:00",
        notes_file=SimpleUploadedFile("secret_notes.pdf", b"%PDF-1.4 secret", content_type="application/pdf"),
    )
    rec = Recording.objects.create(
        session=session,
        video_file=SimpleUploadedFile("secret_lecture.mp4", b"ftypmp4", content_type="video/mp4"),
    )
    assert "secret_notes" not in session.notes_file.name
    assert "secret_lecture" not in rec.video_file.name

    # Anonymous -> 302 login
    anon = Client()
    assert anon.get(f"/student/classes/{session.id}/notes").status_code == 302
    assert anon.get(f"/student/recordings/{rec.id}/stream").status_code == 302
    assert anon.get(f"/media/{session.notes_file.name}").status_code == 404

    # Unenrolled student -> 403
    c_other = Client()
    c_other.force_login(student_other)
    assert c_other.get(f"/student/classes/{session.id}/notes").status_code == 403
    assert c_other.get(f"/student/recordings/{rec.id}/stream").status_code == 403

    # Enrolled student -> 200, and no /media/ leak in rendered HTML
    c_enr = Client()
    c_enr.force_login(student_enrolled)
    assert c_enr.get(f"/student/classes/{session.id}/notes").status_code == 200
    assert c_enr.get(f"/student/recordings/{rec.id}/stream").status_code == 200
    classes_html = c_enr.get("/classes").content.decode()
    dash_html = c_enr.get("/student/dashboard").content.decode()
    assert "/media/" not in classes_html
    assert "/media/" not in dash_html


def test_student_join_live_auto_marks_attendance():
    student = User.objects.get(username="aarav_ias")
    enr = Enrollment.objects.filter(user=student, status="Active").first()
    session = ClassSession.objects.create(
        batch=enr.batch,
        title="Live Polity Revision",
        subject="Polity",
        session_date="2026-12-20",
        start_time="10:00:00",
        end_time="11:30:00",
        mode="Live",
        is_live_now=True,
        live_url="https://meet.google.com/nxt-ias-auto-att",
    )

    client = Client()
    client.force_login(student)
    res = client.get(f"/student/classes/{session.id}/join")
    assert res.status_code == 302
    assert res.url == "https://meet.google.com/nxt-ias-auto-att"
    assert Attendance.objects.filter(session=session, user=student, status="Present").exists()


def test_current_affairs_bookmark_toggle_and_filter():
    student = User.objects.get(username="aarav_ias")
    article = CurrentAffairsArticle.objects.first()
    assert article is not None

    client = Client()
    client.force_login(student)
    res1 = client.post(f"/current-affairs/{article.id}/bookmark")
    assert res1.status_code == 302
    assert ArticleBookmark.objects.filter(user=student, article=article).exists()

    filtered = client.get("/current-affairs?bookmarked=1")
    assert filtered.status_code == 200
    assert escape(article.title).encode() in filtered.content

    res2 = client.post(f"/current-affairs/{article.id}/bookmark")
    assert res2.status_code == 302
    assert not ArticleBookmark.objects.filter(user=student, article=article).exists()


def test_finalize_paid_enrollment_attaches_invoice_pdf(django_capture_on_commit_callbacks):
    student = User.objects.get(username="aarav_ias")
    course = Course.objects.last()
    batch = course.batches.first()
    enr = Enrollment.objects.create(user=student, course=course, batch=batch, status="Pending")
    payment = Payment.objects.create(
        enrollment=enr,
        razorpay_order_id="order_pdf_email_1",
        amount=course.fee,
        status="Created",
        invoice_number="NXTIAS-PDFMAIL1",
    )
    mail.outbox.clear()
    with django_capture_on_commit_callbacks(execute=True):
        finalize_paid_enrollment(None, payment, "pay_pdf_email_1")

    assert len(mail.outbox) == 1
    sent = mail.outbox[0]
    assert len(sent.attachments) == 1
    filename, content, mimetype = sent.attachments[0]
    assert filename == "NXTIAS-PDFMAIL1.pdf"
    assert mimetype == "application/pdf"
    assert content.startswith(b"%PDF-")
