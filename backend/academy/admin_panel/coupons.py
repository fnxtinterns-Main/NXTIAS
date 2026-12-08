"""Admin coupon creation & update view."""

from django.contrib import messages
from django.core.cache import cache
from django.shortcuts import redirect, render
from django.views.decorators.http import require_http_methods

from academy.models import Coupon
from academy.shared.common import base_context
from academy.shared.permissions import admin_required
from academy.shared.security import log_audit


@admin_required
@require_http_methods(["GET", "POST"])
def create_coupon(request):
    if request.method == "POST":
        code = request.POST.get("code", "").strip().upper()
        if code:
            try:
                discount_percent = int(request.POST.get("discount_percent", 15) or 15)
                max_discount = int(request.POST.get("max_discount", 5000) or 5000)
            except (TypeError, ValueError):
                messages.error(request, "Discount percent and max discount must be valid whole numbers.")
                return redirect("manage:create_coupon")
            if discount_percent < 1 or discount_percent > 100 or max_discount < 0:
                messages.error(request, "Discount percent must be 1–100 and max discount cannot be negative.")
                return redirect("manage:create_coupon")
            Coupon.objects.update_or_create(
                code=code,
                defaults={
                    "discount_percent": discount_percent,
                    "max_discount": max_discount,
                    "is_active": True,
                },
            )
            cache.delete("active_promo_coupon")
            log_audit(request, "COUPON_SAVED", "Coupon", code)
            messages.success(request, f"Coupon '{code}' saved!")
        return redirect("manage:create_coupon")

    ctx = base_context(request)
    ctx.update({"coupons": Coupon.objects.all()})
    return render(request, "admin_panel/coupons.html", ctx)
