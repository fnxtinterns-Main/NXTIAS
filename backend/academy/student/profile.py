"""Student profile & DPDPA Section 12 data erasure request view."""

from django.contrib import messages
from django.contrib.auth.models import User
from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from django.shortcuts import redirect, render
from django.urls import reverse
from django.utils import timezone

from academy.models import UserProfile
from academy.shared.common import base_context
from academy.shared.notifications import create_email_verification_token, send_verification_email
from academy.shared.permissions import student_required
from academy.shared.security import log_audit


@student_required
def student_profile(request):
    ctx = base_context(request)
    profile, _ = UserProfile.objects.get_or_create(user=request.user)
    if request.method == "POST":
        if request.POST.get("action") == "request_erasure":
            profile.erasure_requested_at = timezone.now()
            profile.save(update_fields=["erasure_requested_at"])
            log_audit(request, "DPDPA_ERASURE_REQUESTED", "UserProfile", profile.id)
            messages.success(request, "DPDPA Section 12 data erasure request logged (processed within 72 hours).")
        else:
            new_email = request.POST.get("email", request.user.email).strip()
            if new_email:
                try:
                    validate_email(new_email)
                except ValidationError:
                    messages.error(request, "Please enter a valid email address.")
                    return redirect("/student/profile")
                if User.objects.filter(email__iexact=new_email).exclude(id=request.user.id).exists():
                    messages.error(request, "This email address is already registered to another account.")
                    return redirect("/student/profile")

            email_changed = bool(new_email) and new_email.lower() != (request.user.email or "").lower()
            request.user.first_name = request.POST.get("full_name", request.user.first_name).strip()
            if new_email:
                request.user.email = new_email
            request.user.save(update_fields=["first_name", "email"])

            profile.phone = request.POST.get("phone", profile.phone).strip()
            profile.medium = request.POST.get("medium", profile.medium)
            profile.target_year = int(request.POST.get("target_year", profile.target_year) or 2026)
            profile.optional_subject = request.POST.get("optional_subject", profile.optional_subject).strip()
            if email_changed:
                profile.email_verified = False
                profile.save()
                token = create_email_verification_token(request.user)
                verify_url = request.build_absolute_uri(reverse("public:verify_email", args=[token]))
                send_verification_email(request.user, verify_url)
                messages.info(request, "Profile updated. Please verify your new email address via the link sent.")
            else:
                profile.save()
                messages.success(request, "Profile updated successfully.")
        return redirect("/student/profile")
    ctx.update({"profile": profile})
    return render(request, "student/profile.html", ctx)
