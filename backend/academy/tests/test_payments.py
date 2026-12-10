"""Tests for enrollment, coupons, Razorpay signature & webhook security, oversell waitlist, and invoice PDF IDOR."""

import hashlib
import hmac
import json

from django.contrib.auth.models import User
from django.test import Client, override_settings

from academy.models import AuditLog, Course, Enrollment, Notification, Payment
from academy.shared.payments import finalize_paid_enrollment


def _sign_webhook(secret: str, payload: dict) -> tuple[bytes, str]:
    body = json.dumps(payload).encode("utf-8")
    sig = hmac.new(secret.encode("utf-8"), body, hashlib.sha256).hexdigest()
    return body, sig


def test_enrollment_coupon_create_order_verify_and_invoice_pdf():
    client = Client()
    course = Course.objects.last()
    batch = course.batches.first()
    client.force_login(User.objects.get(username="aarav_ias"))

    res_coupon = client.get(f"/courses/{course.slug}/enroll?coupon=IAS2026")
    assert res_coupon.status_code == 200
    assert b"IAS2026" in res_coupon.content

    with override_settings(DEBUG=True, RAZORPAY_KEY_ID="", RAZORPAY_KEY_SECRET=""):
        res_order = client.post(
            f"/courses/{course.slug}/enroll/create-order",
            {"batch_id": batch.id, "coupon_code": "IAS2026", "dpdpa_consent": "on"},
        )
    assert res_order.status_code == 200
    order_data = res_order.json()
    oid = order_data["order_id"]
    assert oid.startswith("order_dev_")

    payment = Payment.objects.get(razorpay_order_id=oid)
    assert payment.status == "Created"
    assert payment.coupon_code == "IAS2026"
    assert payment.amount < course.fee

    secret = "test_rzp_secret_123"
    pid = "pay_test_inv_1"
    sig = hmac.new(secret.encode(), f"{oid}|{pid}".encode(), hashlib.sha256).hexdigest()
    with override_settings(RAZORPAY_KEY_SECRET=secret):
        res_v = client.post(
            f"/courses/{course.slug}/enroll/verify",
            {"razorpay_order_id": oid, "razorpay_payment_id": pid, "razorpay_signature": sig},
        )
    assert res_v.status_code == 200
    assert res_v.json()["enrollment_status"] == "Active"

    res_pdf = client.get(f"/student/payments/{payment.id}/invoice")
    assert res_pdf.status_code == 200
    assert res_pdf["Content-Type"] == "application/pdf"
    assert res_pdf.content.startswith(b"%PDF")


def test_legacy_action_pay_post_removed():
    client = Client()
    course = Course.objects.last()
    batch = course.batches.first()
    client.force_login(User.objects.get(username="aarav_ias"))
    before_count = Payment.objects.count()
    res = client.post(f"/courses/{course.slug}/enroll", {"action": "pay", "batch_id": batch.id, "dpdpa_consent": "on"})
    assert res.status_code == 200
    assert Payment.objects.count() == before_count


def test_invoice_pdf_idor_protection():
    client = Client()
    course = Course.objects.last()
    batch = course.batches.first()
    priya = User.objects.create_user(username="priya_idor", email="priya_idor@example.com", password="Password123!")
    client.force_login(priya)
    enr = Enrollment.objects.create(user=priya, course=course, batch=batch, status="Active")
    pay = Payment.objects.create(
        enrollment=enr,
        razorpay_order_id="order_idor_1",
        razorpay_payment_id="pay_dev_idor_1",
        amount=course.fee,
        status="Paid",
        invoice_number="NXTIAS-IDOR01",
    )

    assert client.get(f"/student/payments/{pay.id}/invoice").status_code == 200

    anon_client = Client()
    assert anon_client.get(f"/student/payments/{pay.id}/invoice").status_code == 302

    other_client = Client()
    other_client.force_login(User.objects.get(username="aarav_ias"))
    assert other_client.get(f"/student/payments/{pay.id}/invoice").status_code == 403

    admin_client = Client()
    admin_client.force_login(User.objects.get(username="admin"))
    assert admin_client.get(f"/student/payments/{pay.id}/invoice").status_code == 403


def test_guest_checkout_blocks_existing_email_takeover():
    client = Client()
    course = Course.objects.first()
    batch = course.batches.first()
    res = client.post(
        f"/courses/{course.slug}/enroll/create-order",
        {"batch_id": batch.id, "full_name": "Attacker", "email": "aarav@nxtias.in", "dpdpa_consent": "on"},
    )
    assert res.status_code == 302
    assert "/login" in res.url
    assert "_auth_user_id" not in client.session


def test_razorpay_signature_enforced_on_verify():
    client = Client()
    course = Course.objects.last()
    batch = course.batches.first()
    student = User.objects.get(username="aarav_ias")
    client.force_login(student)
    enr = Enrollment.objects.create(user=student, course=course, batch=batch, status="Pending")
    pay = Payment.objects.create(
        enrollment=enr,
        razorpay_order_id="order_123",
        amount=course.fee,
        status="Created",
        invoice_number="NXTIAS-SIG123",
    )
    with override_settings(RAZORPAY_KEY_SECRET="live_test_secret_123"):
        res_bad = client.post(
            f"/courses/{course.slug}/enroll/verify",
            {"razorpay_order_id": "order_123", "razorpay_payment_id": "pay_123", "razorpay_signature": "bad_sig"},
        )
        assert res_bad.status_code == 400
        pay.refresh_from_db()
        assert pay.status == "Failed"


