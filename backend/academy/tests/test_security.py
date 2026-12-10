"""Tests for RBAC role matrix, JWT auth, OTP rate limit, and password reset."""

import json

from django.contrib.auth.models import Group, User
from django.core.cache import cache
from django.test import Client, override_settings

from academy.shared.auth_jwt import hash_password_bcrypt, verify_password_bcrypt


def test_role_matrix_access_control():
    anon = Client()
    assert anon.get("/student/dashboard").status_code == 302
    assert anon.get("/teacher/dashboard").status_code == 302
    assert anon.get("/manage/dashboard").status_code == 302

    # Student gets 403 on teacher & manage routes
    stu_client = Client()
    stu_client.force_login(User.objects.get(username="aarav_ias"))
    assert stu_client.get("/student/dashboard").status_code == 200
    assert stu_client.get("/teacher/dashboard").status_code == 403
    assert stu_client.get("/manage/dashboard").status_code == 403

    # Teacher gets 200 on teacher ONLY, 403 on student & manage
    faculty_group, _ = Group.objects.get_or_create(name="Faculty")
    teacher, _ = User.objects.get_or_create(username="faculty_ramanathan")
    teacher.groups.add(faculty_group)
    teach_client = Client()
    teach_client.force_login(teacher)
    assert teach_client.get("/teacher/dashboard").status_code == 200
    assert teach_client.get("/student/dashboard").status_code == 403
    assert teach_client.get("/manage/dashboard").status_code == 403

    # Admin gets 200 on manage ONLY, 403 on student & teacher
    adm_client = Client()
    adm_client.force_login(User.objects.get(username="admin"))
    assert adm_client.get("/manage/dashboard").status_code == 200
    assert adm_client.get("/teacher/dashboard").status_code == 403
    assert adm_client.get("/student/dashboard").status_code == 403


def test_bcrypt_jwt_auth_flow_and_public_registration_removed():
    hashed = hash_password_bcrypt("StrongPass123!")
    assert hashed != "StrongPass123!"
    assert verify_password_bcrypt("StrongPass123!", hashed) is True
    assert verify_password_bcrypt("WrongPass", hashed) is False

    user = User.objects.create_user(
        username="jwt_aspirant",
        email="jwt@example.test",
        password="Password123!",
    )
    client = Client()
    res_register = client.post(
        "/api/auth/register",
        data=json.dumps({"username": "jwt_aspirant", "email": "jwt@nxtias.in", "password": "Password123!", "full_name": "JWT User", "dpdpa_consent": True}),
        content_type="application/json",
    )
    assert res_register.status_code == 404

    res_login = client.post(
        "/api/auth/login",
        data=json.dumps({"username": user.username, "password": "Password123!"}),
        content_type="application/json",
    )
    assert res_login.status_code == 200
    access_token = res_login.json()["access_token"]
    refresh_token = res_login.json()["refresh_token"]

    assert client.get("/api/auth/me").status_code == 401
    assert client.get("/api/auth/me", HTTP_AUTHORIZATION="Bearer invalid.token.here").status_code == 401
    res_me = client.get("/api/auth/me", HTTP_AUTHORIZATION=f"Bearer {access_token}")
    assert res_me.status_code == 200
    assert res_me.json()["user"]["username"] == "jwt_aspirant"

    assert client.get("/api/auth/admin-stats", HTTP_AUTHORIZATION=f"Bearer {access_token}").status_code == 403

    res_ref = client.post(
        "/api/auth/refresh",
        data=json.dumps({"refresh_token": refresh_token}),
        content_type="application/json",
    )
    assert res_ref.status_code == 200
    assert "access_token" in res_ref.json()


def test_otp_send_verify_rate_limit_and_password_reset():
    client = Client()
    cache.clear()

    with override_settings(DEBUG=True):
        res_send = client.post("/api/otp/send", {"phone": "+919876543210"})
        assert res_send.status_code == 200
        otp = cache.get("otp_code:+919876543210")
        assert otp is not None

        res_ver = client.post("/api/otp/verify", {"phone": "+919876543210", "code": otp})
        assert res_ver.status_code == 200
        assert res_ver.json()["verified"] is True

        for _ in range(4):
            assert client.post("/api/otp/send", {"phone": "+919876543210"}).status_code == 200
        res_rl = client.post("/api/otp/send", {"phone": "+919876543210"})
        assert res_rl.status_code == 429

    assert client.get("/password-reset").status_code == 200


