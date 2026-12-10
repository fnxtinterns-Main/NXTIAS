"""Course enrollment checkout & Razorpay order/verification views."""

import uuid

from django.conf import settings
from django.contrib.auth.decorators import login_required
from django.db.models import Prefetch
from django.http import JsonResponse
from django.shortcuts import get_object_or_404, redirect, render
from django.views.decorators.http import require_POST

from academy.models import Batch, Course, Enrollment, Payment
from academy.shared.common import base_context
from academy.shared.payments import finalize_paid_enrollment, verify_razorpay_signature
from academy.shared.services import calculate_coupon_discount


def _compute_checkout_totals(course_fee: int, discount_amount: int) -> tuple[int, int, int]:
    """Return (subtotal_after_discount, gst_18_pct, total_payable) for +18% GST pricing."""
    subtotal = max(1, course_fee - discount_amount) if course_fee > 0 else 0
    gst_amount = round(subtotal * 0.18) if subtotal > 0 else 0
    return subtotal, gst_amount, subtotal + gst_amount


@login_required(login_url="/login")
@require_POST
def create_razorpay_order(request, slug: str):
    """Step 1 of checkout: compute amount server-side and create a Razorpay Order."""
    course = get_object_or_404(Course, slug=slug, is_published=True)
    batch = get_object_or_404(Batch, id=request.POST.get("batch_id"), course=course, is_active=True)
    coupon_code = request.POST.get("coupon_code", "").strip()
    referral_code = request.POST.get("referral_code", "").strip().upper()[:40]

    if Enrollment.objects.filter(user=request.user, course=course, batch=batch, status="Active").exists():
        return JsonResponse({"error": "You are already enrolled in this batch."}, status=400)
    profile = getattr(request.user, "profile", None)
    if profile is not None and not profile.email_verified:
        return JsonResponse({"error": "Please verify your email address before enrolling."}, status=403)
    if batch.seats_filled >= batch.seats_total:
        return JsonResponse({"error": "This batch is full."}, status=400)

    discount_amount, applied_coupon, _ = calculate_coupon_discount(course.fee, coupon_code, user=request.user)
    _, _, final_amount = _compute_checkout_totals(course.fee, discount_amount)
    final_amount = max(1, final_amount)

    key_id = getattr(settings, "RAZORPAY_KEY_ID", "")
    key_secret = getattr(settings, "RAZORPAY_KEY_SECRET", "")
    if key_id and key_secret:
        import razorpay

        rzp_client = razorpay.Client(auth=(key_id, key_secret))
        order_data = rzp_client.order.create({"amount": final_amount * 100, "currency": "INR", "payment_capture": 1})
        rzp_order_id = order_data["id"]
    elif settings.DEBUG:
        rzp_order_id = f"order_dev_{uuid.uuid4().hex[:10]}"
    else:
        return JsonResponse({"error": "Payment gateway not configured."}, status=503)

    dpdpa_consent = request.POST.get("dpdpa_consent") == "on"
    enrollment, created = Enrollment.objects.get_or_create(
        user=request.user,
        course=course,
        batch=batch,
        status="Pending",
        defaults={"dpdpa_consent": dpdpa_consent},
    )
    if not created and dpdpa_consent and not enrollment.dpdpa_consent:
        enrollment.dpdpa_consent = True
        enrollment.save(update_fields=["dpdpa_consent"])
    payment = Payment.objects.create(
        enrollment=enrollment,
        razorpay_order_id=rzp_order_id,
        amount=final_amount,
        discount_amount=discount_amount,
        coupon_code=applied_coupon,
        referral_code=referral_code,
        status="Created",
        invoice_number=f"NXTIAS-{uuid.uuid4().hex[:8].upper()}",
    )
    return JsonResponse(
        {
            "order_id": rzp_order_id,
            "amount": final_amount * 100,
            "currency": "INR",
            "key_id": key_id,
            "payment_id": payment.id,
        }
    )


@login_required(login_url="/login")
@require_POST
def verify_razorpay_payment(request, slug: str):
    """Step 2 of checkout: verify Razorpay HMAC-SHA256 signature and activate enrollment."""
    rzp_order_id = request.POST.get("razorpay_order_id", "").strip()
    rzp_payment_id = request.POST.get("razorpay_payment_id", "").strip()
    rzp_signature = request.POST.get("razorpay_signature", "").strip()

    payment = get_object_or_404(
        Payment.objects.select_related("enrollment__course", "enrollment__batch"),
        razorpay_order_id=rzp_order_id,
        enrollment__user=request.user,
    )

    if payment.status == "Paid":
        return JsonResponse(
            {
                "success": True,
                "invoice_number": payment.invoice_number,
                "payment_id": payment.id,
                "enrollment_status": payment.enrollment.status,
                "message": "Enrollment confirmed!",
            }
        )

    if not verify_razorpay_signature(rzp_order_id, rzp_payment_id, rzp_signature):
        if payment.status != "Paid":
            payment.status = "Failed"
            payment.save(update_fields=["status"])
        return JsonResponse({"error": "Invalid payment signature."}, status=400)

    finalize_paid_enrollment(request, payment, rzp_payment_id)
    payment.enrollment.refresh_from_db()
    waitlisted = payment.enrollment.status == "Waitlist"
    return JsonResponse(
        {
            "success": True,
            "invoice_number": payment.invoice_number,
            "payment_id": payment.id,
            "enrollment_status": payment.enrollment.status,
            "message": (
                "Batch is full; your payment is received and you have been placed on the Waitlist."
                if waitlisted
                else "Enrollment confirmed!"
            ),
        }
    )


@login_required(login_url="/login")
def course_enroll(request, slug: str):
    ctx = base_context(request)
    course = get_object_or_404(
        Course.objects.filter(is_published=True).prefetch_related(
            Prefetch("batches", queryset=Batch.objects.filter(is_active=True))
        ),
        slug=slug,
    )
    batches = course.batches.all()
    coupon_code = request.GET.get("coupon", "").strip()
    raw_batch_id = request.GET.get("batch_id", "").strip()
    selected_batch_id = int(raw_batch_id) if raw_batch_id.isdigit() else None
    discount_amount, applied_coupon, coupon_msg = calculate_coupon_discount(course.fee, coupon_code, user=request.user)
    _, gst_amount, final_amount = _compute_checkout_totals(course.fee, discount_amount)

    base_ctx = {
        **ctx,
        "course": course,
        "batches": batches,
        "has_open_batch": any(b.seats_left > 0 for b in batches),
        "selected_batch_id": selected_batch_id,
        "discount_amount": discount_amount,
        "applied_coupon": applied_coupon,
        "coupon_msg": coupon_msg,
        "gst_amount": gst_amount,
        "final_amount": final_amount,
        "razorpay_key_id": getattr(settings, "RAZORPAY_KEY_ID", ""),
    }
    return render(request, "public/enroll.html", base_ctx)
