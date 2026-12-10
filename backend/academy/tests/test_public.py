"""Tests for public pages, SEO, legal routes, 301 redirects, and named URL resolution."""

from datetime import date, timedelta
from urllib.parse import urlsplit
from xml.etree import ElementTree

from django.test import Client, override_settings
from django.urls import reverse

from academy.models import Batch, ClassSession, Course, CurrentAffairsArticle, Recording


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


def test_sitemap_robots_and_demo_login_bypass_is_removed():
    client = Client()
    res_sm = client.get("/sitemap.xml")
    assert res_sm.status_code == 200
    assert b"<urlset" in res_sm.content
    assert res_sm["Content-Type"].startswith("application/xml")

    res_rb = client.get("/robots.txt")
    assert res_rb.status_code == 200
    assert res_rb["Content-Type"].startswith("text/plain")
    assert b"Sitemap:" in res_rb.content
    assert b"Disallow: /manage" in res_rb.content
    assert b"Disallow: /api/" in res_rb.content
    assert b"Sitemap: https://nxtias.in/sitemap.xml" in res_rb.content

    login_page = client.get("/login")
    assert b"Demo Student Login" not in login_page.content
    assert b"Demo Teacher Login" not in login_page.content
    assert b"Demo Admin Login" not in login_page.content
    with override_settings(DEBUG=False):
        res_blocked = client.post(
            "/login",
            {"action": "demo_admin", "username": "admin", "password": ""},
        )
        assert res_blocked.status_code == 400
        assert not res_blocked.wsgi_request.user.is_authenticated


def test_dynamic_sitemap_includes_only_published_accessible_content():
    client = Client()
    published_course = Course.objects.create(
        slug="sitemap-public-course",
        title="Sitemap Public Course",
        stage="Foundation",
        mode="Online",
        medium="English",
        duration="6 Months",
        fee=10000,
        description="Published course for sitemap coverage.",
    )
    public_batch = Batch.objects.create(
        course=published_course,
        name="Public sitemap batch",
        start_date=date.today(),
        timing="09:00 AM - 12:00 PM IST",
    )
    inactive_batch = Batch.objects.create(
        course=published_course,
        name="Inactive sitemap batch",
        start_date=date.today(),
        timing="01:00 PM - 04:00 PM IST",
        is_active=False,
    )
    draft_course = Course.objects.create(
        slug="sitemap-draft-course",
        title="Sitemap Draft Course",
        stage="Foundation",
        mode="Online",
        medium="English",
        duration="6 Months",
        fee=10000,
        description="Draft course must not be public.",
        is_published=False,
    )
    draft_course_batch = Batch.objects.create(
        course=draft_course,
        name="Draft course batch",
        start_date=date.today(),
        timing="09:00 AM - 12:00 PM IST",
    )
    published_article = CurrentAffairsArticle.objects.create(
        slug="sitemap-public-article",
        title="Public Article & Sitemap",
        category="Governance",
        summary="Public summary for the article.",
        content="Full article content.",
        published_date=date.today(),
    )
    draft_article = CurrentAffairsArticle.objects.create(
        slug="sitemap-draft-article",
        title="Draft Article",
        category="Governance",
        summary="Draft summary.",
        content="Draft content.",
        published_date=date.today(),
        is_published=False,
    )

    response = client.get("/sitemap.xml")
    assert response.status_code == 200
    root = ElementTree.fromstring(response.content)
    namespace = {"sm": "http://www.sitemaps.org/schemas/sitemap/0.9"}
    locations = [node.text for node in root.findall("sm:url/sm:loc", namespace)]

    assert len(locations) == len(set(locations))
    assert all(url.startswith("https://nxtias.in/") for url in locations)
    assert f"https://nxtias.in/courses/{published_course.slug}" in locations
    batch_url = f"https://nxtias.in/courses/{published_course.slug}/batches/{public_batch.id}"
    inactive_batch_url = f"https://nxtias.in/courses/{published_course.slug}/batches/{inactive_batch.id}"
    draft_batch_url = f"https://nxtias.in/courses/{draft_course.slug}/batches/{draft_course_batch.id}"
    assert batch_url in locations
    assert f"https://nxtias.in/current-affairs/{published_article.slug}" in locations
    assert not any(draft_course.slug in url or draft_article.slug in url for url in locations)
    assert inactive_batch_url not in locations
    assert draft_batch_url not in locations
    assert not any(
        urlsplit(url).path.startswith(("/manage", "/teacher/", "/student/", "/api/"))
        for url in locations
    )
    assert any(
        node.text for node in root.findall("sm:url/sm:lastmod", namespace)
    )

    for location in locations:
        assert client.get(urlsplit(location).path).status_code == 200
    assert client.get(f"/courses/{draft_course.slug}").status_code == 404
    assert client.get(urlsplit(batch_url).path).status_code == 200
    assert client.get(f"/courses/{published_course.slug}/batches/{inactive_batch.id}").status_code == 404
    assert client.get(f"/courses/{draft_course.slug}/batches/{draft_course_batch.id}").status_code == 404
    assert client.get(f"/current-affairs/{draft_article.slug}").status_code == 404

    batch_modified_at = public_batch.updated_at + timedelta(days=2)
    Batch.objects.filter(id=public_batch.id).update(updated_at=batch_modified_at)
    batch_root = ElementTree.fromstring(client.get("/sitemap.xml").content)
    batch_url_node = next(
        node for node in batch_root.findall("sm:url", namespace)
        if node.find("sm:loc", namespace).text == batch_url
    )
    assert batch_modified_at.date().isoformat() in batch_url_node.find("sm:lastmod", namespace).text

    modified_at = published_course.updated_at + timedelta(days=1)
    Course.objects.filter(id=published_course.id).update(updated_at=modified_at)
    refreshed_root = ElementTree.fromstring(client.get("/sitemap.xml").content)
    course_url = f"https://nxtias.in/courses/{published_course.slug}"
    course_url_node = next(
        node for node in refreshed_root.findall("sm:url", namespace)
        if node.find("sm:loc", namespace).text == course_url
    )
    assert modified_at.date().isoformat() in course_url_node.find("sm:lastmod", namespace).text

    published_course.delete()
    published_article.is_published = False
    published_article.save(update_fields=["is_published", "updated_at"])
    updated_root = ElementTree.fromstring(client.get("/sitemap.xml").content)
    updated_locations = [node.text for node in updated_root.findall("sm:url/sm:loc", namespace)]
    assert f"https://nxtias.in/courses/{published_course.slug}" not in updated_locations
    assert batch_url not in updated_locations
    assert f"https://nxtias.in/current-affairs/{published_article.slug}" not in updated_locations


