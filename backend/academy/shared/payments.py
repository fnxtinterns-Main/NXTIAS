"""Razorpay signature verification, webhook handler, and atomic enrollment finalization."""

import hashlib
import hmac
import json
import logging

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.mail import EmailMessage
from django.db import transaction
from django.db.models import F
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_POST

from academy.models import Batch, Coupon, Notification, Payment
from academy.shared.security import log_audit
from academy.shared.services.invoice import generate_invoice_pdf

logger = logging.getLogger(__name__)


def _send_enrollment_invoice_email(payment_id: int) -> None:
    """Send enrollment confirmation and GST invoice PDF after DB commit."""
    try:
        payment = Payment.objects.select_related("enrollment__user", "enrollment__course", "enrollment__batch").get(
            id=payment_id
        )
        user = payment.enrollment.user
        if not user.email:
            return
        status_line = (
            f"Your seat in {payment.enrollment.course.title} ({payment.enrollment.batch.name}) is confirmed."
            if payment.enrollment.status == "Active"
            else (
                f"Your payment is received, and you are placed on the Waitlist for "
                f"{payment.enrollment.course.title} ({payment.enrollment.batch.name}) because the batch is full. "
                "Our team will contact you for a batch transfer or full refund."
            )
        )
        email_msg = EmailMessage(
            subject=f"NXT IAS Enrollment Update — {payment.invoice_number}",
            body=(
                f"Dear {user.first_name or user.username},\n\n"
                f"{status_line}\n"
                f"Amount Paid: INR {payment.amount}.\n"
                "Your GST Tax Invoice PDF is attached."
            ),
            from_email=settings.DEFAULT_FROM_EMAIL,
            to=[user.email],
        )
        pdf_bytes = generate_invoice_pdf(payment)
        email_msg.attach(f"{payment.invoice_number}.pdf", pdf_bytes, "application/pdf")
        email_msg.send(fail_silently=False)
    except Exception:
        logger.exception("Failed to send enrollment invoice email for payment_id=%s", payment_id)


def verify_razorpay_signature(order_id: str, payment_id: str, signature: str) -> bool:
    """Verify Razorpay HMAC-SHA256 payment signature. Rejects if secret is missing."""
    secret = getattr(settings, "RAZORPAY_KEY_SECRET", "")
    if not secret or not order_id or not payment_id or not signature:
        return False
    msg = f"{order_id}|{payment_id}".encode("utf-8")
    expected = hmac.new(secret.encode("utf-8"), msg, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature)


def verify_razorpay_webhook_signature(body: bytes, signature: str) -> bool:
    """Verify Razorpay webhook X-Razorpay-Signature header."""
    secret = getattr(settings, "RAZORPAY_WEBHOOK_SECRET", "")
    if not secret or not signature:
        return False
    expected = hmac.new(secret.encode("utf-8"), body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature)


