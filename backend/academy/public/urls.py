"""URL configuration for public pages."""

from django.conf import settings
from django.contrib.auth import views as auth_views
from django.urls import path, reverse_lazy

from academy.shared.common import toggle_language

from . import (
    about,
    ai_pilot,
    batch_detail,
    classes,
    contact,
    course_detail,
    courses,
    current_affairs,
    enroll,
    home,
    legal,
    login,
    mains,
    oauth,
    resources,
)

app_name = "public"

urlpatterns = [
    path("", home.home, name="home"),
    path("about", about.about_us, name="about_us"),
    path("contact", contact.contact_us, name="contact_us"),
    path("toggle-lang", toggle_language, name="toggle_language"),
    path("current-affairs", current_affairs.current_affairs, name="current_affairs"),
    path("current-affairs/<int:article_id>/bookmark", current_affairs.toggle_bookmark, name="toggle_bookmark"),
    path("current-affairs/<slug:slug>", current_affairs.current_affairs_detail, name="current_affairs_detail"),
    path("resources", resources.free_resources, name="free_resources"),
    path("courses", courses.course_list, name="course_list"),
    path("courses/<slug:slug>", course_detail.course_detail, name="course_detail"),
    path("courses/<slug:slug>/batches/<int:batch_id>", batch_detail.batch_detail, name="batch_detail"),
    path("courses/<slug:slug>/poster", courses.course_poster, name="course_poster"),
    path("courses/<slug:slug>/enroll", enroll.course_enroll, name="course_enroll"),
    path("courses/<slug:slug>/enroll/create-order", enroll.create_razorpay_order, name="create_razorpay_order"),
    path("courses/<slug:slug>/enroll/verify", enroll.verify_razorpay_payment, name="verify_razorpay_payment"),
    path("classes", classes.class_schedule, name="class_schedule"),
    path("classes/<int:session_id>/ics", classes.download_session_ics, name="download_session_ics"),
    path("ai-pilot", ai_pilot.ai_pilot, name="ai_pilot"),
    path("human-intervention", mains.human_intervention, name="human_intervention"),
    path("human-intervention/status/<int:submission_id>", mains.essay_status_partial, name="essay_status_partial"),
    path("login", login.login_view, name="login"),
    path(settings.ADMIN_LOGIN_PATH, login.admin_login_view, name="admin_login"),
    path("logout", login.logout_view, name="logout"),
    path("oauth/login", oauth.oauth_login_view, name="oauth_login"),
    path("oauth/callback", oauth.oauth_callback_view, name="oauth_callback"),
    path("verify-email/<str:token>", login.verify_email_view, name="verify_email"),
    path("privacy-policy", legal.privacy_policy, name="privacy_policy"),
    path("terms", legal.terms_of_use, name="terms_of_use"),
    path("refund-policy", legal.refund_policy, name="refund_policy"),
    path("grievance", legal.grievance_officer, name="grievance_officer"),
    path(
        "password-reset",
        auth_views.PasswordResetView.as_view(
            email_template_name="registration/password_reset_email.html",
            success_url=reverse_lazy("public:password_reset_done"),
        ),
        name="password_reset",
    ),
    path("password-reset/done", auth_views.PasswordResetDoneView.as_view(), name="password_reset_done"),
    path(
        "reset/<uidb64>/<token>",
        auth_views.PasswordResetConfirmView.as_view(
            success_url=reverse_lazy("public:password_reset_complete")
        ),
        name="password_reset_confirm",
    ),
    path("reset/done", auth_views.PasswordResetCompleteView.as_view(), name="password_reset_complete"),
]
