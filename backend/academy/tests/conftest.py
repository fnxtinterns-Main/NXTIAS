"""Shared pytest fixtures for NXT IAS test suite."""

from django.contrib.auth.models import Group, User
from django.core.management import call_command
import pytest

from academy.models import Attendance, ClassSession, Course, Enrollment, Faculty, UserProfile


def _get_test_user(username, **defaults):
    user = User.objects.filter(username=username).first()
    if user is None:
        return User.objects.create_user(username=username, password=None, **defaults)
    if user.has_usable_password():
        user.set_unusable_password()
        user.save(update_fields=["password"])
    return user


@pytest.fixture(autouse=True)
def seeded_db(db):
    call_command("seed_nxtias", demo=True)

    admin = _get_test_user(
        username="admin",
        email="admin@example.test",
        is_staff=True,
        is_superuser=True,
    )
    UserProfile.objects.update_or_create(
        user=admin,
        defaults={"role": "admin", "email_verified": True},
    )

    student = _get_test_user(
        username="aarav_ias",
        email="student@example.test",
    )
    UserProfile.objects.update_or_create(
        user=student,
        defaults={
            "role": "student",
            "dpdpa_consent": True,
            "email_verified": True,
        },
    )

    teacher = _get_test_user(
        username="faculty_ramanathan",
        email="teacher@example.test",
    )
    teacher.groups.add(Group.objects.get_or_create(name="Faculty")[0])
    UserProfile.objects.update_or_create(
        user=teacher,
        defaults={"role": "faculty", "email_verified": True},
    )

    if not Faculty.objects.filter(user=teacher).exists():
        faculty = Faculty.objects.filter(user__isnull=True).order_by("id").first()
        if faculty:
            faculty.user = teacher
            faculty.save(update_fields=["user"])

    course = Course.objects.order_by("id").first()
    batch = course.batches.order_by("id").first()
    Enrollment.objects.get_or_create(
        user=student,
        course=course,
        batch=batch,
        defaults={"status": "Active", "dpdpa_consent": True},
    )
    for session in ClassSession.objects.filter(batch=batch).order_by("id")[:3]:
        Attendance.objects.get_or_create(
            user=student,
            session=session,
            defaults={"status": "Present"},
        )