def finalize_paid_enrollment(request, payment: Payment, rzp_payment_id: str) -> None:
    """Idempotently mark a Payment Paid, activate or waitlist Enrollment, and schedule invoice email."""
    if payment.status == "Paid":
        return
    with transaction.atomic():
        locked_payment = (
            Payment.objects.select_for_update()
            .select_related("enrollment__batch", "enrollment__course", "enrollment__user")
            .get(id=payment.id)
        )
        if locked_payment.status == "Paid":
            return
        enrollment = locked_payment.enrollment
        batch = Batch.objects.select_for_update().get(id=enrollment.batch_id)
        waitlisted = batch.seats_filled >= batch.seats_total
        if waitlisted:
            enrollment.status = "Waitlist"
        else:
            batch.seats_filled = F("seats_filled") + 1
            batch.save(update_fields=["seats_filled", "updated_at"])
            enrollment.status = "Active"
        enrollment.save(update_fields=["status"])
        locked_payment.status = "Paid"
        if rzp_payment_id:
            locked_payment.razorpay_payment_id = rzp_payment_id
        locked_payment.save(update_fields=["status", "razorpay_payment_id"])
        if locked_payment.coupon_code:
            coupon = Coupon.objects.select_for_update().filter(code=locked_payment.coupon_code).first()
            if coupon:
                if coupon.times_used >= coupon.usage_limit:
                    logger.warning(
                        "Coupon %s exceeded usage_limit (%s) on payment_id=%s",
                        coupon.code,
                        coupon.usage_limit,
                        locked_payment.id,
                    )
                else:
                    Coupon.objects.filter(id=coupon.id).update(times_used=F("times_used") + 1)

        if waitlisted:
            Notification.objects.create(
                user=enrollment.user,
                title=f"Waitlisted: {enrollment.course.title}",
                message=(
                    f"Payment {locked_payment.invoice_number} received, but {batch.name} is currently full. "
                    "You are on the Waitlist; contact admissions for batch transfer or refund."
                ),
            )
            User = get_user_model()
            admin_notifications = [
                Notification(
                    user=admin_user,
                    title=f"Batch Oversell Waitlist: {batch.name}",
                    message=f"User {enrollment.user.username} paid ({locked_payment.invoice_number}) after batch filled. Refund or transfer.",
                )
                for admin_user in User.objects.filter(is_staff=True)
            ]
            if admin_notifications:
                Notification.objects.bulk_create(admin_notifications)
            log_audit(
                request,
                "ENROLLMENT_WAITLISTED",
                "Enrollment",
                enrollment.id,
                {"payment_id": locked_payment.id, "batch_id": batch.id},
            )
        else:
            Notification.objects.create(
                user=enrollment.user,
                title=f"Enrolled in {enrollment.course.title}",
                message=f"Your seat in {batch.name} is confirmed. Invoice: {locked_payment.invoice_number}.",
            )
            log_audit(
                request,
                "ENROLLMENT_PAYMENT_COMPLETED",
                "Payment",
                locked_payment.id,
                {"amount": locked_payment.amount},
            )

        payment_id_to_send = locked_payment.id
        transaction.on_commit(lambda: _send_enrollment_invoice_email(payment_id_to_send))


@csrf_exempt
@require_POST
def razorpay_webhook(request):
    """Idempotent Razorpay webhook receiver enforcing event, status, amount, and currency."""
    sig = request.headers.get("X-Razorpay-Signature", "")
    if not verify_razorpay_webhook_signature(request.body, sig):
        logger.warning("Razorpay webhook rejected: invalid signature.")
        return JsonResponse({"error": "Invalid webhook signature"}, status=400)
    try:
        payload = json.loads(request.body.decode("utf-8"))
    except Exception:
        return JsonResponse({"error": "Malformed payload"}, status=400)

    event = payload.get("event", "")
    entity = payload.get("payload", {}).get("payment", {}).get("entity", {})
    order_id = entity.get("order_id")
    payment_id = entity.get("id")

    if event == "payment.failed":
        if order_id:
            pay = Payment.objects.filter(razorpay_order_id=order_id).first()
            if pay and pay.status != "Paid":
                pay.status = "Failed"
                pay.save(update_fields=["status"])
        return JsonResponse({"status": "failed_recorded"})

    if event not in ("payment.captured", "order.paid"):
        return JsonResponse({"status": "ignored"})

    if entity.get("status") != "captured":
        return JsonResponse({"status": "ignored"})

    if not order_id:
        return JsonResponse({"status": "ignored"})

    pay = Payment.objects.filter(razorpay_order_id=order_id).first()
    if not pay:
        return JsonResponse({"status": "ignored"})

    if pay.status == "Paid":
        return JsonResponse({"status": "already_processed"})

    expected_paise = pay.amount * 100
    entity_amount = entity.get("amount")
    entity_currency = entity.get("currency")
    if entity_amount != expected_paise or entity_currency != "INR":
        logger.warning(
            "Razorpay webhook amount/currency mismatch for order=%s: got (%s, %s), expected (%s, INR)",
            order_id,
            entity_amount,
            entity_currency,
            expected_paise,
        )
        return JsonResponse({"error": "Amount or currency mismatch"}, status=400)

    finalize_paid_enrollment(request, pay, payment_id or pay.razorpay_payment_id)
    return JsonResponse({"status": "ok"})
