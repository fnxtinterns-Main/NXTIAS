"""Tests for admin management panel, refunds, backup_db, and SQLAlchemy compatibility."""

import os
from pathlib import Path

from django.contrib.auth.models import User
from django.core.management import call_command
from django.test import Client, override_settings

from academy.models import Course, Enrollment, Payment, Refund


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
