"""Notification, Doubt, DemoBooking, and AuditLog models."""

from django.conf import settings
from django.db import models

from .classes import ClassSession
from .courses import Course


class Notification(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="notifications")
    title = models.CharField(max_length=180)
    message = models.TextField()
    is_read = models.BooleanField(default=False, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        app_label = "academy"
        ordering = ["-created_at"]


class Doubt(models.Model):
    STATUS_CHOICES = [("Open", "Open"), ("Resolved", "Resolved")]

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="doubts")
    course = models.ForeignKey(Course, on_delete=models.CASCADE, related_name="doubts")
    session = models.ForeignKey(ClassSession, on_delete=models.SET_NULL, null=True, blank=True)
    question_text = models.TextField()
    answer_text = models.TextField(blank=True)
    answered_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="answered_doubts"
    )
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="Open", db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        app_label = "academy"
        ordering = ["-created_at"]


class DemoBooking(models.Model):
    STATUS_CHOICES = [
        ("New", "New"),
        ("Called", "Called"),
        ("Enrolled", "Enrolled"),
    ]

    full_name = models.CharField(max_length=140)
    email = models.EmailField(blank=True, default="")
    phone = models.CharField(max_length=20)
    course = models.ForeignKey(Course, on_delete=models.SET_NULL, null=True, blank=True)
    preferred_mode = models.CharField(max_length=30, default="Online")
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="New", db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        app_label = "academy"
        ordering = ["-created_at"]


class AuditLog(models.Model):
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True)
    action = models.CharField(max_length=120, db_index=True)
    target_model = models.CharField(max_length=80, blank=True)
    target_id = models.CharField(max_length=80, blank=True)
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    metadata_json = models.JSONField(default=dict)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        app_label = "academy"
        ordering = ["-created_at"]