def test_r5_2_idor_notes_essay_and_upload_double_ext_svg():
    from django.core.files.uploadedfile import SimpleUploadedFile
    from academy.models import ClassSession, Course, EssaySubmission

    student_a = User.objects.get(username="aarav_ias")
    student_b = User.objects.create_user(username="student_b_idor", email="b@example.com", password="Password123!")

    # Essay status partial IDOR: B cannot see A's essay
    sub_a = EssaySubmission.objects.create(
        user=student_a, topic="A Private Essay", paper_type="GS-2", student_name="Aarav", transcription="Draft"
    )
    client_b = Client()
    client_b.force_login(student_b)
    assert client_b.get(f"/human-intervention/status/{sub_a.id}").status_code == 403

    # Notes download IDOR: B (not enrolled) cannot download batch notes
    session = ClassSession.objects.first()
    assert client_b.get(f"/student/classes/{session.id}/notes").status_code == 403

    # Upload validation: double extension & SVG-with-script rejected
    faculty_group, _ = Group.objects.get_or_create(name="Faculty")
    teacher, _ = User.objects.get_or_create(username="faculty_ramanathan")
    teacher.groups.add(faculty_group)
    teach_client = Client()
    teach_client.force_login(teacher)

    double_ext = SimpleUploadedFile("notes.pdf.exe", b"MZ...", content_type="application/octet-stream")
    teach_client.post("/teacher/dashboard", {"action": "upload_notes", "session_id": session.id, "notes_file": double_ext})
    session.refresh_from_db()
    assert not session.notes_file

    svg_xss = SimpleUploadedFile("diagram.svg", b"<svg><script>alert(1)</script></svg>", content_type="image/svg+xml")
    teach_client.post("/teacher/dashboard", {"action": "upload_notes", "session_id": session.id, "notes_file": svg_xss})
    session.refresh_from_db()
    assert not session.notes_file


def test_r5_2_xss_escaping_and_login_bruteforce_rate_limit():
    from academy.models import Course

    cache.clear()
    student = User.objects.get(username="aarav_ias")
    c = Client()
    c.force_login(student)
    course = Course.objects.first()
    c.post("/student/doubts", {"course_id": course.id, "question_text": "<script>alert('xss')</script>"})
    res = c.get("/student/doubts")
    assert res.status_code == 200
    assert b"<script>alert('xss')</script>" not in res.content
    assert b"&lt;script&gt;alert" in res.content

    # Brute-force login rate limit (30/min)
    anon = Client()
    for _ in range(30):
        anon.post("/login", {"action": "login", "username": "nope", "password": "bad"})
    res_rl = anon.post("/login", {"action": "login", "username": "nope", "password": "bad"})
    assert res_rl.status_code == 429


def test_teacher_idor_isolation_between_faculty():
    from academy.models import ClassSession, Doubt, Faculty

    faculty_group, _ = Group.objects.get_or_create(name="Faculty")
    teacher_a = User.objects.get(username="faculty_ramanathan")
    teacher_b = User.objects.create_user(username="faculty_b_idor", email="b_fac@nxtias.in", password="Password123!")
    teacher_b.groups.add(faculty_group)
    fac_b = Faculty.objects.filter(user__isnull=True).first()
    fac_b.user = teacher_b
    fac_b.save(update_fields=["user"])

    session_a = ClassSession.objects.filter(faculty__user=teacher_a).first()
    assert session_a is not None

    client_b = Client()
    client_b.force_login(teacher_b)
    # Teacher B cannot go live, upload notes, or mark attendance on Teacher A's session
    assert client_b.post("/teacher/go-live", {"session_id": session_a.id, "live_url": "https://meet.google.com/x"}).status_code == 403
    assert client_b.post("/teacher/notes", {"session_id": session_a.id, "notes_url": "https://nxtias.in/x.pdf"}).status_code == 403
    assert client_b.post("/teacher/attendance", {"session_id": session_a.id, "user_id": User.objects.get(username="aarav_ias").id, "status": "Present"}).status_code == 403

    # Teacher cannot POST to /manage/* and Student cannot POST to /teacher/*
    assert client_b.post("/manage/coupons/create", {"code": "HACK", "discount_percent": 90}).status_code == 403
    stu_client = Client()
    stu_client.force_login(User.objects.get(username="aarav_ias"))
    assert stu_client.post("/teacher/go-live", {"session_id": session_a.id}).status_code == 403