def test_sitemap_index_is_used_when_url_limit_is_exceeded(monkeypatch):
    import academy.shared.sitemaps as sitemap_module

    monkeypatch.setattr(sitemap_module, "SITEMAP_URL_LIMIT", 1)
    client = Client()
    response = client.get("/sitemap.xml")
    root = ElementTree.fromstring(response.content)
    namespace = {"sm": "http://www.sitemaps.org/schemas/sitemap/0.9"}

    assert response.status_code == 200
    assert root.tag == "{http://www.sitemaps.org/schemas/sitemap/0.9}sitemapindex"
    locations = [node.text for node in root.findall("sm:sitemap/sm:loc", namespace)]
    assert "https://nxtias.in/sitemap/courses.xml" in locations

    child = client.get("/sitemap/courses.xml")
    assert child.status_code == 200
    assert ElementTree.fromstring(child.content).tag == "{http://www.sitemaps.org/schemas/sitemap/0.9}urlset"


def test_locked_current_affairs_detail_keeps_member_content_private():
    client = Client()
    for index in range(2):
        CurrentAffairsArticle.objects.create(
            slug=f"free-current-affairs-{index}",
            title=f"Free article {index}",
            category="Governance",
            summary="Free summary.",
            content="Free content.",
            published_date=date.today() + timedelta(days=index + 1),
        )
    locked_article = CurrentAffairsArticle.objects.create(
        slug="locked-current-affairs",
        title="Locked Current Affairs",
        category="Governance",
        summary="member-only-summary-marker",
        content="member-only-content-marker",
        published_date=date(2000, 1, 1),
    )

    response = client.get(f"/current-affairs/{locked_article.slug}")
    assert response.status_code == 200
    assert b"member-only-summary-marker" not in response.content
    assert b"member-only-content-marker" not in response.content
    assert b"Full article available to enrolled students" in response.content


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
    with override_settings(ADMIN_URL_PATH="secret-portal-99/"):
        robots = client.get("/robots.txt")
        assert robots.status_code == 200
        assert "secret-portal-99" not in robots.content.decode()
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
