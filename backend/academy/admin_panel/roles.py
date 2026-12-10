"""Admin user role assignment and pending Teacher/Admin registration approval view."""

from django.contrib import messages
from django.contrib.auth.models import Group, User
from django.db import IntegrityError, transaction
from django.shortcuts import get_object_or_404, redirect, render
from django.urls import reverse
from django.views.decorators.http import require_http_methods

from academy.models import Faculty, Notification, UserProfile
from academy.shared.common import base_context
from academy.shared.notifications import create_email_verification_token, send_verification_email
from academy.shared.permissions import admin_required
from academy.shared.security import log_audit

from .forms import AdminAccountCreateForm


def _apply_user_role(target_user: User, new_role: str) -> None:
    profile, _ = UserProfile.objects.get_or_create(user=target_user)
    profile.role = new_role
    profile.approval_status = "Approved"
    profile.save(update_fields=["role", "approval_status"])

    faculty_group, _ = Group.objects.get_or_create(name="Faculty")
    if new_role == "admin":
        target_user.is_staff = True
        target_user.groups.remove(faculty_group)
    elif new_role == "faculty":
        target_user.is_staff = False
        target_user.groups.add(faculty_group)
        if not Faculty.objects.filter(user=target_user).exists():
            Faculty.objects.create(
                user=target_user,
                name=target_user.first_name or target_user.username,
                designation="Faculty Mentor",
                subjects="General Studies",
            )
    else:
        target_user.is_staff = False
        target_user.groups.remove(faculty_group)
    target_user.save(update_fields=["is_staff"])


@admin_required
@require_http_methods(["GET", "POST"])
def update_role(request):
    create_user_form = AdminAccountCreateForm()
    if request.method == "POST":
        action = (request.POST.get("action") or "update_role").strip()
        if action == "create_user":
            create_user_form = AdminAccountCreateForm(request.POST)
            if create_user_form.is_valid():
                role = create_user_form.cleaned_data["role"]
                try:
                    with transaction.atomic():
                        target_user = create_user_form.save()
                        _apply_user_role(target_user, role)
                        profile = UserProfile.objects.get(user=target_user)
                        profile.requested_role = role
                        profile.email_verified = False
                        profile.dpdpa_consent = False
                        profile.save(
                            update_fields=[
                                "requested_role",
                                "email_verified",
                                "dpdpa_consent",
                            ]
                        )
                except IntegrityError:
                    messages.error(request, "That User ID or email is already in use.")
                    return redirect("manage:update_role")

                verify_token = create_email_verification_token(target_user)
                verify_url = request.build_absolute_uri(
                    reverse("public:verify_email", args=[verify_token])
                )
                verification_sent = send_verification_email(target_user, verify_url)
                log_audit(
                    request,
                    "ADMIN_USER_CREATED",
                    "User",
                    target_user.id,
                    {"role": role},
                )
                if verification_sent:
                    messages.success(
                        request,
                        f"Created {role} account for {target_user.username}. "
                        "The temporary password is not shown again; the account owner must verify their email.",
                    )
                else:
                    messages.warning(
                        request,
                        f"Created {role} account for {target_user.username}, but the verification email was not sent. "
                        "Check the email configuration before sharing account details.",
                    )
                return redirect("manage:update_role")

            ctx = base_context(request)
            ctx.update(
                {
                    "pending_requests": UserProfile.objects.filter(
                        approval_status="Pending"
                    ).select_related("user").order_by("-id"),
                    "users_list": User.objects.select_related("profile").order_by("id")[:50],
                    "create_user_form": create_user_form,
                }
            )
            return render(request, "admin_panel/roles.html", ctx, status=400)

        target_user = get_object_or_404(User, id=request.POST.get("user_id"))

        if action == "approve_request":
            profile = get_object_or_404(UserProfile, user=target_user)
            approved_role = profile.requested_role if profile.requested_role in {"faculty", "admin"} else "faculty"
            _apply_user_role(target_user, approved_role)
            Notification.objects.create(
                user=target_user,
                title=f"{approved_role.title()} Access Approved",
                message=f"Your {approved_role} account has been approved by Admin. Please log in again to access your deck.",
            )
            log_audit(request, "ROLE_REQUEST_APPROVED", "User", target_user.id, {"role": approved_role})
            messages.success(request, f"Approved {target_user.username} as {approved_role}.")
            return redirect("manage:update_role")

        if action == "reject_request":
            profile = get_object_or_404(UserProfile, user=target_user)
            profile.approval_status = "Rejected"
            profile.role = "student"
            profile.save(update_fields=["approval_status", "role"])
            log_audit(request, "ROLE_REQUEST_REJECTED", "User", target_user.id, {"requested": profile.requested_role})
            messages.info(request, f"Rejected {profile.requested_role} request for {target_user.username}.")
            return redirect("manage:update_role")

        new_role = (request.POST.get("role", "student") or "").strip().lower()
        if new_role not in {"student", "faculty", "admin"}:
            messages.error(request, "Invalid role selected.")
            return redirect("manage:update_role")
        if target_user.id == request.user.id and new_role != "admin":
            messages.error(request, "You cannot demote your own admin account.")
            return redirect("manage:update_role")

        _apply_user_role(target_user, new_role)
        log_audit(request, "USER_ROLE_UPDATED", "User", target_user.id, {"role": new_role})
        messages.success(request, f"Updated role for {target_user.username} -> {new_role}.")
        return redirect("manage:update_role")

    ctx = base_context(request)
    pending_requests = UserProfile.objects.filter(approval_status="Pending").select_related("user").order_by("-id")
    ctx.update(
        {
            "pending_requests": pending_requests,
            "users_list": User.objects.select_related("profile").order_by("id")[:50],
            "create_user_form": create_user_form,
        }
    )
    return render(request, "admin_panel/roles.html", ctx)
