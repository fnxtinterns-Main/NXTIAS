"""Tests for admin management panel, refunds, backup_db, and SQLAlchemy compatibility."""

import os
import secrets
from datetime import date
from pathlib import Path
from unittest.mock import patch

from django.contrib.auth.hashers import identify_hasher, make_password
from django.contrib.auth.models import User
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import Client, override_settings
import pytest

from academy.admin import CourseMaterialAdminForm, TestimonialAdminForm as _TestimonialAdminForm
from academy.models import Batch, Course, CourseMaterial, CurrentAffairsArticle, Enrollment, Payment, Refund
from academy.models.content import testimonial_photo_upload_to as _testimonial_photo_upload_to
from academy.models.courses import course_material_upload_to


def test_admin_deck_rbac_and_course_creation():
    client = Client()
    res_anon = client.get("/manage/dashboard")
    assert res_anon.status_code == 302
    assert "/login" in res_anon.url

    admin_user = User.objects.get(username="admin")
    client.force_login(admin_user)
    res_deck = client.get("/manage/dashboard")
    assert res_deck.status_code == 200
    assert b"NXT IAS Admin Deck" in res_deck.content

    res_create = client.post(
        "/manage/dashboard",
        {
            "action": "create_course",
            "title": "Ethics Case Study Intensive 2027",
            "stage": "Mains",
            "mode": "Online",
            "medium": "English",
            "duration": "2 Months",
            "fee": "8500",
        },
    )
    assert res_create.status_code == 302
    assert Course.objects.filter(title="Ethics Case Study Intensive 2027").exists()


def test_admin_can_publish_courses_and_current_affairs():
    client = Client()
    client.force_login(User.objects.get(username="admin"))

    client.get("/manage/courses/create")
    response = client.post(
        "/manage/courses/create",
        {
            "action": "create_course",
            "title": "Draftable Course",
            "stage": "Foundation",
            "mode": "Online",
            "medium": "English",
            "duration": "6 Months",
            "fee": "15000",
            "is_published": "off",
        },
    )
    assert response.status_code == 302
    course = Course.objects.get(title="Draftable Course")
    assert not course.is_published
    assert client.get(f"/courses/{course.slug}").status_code == 404

    client.post(
        "/manage/courses/create",
        {
            "action": "edit_course",
            "course_id": str(course.id),
            "is_published": "on",
        },
    )
    course.refresh_from_db()
    assert course.is_published
    assert client.get(f"/courses/{course.slug}").status_code == 200

    article = CurrentAffairsArticle.objects.create(
        slug="admin-publication-test",
        title="Admin publication test",
        category="Governance",
        summary="Publication workflow test.",
        content="Article content.",
        published_date=date.today(),
        is_published=False,
    )
    client.post(
        "/manage/articles/publish",
        {"action": "toggle_publication", "article_id": str(article.id)},
    )
    article.refresh_from_db()
    assert article.is_published
    assert client.get(f"/current-affairs/{article.slug}").status_code == 200
    assert client.get("/manage/articles/publish").status_code == 200


def test_seed_does_not_create_application_accounts_and_demo_seed_is_disabled_in_production():
    existing_user_count = User.objects.count()
    call_command("seed_nxtias", demo=True)
    assert User.objects.count() == existing_user_count
    assert not User.objects.get(username="admin").has_usable_password()
    assert not User.objects.get(username="aarav_ias").has_usable_password()

    with override_settings(ALLOW_DEMO_SEED=False), pytest.raises(CommandError):
        call_command("seed_nxtias", demo=True)


def test_admin_creates_student_with_hashed_password_and_role_login():
    from django.core import mail

    mail.outbox.clear()
    password = "Temporary!Student2027"
    client = Client()
    client.force_login(User.objects.get(username="admin"))
    response = client.post(
        "/manage/roles/update",
        {
            "action": "create_user",
            "username": "managed_student",
            "email": "managed_student@example.test",
            "first_name": "Managed Student",
            "role": "student",
            "password1": password,
            "password2": password,
        },
    )

    assert response.status_code == 302
    user = User.objects.get(username="managed_student")
    assert user.check_password(password)
    assert user.password != password
    assert user.profile.role == "student"
    assert not user.profile.email_verified
    assert password not in response.content.decode()
    assert len(mail.outbox) == 1
    assert password not in mail.outbox[0].body

    login_response = Client().post(
        "/login",
        {"username": user.email, "password": password},
    )
    assert login_response.status_code == 302
    assert login_response.url == "/student/dashboard"


