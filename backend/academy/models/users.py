"""User profile and DPDPA consent model."""

from django.conf import settings
from django.db import models

from .courses import Course


class UserProfile(models.Model):
    ROLE_CHOICES = [
        ("student", "Student"),
        ("faculty", "Faculty"),
        ("admin", "Admin"),
    ]
    APPROVAL_CHOICES = [
        ("Approved", "Approved"),
        ("Pending", "Pending"),
        ("Rejected", "Rejected"),
    ]

    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="profile")
    role = models.CharField(max_length=20, choices=ROLE_CHOICES, default="student", db_index=True)
    requested_role = models.CharField(max_length=20, choices=ROLE_CHOICES, default="student")
    approval_status = models.CharField(max_length=20, choices=APPROVAL_CHOICES, default="Approved", db_index=True)
    phone = models.CharField(max_length=20, blank=True)
    medium = models.CharField(max_length=20, choices=Course.MEDIUM_CHOICES, default="English")
    target_year = models.PositiveIntegerField(default=2026)
    optional_subject = models.CharField(max_length=100, blank=True)
    dpdpa_consent = models.BooleanField(default=False)
    dpdpa_consent_at = models.DateTimeField(null=True, blank=True)
    dpdpa_policy_version = models.CharField(max_length=20, blank=True, default="2026-v1")
    email_verified = models.BooleanField(default=False)
    erasure_requested_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = "academy"

    def __str__(self) -> str:
        return f"{self.user.username} ({self.role})"
