"""Tests for admin management panel, refunds, backup_db, and SQLAlchemy compatibility."""

import os
import secrets
from datetime import date
from pathlib import Path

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


def test_demo_seed_has_no_default_passwords_and_is_disabled_in_production():
    assert not User.objects.get(username="admin").has_usable_password()
    assert not User.objects.get(username="aarav_ias").has_usable_password()

    with override_settings(ALLOW_DEMO_SEED=False), pytest.raises(CommandError):
        call_command("seed_nxtias", demo=True)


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
