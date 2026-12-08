"""Student profile & DPDPA Section 12 data erasure request view."""

from django.contrib import messages
from django.shortcuts import redirect, render
from django.utils import timezone

from academy.models import UserProfile
from academy.shared.common import base_context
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
            request.user.first_name = request.POST.get("full_name", request.user.first_name).strip()
            request.user.email = request.POST.get("email", request.user.email).strip()
            request.user.save(update_fields=["first_name", "email"])
            profile.phone = request.POST.get("phone", profile.phone).strip()
            profile.medium = request.POST.get("medium", profile.medium)
            profile.target_year = int(request.POST.get("target_year", profile.target_year) or 2026)
            profile.optional_subject = request.POST.get("optional_subject", profile.optional_subject).strip()
            profile.save()
            messages.success(request, "Profile updated successfully.")
        return redirect("/student/profile")
    ctx.update({"profile": profile})
    return render(request, "student/profile.html", ctx)