def test_all_role_urls_have_role_decorator():
    for ns in ("student", "teacher", "manage"):
        mod = __import__(
            {"student": "academy.student.urls", "teacher": "academy.teacher.urls", "manage": "academy.admin_panel.urls"}[ns],
            fromlist=["urlpatterns"],
        )
        for pattern in mod.urlpatterns:
            cb = pattern.callback
            assert hasattr(cb, "__wrapped__"), f"{ns}:{pattern.name} is missing a role decorator!"


def test_layouts_contain_no_cross_role_links():
    stu = Client()
    stu.force_login(User.objects.get(username="aarav_ias"))
    for url in ("/student/dashboard", "/student/mains"):
        res = stu.get(url)
        assert res.status_code == 200
        assert b"/teacher" not in res.content
        assert b"/manage" not in res.content
        assert b"My Deck" in res.content

    teach = Client()
    faculty_group, _ = Group.objects.get_or_create(name="Faculty")
    teacher_user = User.objects.get(username="faculty_ramanathan")
    teacher_user.groups.add(faculty_group)
    teach.force_login(teacher_user)
    res_t = teach.get("/teacher/dashboard")
    assert res_t.status_code == 200
    assert b"/student" not in res_t.content
    assert b"/manage" not in res_t.content
    assert b"My Deck" in res_t.content

    adm = Client()
    adm.force_login(User.objects.get(username="admin"))
    res_a = adm.get("/manage/dashboard")
    assert res_a.status_code == 200
    assert b"/student" not in res_a.content
    assert b"/teacher" not in res_a.content
    assert b"My Deck" in res_a.content


def test_two_students_recording_progress_isolated():
    from academy.models import Enrollment, Recording, RecordingProgress

    rec = Recording.objects.filter(session__batch__enrollments__user__username="aarav_ias").first()
    batch = rec.session.batch
    stu_a = User.objects.get(username="aarav_ias")
    stu_b = User.objects.create_user(username="stu_b_rec", email="stub@nxtias.in", password="Password123!")
    Enrollment.objects.create(user=stu_b, course=batch.course, batch=batch, status="Active")

    c_a = Client()
    c_a.force_login(stu_a)
    assert c_a.post(f"/student/recordings/{rec.id}/progress", {"minutes": 30}).status_code == 200
    assert RecordingProgress.objects.get(user=stu_a, recording=rec).progress_percent > 0
    assert not RecordingProgress.objects.filter(user=stu_b, recording=rec).exists()


def test_login_ignores_cross_role_next_param():
    cache.clear()
    c = Client()
    with override_settings(DEBUG=True):
        res = c.post(
            "/login?next=/manage/dashboard/",
            {"action": "demo_teacher", "username": "faculty_ramanathan", "password": ""},
        )
        assert res.status_code == 400
        assert not res.wsgi_request.user.is_authenticated


def test_security_audit_profile_email_attendance_and_post_logout():
    from academy.models import ClassSession, Faculty, UserProfile

    stu = User.objects.get(username="aarav_ias")
    other = User.objects.create_user(username="other_email_u", email="taken@nxtias.in", password="Password123!")
    profile, _ = UserProfile.objects.get_or_create(user=stu, defaults={"role": "student"})
    profile.email_verified = True
    profile.save(update_fields=["email_verified"])

    c = Client()
    c.force_login(stu)
    # Duplicate email rejected
    c.post("/student/profile", {"full_name": "Aarav", "email": other.email})
    stu.refresh_from_db()
    assert stu.email != "taken@nxtias.in"

    # Changing email resets email_verified=False
    c.post("/student/profile", {"full_name": "Aarav", "email": "new_aarav@nxtias.in"})
    stu.refresh_from_db()
    profile.refresh_from_db()
    assert stu.email == "new_aarav@nxtias.in"
    assert profile.email_verified is False

    # GET /logout rejected (CSRF protection)
    assert c.get("/logout").status_code == 405
    assert c.post("/logout").status_code == 302

    # Teacher cannot mark attendance for unenrolled student
    faculty_group, _ = Group.objects.get_or_create(name="Faculty")
    teacher = User.objects.get(username="faculty_ramanathan")
    teacher.groups.add(faculty_group)
    fac = Faculty.objects.filter(user=teacher).first()
    sess = ClassSession.objects.filter(faculty=fac).first()
    if sess:
        tc = Client()
        tc.force_login(teacher)
        assert tc.post("/teacher/attendance", {"session_id": sess.id, "user_id": other.id, "status": "Present"}).status_code == 403