@patch("academy.admin_panel.roles.send_verification_email", return_value=False)
def test_admin_is_told_when_account_verification_email_fails(_send_verification_email):
    client = Client()
    client.force_login(User.objects.get(username="admin"))
    response = client.post(
        "/manage/roles/update",
        {
            "action": "create_user",
            "username": "email_failure_student",
            "email": "email_failure@example.test",
            "first_name": "Email Failure",
            "role": "student",
            "password1": "Temporary!Student2027",
            "password2": "Temporary!Student2027",
        },
        follow=True,
    )

    assert response.status_code == 200
    assert User.objects.filter(username="email_failure_student").exists()
    assert b"verification email was not sent" in response.content


def test_initial_admin_setup_is_one_time_and_never_echoes_password(monkeypatch):
    User.objects.get(username="admin").delete()
    answers = iter(("first_admin", "first_admin@example.test", "First Admin"))
    passwords = iter(("InitAdmin!Password2027", "InitAdmin!Password2027"))
    monkeypatch.setattr("builtins.input", lambda _prompt="": next(answers))
    monkeypatch.setattr(
        "academy.management.commands.setup_initial_admin.getpass.getpass",
        lambda _prompt="": next(passwords),
    )

    from io import StringIO

    output = StringIO()
    call_command("setup_initial_admin", stdout=output)
    admin = User.objects.get(username="first_admin")
    assert admin.is_staff and admin.is_superuser
    assert admin.profile.role == "admin"
    assert admin.check_password("InitAdmin!Password2027")
    assert admin.password != "InitAdmin!Password2027"
    assert "InitAdmin!Password2027" not in output.getvalue()

    with pytest.raises(CommandError, match="An administrator already exists"):
        call_command("setup_initial_admin")


def test_initial_admin_setup_reads_env_hashes_bcrypt_and_clears_plaintext(monkeypatch):
    import os

    User.objects.get(username="admin").delete()
    monkeypatch.setenv("ADMIN_ID", "env_admin")
    monkeypatch.setenv("ADMIN_EMAIL", "env_admin@nxtias.in")
    monkeypatch.setenv("ADMIN_INITIAL_PASSWORD", "EnvAdmin!Secure2027")

    from io import StringIO

    output = StringIO()
    call_command("setup_initial_admin", stdout=output)

    # Plaintext password must be purged from runtime environment and never echoed
    assert "ADMIN_INITIAL_PASSWORD" not in os.environ
    assert "EnvAdmin!Secure2027" not in output.getvalue()

    admin = User.objects.get(username="env_admin")
    assert admin.is_staff and admin.is_superuser
    assert admin.profile.role == "admin"
    assert identify_hasher(admin.password).algorithm == "bcrypt_sha256"
    assert admin.check_password("EnvAdmin!Secure2027")

    # Second run must refuse even if env var is set again
    monkeypatch.setenv("ADMIN_INITIAL_PASSWORD", "EnvAdmin!Secure2027")
    with pytest.raises(CommandError, match="An administrator already exists"):
        call_command("setup_initial_admin")
    assert "ADMIN_INITIAL_PASSWORD" not in os.environ


def test_admin_login_route_enforces_admin_role_only():
    from django.core.cache import cache

    cache.clear()
    adm = User.objects.get(username="admin")
    adm.set_password("AdminPortal!2027")
    adm.email = "fnxt.admin@gmail.com"
    adm.save()

    stu = User.objects.get(username="aarav_ias")
    stu.set_password("StuPortal!2027")
    stu.save()

    c = Client()
    assert c.get("/admin-panal-login").status_code == 200

    # Student credentials must be rejected with 403 on /admin-panal-login
    res_stu = c.post("/admin-panal-login", {"username": stu.username, "password": "StuPortal!2027"})
    assert res_stu.status_code == 403
    assert not res_stu.wsgi_request.user.is_authenticated

    # Admin credentials succeed, issue Session Key + OAuth cookies, and route to /manage/dashboard
    res_adm = c.post("/admin-panal-login", {"username": adm.email, "password": "AdminPortal!2027"})
    assert res_adm.status_code == 302
    assert res_adm.url == "/manage/dashboard"
    assert "nxtias_access_token" in res_adm.cookies
    assert "nxtias_session_key" in res_adm.cookies