def test_duplicate_enrollment_and_full_batch_blocked_on_create_order():
    client = Client()
    student = User.objects.get(username="aarav_ias")
    client.force_login(student)
    course = Course.objects.first()
    batch = course.batches.first()
    with override_settings(DEBUG=True):
        res_dup = client.post(f"/courses/{course.slug}/enroll/create-order", {"batch_id": batch.id, "dpdpa_consent": "on"})
        assert res_dup.status_code == 400

        batch2 = course.batches.last()
        batch2.seats_filled = batch2.seats_total
        batch2.save(update_fields=["seats_filled"])
        res_full = client.post(f"/courses/{course.slug}/enroll/create-order", {"batch_id": batch2.id, "dpdpa_consent": "on"})
        assert res_full.status_code == 400

        batch2.is_active = False
        batch2.save()
        res_inactive = client.post(
            f"/courses/{course.slug}/enroll/create-order",
            {"batch_id": batch2.id, "dpdpa_consent": "on"},
        )
        assert res_inactive.status_code == 404


def test_oversell_places_enrollment_on_waitlist_and_notifies_admin():
    course = Course.objects.last()
    batch = course.batches.first()
    batch.seats_filled = batch.seats_total
    batch.save(update_fields=["seats_filled"])

    student = User.objects.create_user(username="waitlist_stu", email="waitlist@example.com", password="Password123!")
    enr = Enrollment.objects.create(user=student, course=course, batch=batch, status="Pending")
    pay = Payment.objects.create(
        enrollment=enr,
        razorpay_order_id="order_wait_1",
        amount=course.fee,
        status="Created",
        invoice_number="NXTIAS-WAIT01",
    )
    finalize_paid_enrollment(None, pay, "pay_wait_1")
    enr.refresh_from_db()
    pay.refresh_from_db()
    assert enr.status == "Waitlist"
    assert pay.status == "Paid"
    assert Notification.objects.filter(user=student, title__icontains="Waitlisted").exists()
    assert Notification.objects.filter(user__is_staff=True, title__icontains="Waitlist").exists()
    assert AuditLog.objects.filter(action="ENROLLMENT_WAITLISTED", target_id=str(enr.id)).exists()


def test_razorpay_webhook_security_and_idempotency():
    client = Client()
    course = Course.objects.last()
    batch = course.batches.first()
    student = User.objects.create_user(username="rzp_stu", email="rzp_stu@example.com", password="Password123!")
    enr = Enrollment.objects.create(user=student, course=course, batch=batch, status="Pending")
    order_id = "order_real_999"
    payment_id = "pay_real_999"
    pay = Payment.objects.create(
        enrollment=enr,
        razorpay_order_id=order_id,
        amount=course.fee,
        status="Created",
        invoice_number="NXTIAS-RZP999",
    )
    wh_secret = "wh_secret_xyz"

    with override_settings(RAZORPAY_WEBHOOK_SECRET=wh_secret):
        # 1. Bad signature -> 400
        bad_body = b"{}"
        assert client.post("/webhooks/razorpay", data=bad_body, content_type="application/json", HTTP_X_RAZORPAY_SIGNATURE="bad").status_code == 400

        # 2. Wrong amount -> 400
        wrong_body, wrong_sig = _sign_webhook(
            wh_secret,
            {
                "event": "payment.captured",
                "payload": {"payment": {"entity": {"order_id": order_id, "id": payment_id, "status": "captured", "amount": 100, "currency": "INR"}}},
            },
        )
        assert client.post("/webhooks/razorpay", data=wrong_body, content_type="application/json", HTTP_X_RAZORPAY_SIGNATURE=wrong_sig).status_code == 400
        pay.refresh_from_db()
        assert pay.status == "Created"

        # 3. payment.failed -> sets Failed, never Paid
        fail_body, fail_sig = _sign_webhook(
            wh_secret,
            {"event": "payment.failed", "payload": {"payment": {"entity": {"order_id": order_id, "id": payment_id, "status": "failed"}}}},
        )
        res_fail = client.post("/webhooks/razorpay", data=fail_body, content_type="application/json", HTTP_X_RAZORPAY_SIGNATURE=fail_sig)
        assert res_fail.status_code == 200
        pay.refresh_from_db()
        enr.refresh_from_db()
        assert pay.status == "Failed"
        assert enr.status == "Pending"

        # 4. Valid payment.captured -> Paid + Active, duplicate -> already_processed
        ok_body, ok_sig = _sign_webhook(
            wh_secret,
            {
                "event": "payment.captured",
                "payload": {"payment": {"entity": {"order_id": order_id, "id": payment_id, "status": "captured", "amount": course.fee * 100, "currency": "INR"}}},
            },
        )
        res_ok = client.post("/webhooks/razorpay", data=ok_body, content_type="application/json", HTTP_X_RAZORPAY_SIGNATURE=ok_sig)
        assert res_ok.status_code == 200
        assert res_ok.json()["status"] == "ok"
        pay.refresh_from_db()
        enr.refresh_from_db()
        assert pay.status == "Paid"
        assert enr.status == "Active"

        res_dup = client.post("/webhooks/razorpay", data=ok_body, content_type="application/json", HTTP_X_RAZORPAY_SIGNATURE=ok_sig)
        assert res_dup.status_code == 200
        assert res_dup.json()["status"] == "already_processed"
