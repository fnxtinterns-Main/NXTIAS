"""Enrollment, Payment, Coupon, and Refund models."""

from django.conf import settings
from django.db import models

from .courses import Batch, Course


class Coupon(models.Model):
    code = models.CharField(max_length=40, unique=True)
    discount_percent = models.PositiveIntegerField(default=10)
    max_discount = models.PositiveIntegerField(default=5000)
    is_active = models.BooleanField(default=True)
    expires_at = models.DateTimeField(null=True, blank=True)
    usage_limit = models.PositiveIntegerField(default=100)
    times_used = models.PositiveIntegerField(default=0)
    per_user_limit = models.PositiveIntegerField(default=1)

    class Meta:
        app_label = "academy"

    def __str__(self) -> str:
        return f"{self.code} ({self.discount_percent}%)"


class Enrollment(models.Model):
    STATUS_CHOICES = [
        ("Pending", "Pending"),
        ("Active", "Active"),
        ("Waitlist", "Waitlist"),
        ("Cancelled", "Cancelled"),
    ]

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="enrollments")
    course = models.ForeignKey(Course, on_delete=models.CASCADE, related_name="enrollments")
    batch = models.ForeignKey(Batch, on_delete=models.CASCADE, related_name="enrollments")
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="Active")
    dpdpa_consent = models.BooleanField(default=True)
    enrolled_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        app_label = "academy"
        indexes = [models.Index(fields=["user", "course"])]

    def __str__(self) -> str:
        return f"{self.user.username} -> {self.course.title}"


class Payment(models.Model):
    STATUS_CHOICES = [
        ("Created", "Created"),
        ("Paid", "Paid"),
        ("Failed", "Failed"),
    ]

    enrollment = models.ForeignKey(Enrollment, on_delete=models.CASCADE, related_name="payments")
    razorpay_order_id = models.CharField(max_length=100, unique=True, db_index=True)
    razorpay_payment_id = models.CharField(max_length=100, blank=True)
    amount = models.PositiveIntegerField()
    discount_amount = models.PositiveIntegerField(default=0)
    coupon_code = models.CharField(max_length=40, blank=True)
    referral_code = models.CharField(max_length=40, blank=True, default="")
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="Created")
    invoice_number = models.CharField(max_length=60, unique=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        app_label = "academy"
        indexes = [models.Index(fields=["status"])]

    def __str__(self) -> str:
        return f"{self.invoice_number} — ₹{self.amount}"


class Refund(models.Model):
    STATUS_CHOICES = [("Requested", "Requested"), ("Processed", "Processed"), ("Rejected", "Rejected")]

    payment = models.OneToOneField(Payment, on_delete=models.CASCADE, related_name="refund")
    reason = models.TextField()
    amount = models.PositiveIntegerField()
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="Requested", db_index=True)
    processed_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        app_label = "academy"