def test_passwords_use_bcrypt_and_upgrade_existing_pbkdf2_hashes():
    raw_password = secrets.token_urlsafe(24)
    user = User.objects.create_user(username="hash_upgrade", password=raw_password)
    assert identify_hasher(user.password).algorithm == "bcrypt_sha256"

    legacy_password = secrets.token_urlsafe(24)
    user.password = make_password(legacy_password, hasher="pbkdf2_sha256")
    user.save(update_fields=["password"])
    assert user.check_password(legacy_password)
    user.refresh_from_db()
    assert identify_hasher(user.password).algorithm == "bcrypt_sha256"


def test_admin_upload_forms_reject_invalid_material_and_testimonial_files():
    from io import BytesIO
    from PIL import Image

    course = Course.objects.first()
    material_form = CourseMaterialAdminForm(
        data={"course": str(course.id), "title": "Invalid material"},
        files={"file": SimpleUploadedFile("invalid.pdf", b"not a PDF", content_type="application/pdf")},
    )
    assert not material_form.is_valid()
    assert "file" in material_form.errors

    image = BytesIO()
    Image.new("RGB", (1, 1)).save(image, format="GIF")
    testimonial_form = _TestimonialAdminForm(
        data={"name": "Student", "course": "GS", "quote": "Test"},
        files={"photo": SimpleUploadedFile("invalid.gif", image.getvalue(), content_type="image/gif")},
    )
    assert not testimonial_form.is_valid()
    assert "photo" in testimonial_form.errors


def test_material_and_testimonial_upload_names_are_randomized():
    material = CourseMaterial(title="Test")
    first_material_path = course_material_upload_to(material, "notes.pdf")
    second_material_path = course_material_upload_to(material, "notes.pdf")
    first_photo_path = _testimonial_photo_upload_to(None, "photo.jpg")
    second_photo_path = _testimonial_photo_upload_to(None, "photo.jpg")

    assert first_material_path.startswith("materials/") and first_material_path.endswith(".pdf")
    assert first_material_path != second_material_path
    assert first_photo_path.startswith("testimonials/") and first_photo_path.endswith(".jpg")
    assert first_photo_path != second_photo_path


def test_admin_can_deactivate_and_reactivate_batches():
    client = Client()
    client.force_login(User.objects.get(username="admin"))
    course = Course.objects.filter(is_published=True).first()
    batch = Batch.objects.create(
        course=course,
        name="Batch visibility test",
        start_date=date.today(),
        timing="09:00 AM - 12:00 PM IST",
    )
    batch_url = f"/courses/{course.slug}/batches/{batch.id}"

    response = client.post(
        "/manage/batches/create",
        {"action": "edit_batch", "batch_id": str(batch.id), "is_active": "off"},
    )
    assert response.status_code == 302
    batch.refresh_from_db()
    assert not batch.is_active
    assert client.get(batch_url).status_code == 404

    client.post(
        "/manage/batches/create",
        {"action": "edit_batch", "batch_id": str(batch.id), "is_active": "on"},
    )
    batch.refresh_from_db()
    assert batch.is_active
    assert client.get(batch_url).status_code == 200


def test_admin_refund_and_audit_log():
    client = Client()
    course = Course.objects.last()
    batch = course.batches.first()
    student = User.objects.get(username="aarav_ias")
    enr = Enrollment.objects.create(user=student, course=course, batch=batch, status="Active")
    pay = Payment.objects.create(
        enrollment=enr,
        razorpay_order_id="order_ref_1",
        razorpay_payment_id="pay_dev_ref_1",
        amount=course.fee,
        status="Paid",
        invoice_number="NXTIAS-REF001",
    )

    client.force_login(User.objects.get(username="admin"))
    res_ref = client.post("/manage/dashboard", {"action": "process_refund", "payment_id": pay.id, "reason": "Duplicate"})
    assert res_ref.status_code == 302
    assert Refund.objects.filter(payment=pay, status="Processed").exists()


def test_backup_db_command(tmp_path):
    with override_settings():
        os.environ["BACKUP_DIR"] = str(tmp_path)
        call_command("backup_db")
        os.environ.pop("BACKUP_DIR", None)
    assert any(p.name.startswith("data_backup_") for p in Path(tmp_path).iterdir())
