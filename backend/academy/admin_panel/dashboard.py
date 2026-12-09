"""Admin Control Deck dashboard view."""

import json

from django.contrib.auth.models import User
from django.db.models import Count, Sum
from django.shortcuts import redirect, render

from academy.models import (
    AuditLog,
    Batch,
    CBTSubmission,
    ClassSession,
    Coupon,
    Course,
    Enrollment,
    Faculty,
    Payment,
)
from academy.shared.common import base_context
from academy.shared.permissions import admin_required

from .batches import create_batch
from .coupons import create_coupon
from .courses import create_course
from .current_affairs_cms import publish_article
from .refunds import process_refund
from .roles import update_role
from .sessions import create_session

_ACTION_MAP = {
    "create_course": create_course,
    "create_batch": create_batch,
    "create_session": create_session,
    "create_coupon": create_coupon,
    "publish_article": publish_article,
    "process_refund": process_refund,
    "update_role": update_role,
}


@admin_required
def admin_dashboard(request):
    if request.method == "POST":
        handler = _ACTION_MAP.get(request.POST.get("action", ""))
        if handler:
            return handler(request)
        return redirect("/manage/dashboard")

    ctx = base_context(request)
    total_revenue = Payment.objects.filter(status="Paid").aggregate(total=Sum("amount"))["total"] or 0
    total_enrollments = Enrollment.objects.count()
    total_users = User.objects.count() or 1
    conversion_rate = round((total_enrollments / total_users) * 100, 1)
    stage_stats = list(Course.objects.values("stage").annotate(cnt=Count("id")).order_by("stage"))
    chart_labels_json = json.dumps([s["stage"] for s in stage_stats] or ["Foundation"])
    chart_values_json = json.dumps([s["cnt"] for s in stage_stats] or [0])
    referral_stats = list(
        Payment.objects.filter(status="Paid")
        .exclude(referral_code="")
        .values("referral_code")
        .annotate(admissions=Count("id"), revenue=Sum("amount"))
        .order_by("-revenue")[:8]
    )
    coupon_stats = list(
        Payment.objects.filter(status="Paid")
        .exclude(coupon_code="")
        .values("coupon_code")
        .annotate(admissions=Count("id"), revenue=Sum("amount"))
        .order_by("-revenue")[:8]
    )

    ctx.update(
        {
            "total_courses": Course.objects.count(),
            "total_batches": Batch.objects.count(),
            "total_sessions": ClassSession.objects.count(),
            "total_enrollments": total_enrollments,
            "total_revenue": total_revenue,
            "conversion_rate": conversion_rate,
            "chart_labels_json": chart_labels_json,
            "chart_values_json": chart_values_json,
            "referral_stats": referral_stats,
            "coupon_stats": coupon_stats,
            "total_cbt": CBTSubmission.objects.count(),
            "courses": Course.objects.prefetch_related("batches").all(),
            "batches": Batch.objects.select_related("course").all(),
            "faculty_list": Faculty.objects.all(),
            "recent_payments": Payment.objects.select_related("enrollment__user", "enrollment__course").order_by(
                "-created_at"
            )[:8],
            "coupons": Coupon.objects.all(),
            "audit_logs": AuditLog.objects.select_related("actor")[:12],
            "users_list": User.objects.select_related("profile").order_by("id")[:15],
        }
    )
    return render(request, "admin_panel/dashboard.html", ctx)
