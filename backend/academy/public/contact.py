"""Public Contact & Free Demo Booking page view."""

from django.conf import settings
from django.contrib import messages
from django.core.mail import send_mail
from django.shortcuts import redirect, render

from academy.models import Course, DemoBooking
from academy.shared.common import base_context
from academy.shared.security import get_client_ip, is_rate_limited


def contact_us(request):
    ctx = base_context(request)
    courses = Course.objects.filter(is_published=True)
    if request.method == "POST":
        # Honeypot check: bots fill hidden 'website' field
        if request.POST.get("website", "").strip():
            messages.success(request, "Thank you! Our academic counsellor will contact you within 24 hours.")
            return redirect("/contact")

        ip = get_client_ip(request) or "unknown"
        if is_rate_limited(f"rl:demo_booking:{ip}", limit=5, window_seconds=300):
            messages.error(request, "Too many demo requests from this network. Please try again in a few minutes.")
            ctx["courses"] = courses
            return render(request, "public/contact.html", ctx, status=429)

        full_name = request.POST.get("full_name", "").strip()
        phone = request.POST.get("phone", "").strip()
        email = request.POST.get("email", "").strip()
        course_id = request.POST.get("course_id", "").strip()
        preferred_mode = request.POST.get("preferred_mode", "Online").strip() or "Online"

        digits = "".join(ch for ch in phone if ch.isdigit())
        if len(full_name) < 2 or len(digits) < 10:
            messages.error(request, "Please enter your full name and a valid 10-digit phone number.")
            ctx["courses"] = courses
            return render(request, "public/contact.html", ctx, status=400)

        course = (
            Course.objects.filter(id=course_id, is_published=True).first()
            if course_id.isdigit()
            else None
        )
        DemoBooking.objects.create(
            full_name=full_name[:140],
            email=email[:254],
            phone=phone[:20],
            course=course,
            preferred_mode=preferred_mode[:30],
            status="New",
        )
        if email:
            send_mail(
                subject="NXT IAS Demo & Counselling Booking Confirmed",
                message=(
                    f"Dear {full_name},\n\n"
                    "Thank you for booking a UPSC CSE demo & counselling session with NXT IAS.\n"
                    f"Preferred Mode: {preferred_mode}\n"
                    f"For urgent assistance, call or WhatsApp {getattr(settings, 'COMPANY_PHONE', '+91 9801506511')}.\n"
                ),
                from_email=settings.DEFAULT_FROM_EMAIL,
                recipient_list=[email],
                fail_silently=True,
            )
        messages.success(request, "Thank you! Our academic counsellor will contact you within 24 hours.")
        return redirect("/contact")

    ctx["courses"] = courses
    return render(request, "public/contact.html", ctx)
