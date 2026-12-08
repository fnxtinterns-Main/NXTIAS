"""Tests for public pages, SEO, legal routes, 301 redirects, and named URL resolution."""

from django.test import Client, override_settings
from django.urls import reverse

from academy.models import ClassSession, Course, Recording


def test_courses_catalogue_filters_and_pagination():
    client = Client()
    res = client.get("/courses")
    assert res.status_code == 200
    assert Course.objects.count() == 10

    res_filtered = client.get("/courses?stage=Foundation&medium=Hindi")
    assert res_filtered.status_code == 200
    assert b"Sankalp" in res_filtered.content


def test_course_detail_and_json_ld():
    client = Client()
    course = Course.objects.first()
    res = client.get(f"/courses/{course.slug}")
    assert res.status_code == 200
    assert b"application/ld+json" in res.content


def test_classes_schedule_ics_and_recording_progress():
    from django.contrib.auth.models import User
    from academy.models import Enrollment, RecordingProgress

    client = Client()
    res = client.get("/classes?mode=Live")
    assert res.status_code == 200

    session = ClassSession.objects.first()
    res_ics = client.get(f"/classes/{session.id}/ics")
    assert res_ics.status_code == 200
    assert res_ics["Content-Type"] == "text/calendar"
    assert b"BEGIN:VCALENDAR" in res_ics.content

    rec = Recording.objects.filter(session__batch__enrollments__user__username="aarav_ias").first()
    assert rec is not None
    # Anonymous cannot track recording progress
    assert client.post(f"/student/recordings/{rec.id}/progress", {"minutes": 30}).status_code == 302

    # Enrolled student tracks per-user progress without mutating global Recording
    student = User.objects.get(username="aarav_ias")
    client.force_login(student)
    old_global = rec.watched_seconds
    res_prog = client.post(f"/student/recordings/{rec.id}/progress", {"minutes": 30})
    assert res_prog.status_code == 200
    rec.refresh_from_db()
    assert rec.watched_seconds == old_global
    rp = RecordingProgress.objects.get(user=student, recording=rec)
    assert rp.watched_seconds >= 1800

    # Second student not enrolled gets 403
    other = User.objects.create_user(username="unenrolled_stu", email="un@example.com", password="Password123!")
    client.force_login(other)
    assert client.post(f"/student/recordings/{rec.id}/progress", {"minutes": 15}).status_code == 403


def test_public_pages_current_affairs_resources_about_contact_and_legal():
    client = Client()
    for path in (
        "/",
        "/current-affairs",
        "/resources",
        "/about",
        "/contact",
        "/privacy-policy",
        "/terms",
        "/refund-policy",
        "/grievance",
    ):
        assert client.get(path).status_code == 200

    res_post = client.post(
        "/contact",
        {
            "full_name": "Rohan Gupta",
            "email": "rohan@example.com",
            "phone": "+919876543210",
            "preferred_mode": "Online Live",
        },
    )
    assert res_post.status_code == 302


def test_sitemap_robots_and_debug_demo_gate():
    client = Client()
    res_sm = client.get("/sitemap.xml")
    assert res_sm.status_code == 200
    assert b"<urlset" in res_sm.content

    res_rb = client.get("/robots.txt")
    assert res_rb.status_code == 200
    assert b"Sitemap:" in res_rb.content
    assert b"Disallow: /manage" in res_rb.content

    with override_settings(DEBUG=False):
        res_blocked = client.post("/login", {"action": "demo_admin"})
        assert res_blocked.status_code == 403


def test_css_architecture_uses_tokens_and_app_min(settings):
    from pathlib import Path

    css_dir = Path(settings.FRONTEND_DIR) / "static" / "css"
    assert (css_dir / "tokens.css").exists()
    assert (css_dir / "app.min.css").exists()
    assert not (css_dir / "style.css").exists()


def test_slashless_urls_and_named_urls_reverse():
    client = Client()

    slash_res = client.get("/courses/")
    assert slash_res.status_code == 301
    assert slash_res.url == "/courses"

    assert reverse("public:home") == "/"
    assert reverse("student:dashboard") == "/student/dashboard"
    assert reverse("teacher:dashboard") == "/teacher/dashboard"
    assert reverse("manage:dashboard") == "/manage/dashboard"
    assert reverse("api:jwt_admin_stats") == "/api/auth/admin-stats"


def test_custom_admin_url_and_robots_txt_hides_admin(settings):
    client = Client()
    robots = client.get("/robots.txt")
    assert robots.status_code == 200
    assert "/admin" not in robots.content.decode()

    with override_settings(ADMIN_URL_PATH="secret-portal-99/"):
        res = client.get("/secret-portal-99/")
        assert res.status_code != 301


def test_no_inline_event_handlers_in_templates(settings):
    import re
    from pathlib import Path

    tpl_dir = Path(settings.FRONTEND_DIR) / "templates"
    inline_re = re.compile(r"\bon[a-z]+\s*=", re.IGNORECASE)
    offenders = []
    for html_file in tpl_dir.rglob("*.html"):
        text = html_file.read_text(encoding="utf-8")
        if inline_re.search(text):
            offenders.append(str(html_file))
    assert offenders == []


def test_rate_limit_works_with_configured_cache():
    from django.core.cache import cache
    from django.http import HttpResponse
    from django.test import RequestFactory
    from academy.shared.security import rate_limit

    cache.clear()
    rf = RequestFactory()

    @rate_limit("test_rl_scope", limit=2, window_seconds=60)
    def dummy_view(request):
        return HttpResponse("ok")

    req = rf.get("/", REMOTE_ADDR="10.10.10.10")
    assert dummy_view(req).status_code == 200
    assert dummy_view(req).status_code == 200
    assert dummy_view(req).status_code == 429


def test_hindi_toggle_translates_public_pages():
    client = Client()
    res_en = client.get("/")
    assert res_en.status_code == 200
    assert b"Explore Courses" in res_en.content

    client.get("/toggle-lang")
    res_hi = client.get("/")
    assert res_hi.status_code == 200
    assert "कोर्स देखें".encode("utf-8") in res_hi.content
    assert "करेंट अफेयर्स".encode("utf-8") in res_hi.content


def test_healthz_returns_200_with_db_and_cache():
    client = Client()
    res = client.get("/healthz")
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "ok"
    assert data["db"] == "ok"
    assert data["cache"] == "ok"
