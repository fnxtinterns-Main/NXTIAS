# Changelog — NXT IAS Platform

## [v1.1.0 — 60-30-10 Theme Update]
### Changed
- Replaced the legacy Espresso/Brass/Vellum palette across `frontend/static/css/tokens.css`, `tailwind.config.js`, `frontend/static/css/input.css`, all role/page CSS, all 61+ Django templates, `charts.js`, `enroll.js`, and `backend/academy/shared/services/invoice.py` with the 60-30-10 palette: White (`#FFFFFF`), Midnight Slate (`#253746`), Golden Accent (`#D9AC52`), Navy Highlight (`#142B4A`).
- Centralised all colour tokens in `frontend/static/css/tokens.css` (`THEME_CSS_PATH` in `nxtias/settings/base.py`) and enforced WCAG contrast rules (no gold text on white, no white text on gold, no navy text on slate).

## [v1.0.0 — R1/R2 Restructure & Production Ready]
### Changed & Restructured
- **R1 Backend Restructure:** Split monolithic `models.py` into `academy/models/` (7 domain files, 28 models) and organized views into one-file-per-page role packages (`public/`, `student/`, `teacher/`, `admin_panel/`, `api/`, `shared/`), with `301` permanent redirects for legacy URLs.
- **R2 Frontend Restructure:** Moved templates out of `templates/academy/` into `templates/{public,student,teacher,admin_panel,partials,errors,components,layouts}/`, split Teacher (8) & Admin (9) deck templates, extracted reusable components (`_navbar_public`, `_footer`, `_course_card`, `_faculty_card`, `_faq`, `_toast`, `_pagination`, `_empty_state`), replaced all template & PDF hexes with `static/css/tokens.css`, compiled `static/css/app.min.css` via `tailwind.config.js` + `package.json`, and split `app.js` into deferred role/page JS modules.
- **i18n, SEO & Ops:** Added Django `LocaleMiddleware` + compiled Hindi `.mo` translations, `Organization`/`Course`/`FAQPage`/`BreadcrumbList` JSON-LD, `/healthz/` DB+Cache endpoint, S3 signed media support, JSON rotating logs, and Ubuntu 22.04 VPS deployment configs (`deploy/`, `Dockerfile`, `docker-compose.yml`, `.github/workflows/ci.yml`).
- **Cleanup:** Rewrote `academy/api/admin_stats.py` with Django ORM and removed duplicate root `requirements.txt` (kept `requirements/{base,dev,prod}.txt`).

## [Refactoring] — Modular Routes, SQLAlchemy ORM, JWT Auth & Single CSS
### Changed & Added
- Consolidated CSS into a single centralized file `static/css/style.css` and removed `static/css/theme.css`.
- Added SQLAlchemy 2.0 ORM (`academy/database.py`, `academy/sa_models.py`) and Alembic config (`alembic.ini`, `alembic/`).
- Implemented JWT authentication & bcrypt password hashing (`academy/auth_jwt.py`, `/api/auth/register/`, `/api/auth/login/`, `/api/auth/refresh/`, `/api/auth/me/`, `/api/auth/admin-stats/`).
- Split monolithic `academy/views.py` into modular `academy/routes/` (`auth.py`, `public.py`, `courses.py`, `classes.py`, `student.py`, `decks.py`, `common.py`) and `academy/schemas.py`.

## [Phase 6] — Production Readiness & Final QA
### Added
- `backup_db` management command (`academy/management/commands/backup_db.py`) for timestamped SQLite & JSON backups.
- Updated `README.md` with Pure-Python Django architecture, commands, and production deployment checklist.

### Verified
- `manage.py collectstatic --noinput`, `manage.py check`, `manage.py backup_db`, and full `pytest` regression suite.

## [Phase 5] — Security, SEO & Performance
### Fixed & Hardened
- Fixed Invoice PDF IDOR (`/payments/<id>/invoice/`): added `@login_required` + owner/admin check (returns `403` for unauthorized users).
- Gated demo logins (`demo_student`, `demo_teacher`, `demo_admin`) behind `settings.DEBUG` only.
- Removed hardcoded guest password on checkout; replaced with random UUID secret.
- Added `validate_uploaded_file` checks for teacher video and notes uploads.
- Added protected `/classes/<id>/notes/` download endpoint gated by enrollment/role.
- Added `rate_limit` on `/login/`.

### Added
- SEO `/sitemap.xml` (`StaticViewSitemap`, `CourseSitemap`, `CurrentAffairsSitemap`) and `/robots.txt`.
- Security & SEO tests in `academy/tests.py`.

## [Phase 4] — Functional Development
### Added
- Timed CBT Test Engine (`/tests/`, `/tests/<id>/take/`, `/tests/attempt/<id>/`) with `+2.00 / -0.66` UPSC scoring.
- Student Profile & DPDPA Section 12 Erasure (`/profile/`), Student Doubts (`/doubts/`), Payment History & Notifications on `/dashboard/`.
- Per-user `RecordingProgress` tracking alongside `Recording` updates.
- Razorpay HMAC-SHA256 signature verification helpers & `/webhooks/razorpay/` endpoint.
- Teacher Doubt Resolution & CBT Test Builder on `/teacher-deck/`.
- Admin Refund processing, Current Affairs publishing, Role Management, and `AuditLog` viewer on `/admin-deck/`.

## [Phase 3] — UI/UX Redesign (Navy Blue, White & Warm Cream)
### Added
- Public pages & routes: `/current-affairs/`, `/resources/`, `/about/`, `/contact/` (with `DemoBooking` persistence).
- Seeded `CurrentAffairsArticle` entries in `seed_nxtias.py`.
- Open Graph & canonical URL meta tags in `templates/base.html`.

### Changed
- Redesigned all public pages (`home.html`, `courses.html`, `course_detail.html`, `enroll.html`, `classes.html`, `ai_pilot.html`, `human_intervention.html`, `login.html`) to Navy Blue (`#0F2547`), White (`#FFFFFF`), and Warm Cream (`#FAF7F0`).
- Upgraded Student (`/dashboard/`), Teacher (`/teacher-deck/`), and Admin (`/admin-deck/`) dashboards with responsive sidebars and reusable `_stat_card.html` components.

## [Phase 2] — Architecture Improvement
### Added
- Split settings into `nxtias/settings/base.py`, `nxtias/settings/dev.py`, and `nxtias/settings/prod.py` with environment-based secrets, logging, caching, and production security headers.
- Added normalized models in `academy/models.py` (`0003` migration): `UserProfile`, `CourseModule`, `Lesson`, `CourseMaterial`, `RecordingProgress`, `Test`, `TestQuestion`, `TestAttempt`, `TestAnswer`, `Notification`, `Doubt`, `MentorFeedback`, `Refund`, `CurrentAffairsArticle`, `DemoBooking`, `AuditLog`.
- Added `academy/security.py` with `log_audit`, `validate_uploaded_file`, and cache-backed `rate_limit`.
- Added custom `templates/404.html` and `templates/500.html` error templates.
- Created reusable UI template components under `templates/components/`.

### Changed
- Added database indexes on `Course` (`stage`, `mode`, `medium`), `ClassSession.session_date`, and `Payment.razorpay_order_id` (`unique=True`).
- Updated `manage.py`, `nxtias/wsgi.py`, and `pytest.ini` to use split settings.

## [Phase 1] — Existing Project Audit
- Audited complete folder structure, 12 existing models, security gaps (IDOR on invoices, unverified payment POST, unprotected media), UI/UX palette alignment, and missing modules.
