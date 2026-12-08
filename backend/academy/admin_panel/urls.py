"""URL configuration for admin management panel."""

from django.urls import path

from . import (
    audit_logs,
    batches,
    coupons,
    courses,
    current_affairs_cms,
    dashboard,
    demo_bookings,
    refunds,
    roles,
    sessions,
    testimonials,
)

app_name = "manage"

urlpatterns = [
    path("dashboard", dashboard.admin_dashboard, name="dashboard"),
    path("demo-bookings", demo_bookings.demo_bookings_view, name="demo_bookings"),
    path("testimonials", testimonials.testimonials_view, name="testimonials"),
    path("courses/create", courses.create_course, name="create_course"),
    path("batches/create", batches.create_batch, name="create_batch"),
    path("sessions/create", sessions.create_session, name="create_session"),
    path("coupons/create", coupons.create_coupon, name="create_coupon"),
    path("refunds/process", refunds.process_refund, name="process_refund"),
    path("articles/publish", current_affairs_cms.publish_article, name="publish_article"),
    path("roles/update", roles.update_role, name="update_role"),
    path("audit-logs", audit_logs.audit_logs_view, name="audit_logs"),
]
