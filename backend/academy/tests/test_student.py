"""Tests for student portal: dashboard, CBT engine, profile, doubts, and IDOR isolation."""

from django.contrib.auth.models import Group, User
from django.test import Client

from academy.models import Course, Doubt, Test, TestAttempt


def test_dashboard_requires_login_and_shows_enrolled():
    client = Client()
    res_anon = client.get("/student/dashboard")
    assert res_anon.status_code == 302
    assert "/login" in res_anon.url

    student = User.objects.get(username="aarav_ias")
    client.force_login(student)
    res_dash = client.get("/student/dashboard")
    assert res_dash.status_code == 200
    assert b"My Enrolled Batches" in res_dash.content


def test_cbt_test_engine_scoring_and_result_and_idor():
    client = Client()
    student = User.objects.get(username="aarav_ias")
    client.force_login(student)
    test_obj = Test.objects.first()
    assert test_obj is not None

    q1 = test_obj.test_questions.first().question
    res = client.post(f"/student/tests/{test_obj.id}/take", {f"q_{q1.id}": q1.correct_answer})
    assert res.status_code == 302
    attempt = TestAttempt.objects.last()
    assert attempt is not None
    assert attempt.correct_count >= 1
    assert client.get(f"/student/tests/attempt/{attempt.id}").status_code == 200

    # Another student cannot view this TestAttempt (IDOR -> 404)
    other = User.objects.create_user(username="other_cbt_stu", email="other_cbt@example.com", password="Password123!")
    other_client = Client()
    other_client.force_login(other)
    assert other_client.get(f"/student/tests/attempt/{attempt.id}").status_code == 404


def test_test_result_aggregates_are_scoped_to_the_current_student():
    client = Client()
    student = User.objects.get(username="aarav_ias")
    other_student = User.objects.create_user(username="aggregate_peer", email="peer@example.com")
    test_obj = Test.objects.create(title="Private aggregate test")
    attempt = TestAttempt.objects.create(user=student, test=test_obj, score=12)
    TestAttempt.objects.create(user=other_student, test=test_obj, score=99)
    client.force_login(student)

    response = client.get(f"/student/tests/attempt/{attempt.id}")

    assert response.status_code == 200
    assert response.context["rank"] == 1
    assert response.context["total_attempts"] == 1
    assert response.context["topper_score"] == 12
    assert response.context["avg_score"] == 12


def test_student_profile_doubts_and_teacher_resolution():
    client = Client()
    client.force_login(User.objects.get(username="aarav_ias"))

    res_prof = client.post(
        "/student/profile",
        {"full_name": "Aarav IAS", "email": "aarav@nxtias.in", "phone": "+919999999999", "medium": "English", "target_year": "2027"},
    )
    assert res_prof.status_code == 302

    course = Course.objects.first()
    res_doubt = client.post("/student/doubts", {"course_id": course.id, "question_text": "Explain Article 368 limits."})
    assert res_doubt.status_code == 302
    doubt = Doubt.objects.last()
    assert doubt is not None

    faculty_group, _ = Group.objects.get_or_create(name="Faculty")
    teacher, _ = User.objects.get_or_create(username="faculty_ramanathan")
    teacher.groups.add(faculty_group)
    client.force_login(teacher)
    res_resolve = client.post(
        "/teacher/dashboard",
        {"action": "resolve_doubt", "doubt_id": doubt.id, "answer_text": "Basic Structure cannot be amended."},
    )
    assert res_resolve.status_code == 302
    doubt.refresh_from_db()
    assert doubt.status == "Resolved"
