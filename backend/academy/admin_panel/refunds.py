"""Admin Razorpay refund processing & payments view."""

import logging

from django.conf import settings
from django.contrib import messages
from django.db import transaction
from django.db.models import F
from django.shortcuts import get_object_or_404, redirect, render
from django.utils import timezone
from django.views.decorators.http import require_http_methods

from academy.models import Batch, Course, Payment, Refund
from academy.shared.common import base_context
from academy.shared.permissions import admin_required
from academy.shared.security import log_audit

logger = logging.getLogger(__name__)


@admin_required
@require_http_methods(["GET", "POST"])
def process_refund(request):
    if request.method == "POST":
        payment_id = (request.POST.get("payment_id") or "").strip()
        if not payment_id.isdigit():
            messages.error(request, "Invalid payment ID.")
            return redirect("manage:process_refund")

        pay_check = get_object_or_404(Payment, id=int(payment_id))
        if pay_check.status != "Paid" or Refund.objects.filter(payment=pay_check).exists():
            messages.error(request, f"Payment {pay_check.invoice_number} is already refunded or not eligible.")
            return redirect("manage:process_refund")

        key_id = getattr(settings, "RAZORPAY_KEY_ID", "")
        key_secret = getattr(settings, "RAZORPAY_KEY_SECRET", "")
        if key_id and key_secret and pay_check.razorpay_payment_id and not pay_check.razorpay_payment_id.startswith("pay_dev_"):
            import razorpay

            try:
                rzp = razorpay.Client(auth=(key_id, key_secret))
                rzp.payment.refund(pay_check.razorpay_payment_id, {"amount": pay_check.amount * 100})
            except Exception as exc:
                logger.warning("Razorpay refund failed for payment_id=%s: %s", pay_check.id, exc)
                messages.error(request, f"Razorpay refund failed for {pay_check.invoice_number}.")
                return redirect("manage:process_refund")

        with transaction.atomic():
            pay = get_object_or_404(
                Payment.objects.select_for_update().select_related("enrollment"),
                id=int(payment_id),
            )
            if pay.status != "Paid" or Refund.objects.filter(payment=pay).exists():
                messages.error(request, f"Payment {pay.invoice_number} is already refunded or not eligible.")
                return redirect("manage:process_refund")

            Refund.objects.create(
                payment=pay,
                reason=request.POST.get("reason", "Admin approved refund"),
                amount=pay.amount,
                status="Processed",
                processed_by=request.user,
            )
            pay.status = "Refunded"
            pay.save(update_fields=["status"])
            was_active = pay.enrollment.status == "Active"
            pay.enrollment.status = "Cancelled"
            pay.enrollment.save(update_fields=["status"])
            if was_active:
                Batch.objects.filter(id=pay.enrollment.batch_id, seats_filled__gt=0).update(
                    seats_filled=F("seats_filled") - 1,
                    updated_at=timezone.now(),
                )
                Course.objects.filter(id=pay.enrollment.course_id).update(updated_at=timezone.now())
            log_audit(request, "REFUND_PROCESSED", "Payment", pay.id, {"amount": pay.amount})
            messages.success(request, f"Refund processed for {pay.invoice_number} and enrollment cancelled.")
        return redirect("manage:process_refund")

    ctx = base_context(request)
    ctx.update(
        {
            "recent_payments": Payment.objects.select_related("enrollment__user", "enrollment__course").order_by(
                "-created_at"
            )[:25]
        }
    )
    return render(request, "admin_panel/refunds.html", ctx)
