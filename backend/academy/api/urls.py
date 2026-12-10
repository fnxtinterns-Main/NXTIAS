"""URL configuration for JWT, OTP, and webhook REST APIs."""

from django.urls import path

from academy.shared.payments import razorpay_webhook

from . import admin_stats, auth

app_name = "api"

urlpatterns = [
    path("auth/login", auth.api_jwt_login, name="jwt_login"),
    path("auth/logout", auth.api_jwt_logout, name="jwt_logout"),
    path("auth/refresh", auth.api_jwt_refresh, name="jwt_refresh"),
    path("auth/oauth/token", auth.api_oauth_token, name="oauth_token"),
    path("auth/me", auth.api_jwt_me, name="jwt_me"),
    path("auth/session", auth.api_session_status, name="session_status"),
    path("auth/admin-stats", admin_stats.api_jwt_admin_stats, name="jwt_admin_stats"),
    path("otp/send", auth.api_send_otp, name="send_otp"),
    path("otp/verify", auth.api_verify_otp, name="verify_otp"),
    path("webhooks/razorpay", razorpay_webhook, name="razorpay_webhook"),
]
