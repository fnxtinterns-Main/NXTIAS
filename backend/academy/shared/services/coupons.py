"""Coupon validation and discount calculation service."""

from typing import Tuple

from django.utils import timezone

from academy.models import Coupon, Payment


def calculate_coupon_discount(base_fee: int, coupon_code: str, user=None) -> Tuple[int, str, str]:
    """Return (discount_amount, normalized_code, message) with expiry and usage checks."""
    code = (coupon_code or "").strip().upper()
    if not code:
        return 0, "", ""
    coupon = Coupon.objects.filter(code__iexact=code, is_active=True).first()
    if not coupon:
        return 0, "", "Invalid or expired coupon code."
    if coupon.expires_at and coupon.expires_at < timezone.now():
        return 0, "", "This coupon has expired."
    if coupon.times_used >= coupon.usage_limit:
        return 0, "", "Coupon usage limit reached."
    if user and getattr(user, "is_authenticated", False):
        user_uses = Payment.objects.filter(enrollment__user=user, coupon_code=coupon.code, status="Paid").count()
        if user_uses >= coupon.per_user_limit:
            return 0, "", "You have already used this coupon."
    raw_discount = round(base_fee * (coupon.discount_percent / 100.0))
    discount = min(raw_discount, coupon.max_discount, base_fee)
    return discount, coupon.code, f"Coupon {coupon.code} applied: ₹{discount:,} saved!"
