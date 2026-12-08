# NXT IAS — Complete Security Audit Report

**Audit Date:** 2026-12-08  
**Target Repository:** `c:\Users\sachi\Desktop\NXTIAS` (Branch: `main` / `polish`, Commit: `f9ca2cb`)  
**Stack:** Django 5.2.20, Tailwind CSS, HTMX, PostgreSQL / SQLite, Redis, Gunicorn, Nginx, Docker Compose  
**Audit Scope:** Phases 1–12 (Read-Only Source Code, Config, RBAC/IDOR, Auth/JWT, API, Database, Nginx, Dependencies, and Non-Destructive Security Tests)

---

## Executive Summary & Final Security Score (Phase 12)

| Metric / Domain | Status / Count | Notes |
|---|---|---|
| **Overall Security Assessment** | **Strong Baseline (Production-Ready with Minor Hardening Needed)** | Core RBAC, Razorpay HMAC/webhook verification, protected media, CSP, and rate limiting are well implemented. |
| **Critical Issues** | **0** | No hardcoded live secrets, no SQLi, no unauthenticated admin routes, no plaintext passwords. |
| **High-Risk Issues** | **1** | Unvalidated/unverified email change on Student Profile (`student/profile.py`). |
| **Medium-Risk Issues** | **4** | JSON-LD `|safe`, Teacher attendance batch-enrollment check, Nginx dotfile/cache hardening, `DEBUG` fallback JWT secret. |
| **Low-Risk Issues** | **4** | GET logout CSRF, CSP `style-src 'unsafe-inline'`, outdated Python packages, unencrypted local `backups/` files. |
| **Informational Findings** | **3** | Registration account enumeration, `DEBUG`-gated demo login, 14-day default session age. |
| **Authentication Security** | **Strong** | Django PBKDF2/bcrypt, 10-failure 15-min lockout, per-IP/user rate limits, HttpOnly/Secure/SameSite cookies. |
| **Authorization (RBAC) Security** | **Strong** | DB-backed `@admin_required`, `@teacher_required`, `@student_required`, `@jwt_required` DB active+role check, IDOR checks on invoices/essays/notes/recordings. |
| **API Security** | **Strong** | JSON schema validation, per-IP rate limits on register/login/OTP send/verify, ORM-parameterized queries. |
| **Secret Leakage Status** | **Clean** | No `.env` file in repo; `.gitignore` excludes `.env`, `backups/`, `logs/`, `node_modules/`. No live keys in JS or code. |
| **Deployment Security** | **Good (Hardening Recommended)** | `prod.py` enforces `DEBUG=False`, `HSTS`, `X_FRAME_OPTIONS=DENY`, custom `DJANGO_ADMIN_URL`, non-root Docker user; Nginx needs dotfile block + `nxtias.conf` cache update. |

---

## Detailed Findings (Phase 11)

### 1. Critical Vulnerabilities
*None identified.*

---

### 2. High-Risk Vulnerabilities

#### [HIGH-01] Unverified & Unvalidated Email Change on Student Profile
- **Severity:** High
- **File Path:** `backend/academy/student/profile.py`
- **Line Number:** `L24–L26`
- **Technical Explanation:** `student_profile` updates `request.user.email = request.POST.get("email", request.user.email).strip()` directly without validating email syntax, checking uniqueness (`User.objects.filter(email__iexact=...)`), or resetting `profile.email_verified = False`.
- **Potential Impact:** A student can change their email to another user's email address (causing ambiguity in `authenticate_user_identifier` at `public/login.py:L47`, which looks up users by `email__iexact`) or replace a verified email with an unverified/typo address while keeping `email_verified=True` for Razorpay checkout (`public/enroll.py:L31`).
- **Reproduction Steps (Non-Destructive):**
  1. Log in as a verified student and navigate to `/student/profile`.
  2. Submit the profile form with `email` set to an existing user's email or an unverified address.
  3. Inspect `User.email` and `UserProfile.email_verified` — `email` updates while `email_verified` remains `True`.
- **Recommended Fix:**
  1. Validate format with `django.core.validators.validate_email`.
  2. Reject duplicate emails (`User.objects.filter(email__iexact=new_email).exclude(id=request.user.id).exists()`).
  3. If `new_email.lower() != old_email.lower()`, set `profile.email_verified = False` and send a new verification email via `create_email_verification_token` + `send_verification_email`.
- **Verification Procedure:** Add a test in `test_student.py` / `test_security.py` asserting duplicate email returns an error and changing to a new email resets `email_verified=False`.

---

### 3. Medium-Risk Vulnerabilities

#### [MED-01] JSON-LD `<script>` Uses `|safe` Without `json_script`
- **Severity:** Medium
- **File Path:** `frontend/templates/public/course_detail.html` (and `backend/academy/public/course_detail.py`)
- **Line Number:** `course_detail.html:L9`, `course_detail.py:L18–L30`
- **Technical Explanation:** `schema_json` is serialized with `json.dumps(...)` and rendered raw via `{{ schema_json|safe }}` inside `<script type="application/ld+json">`. `json.dumps()` does not escape `</script>` by default.
- **Potential Impact:** If an admin-editable `Course.title` or `Course.description` ever contained `</script><script>...`, the browser would close the JSON-LD tag early (Stored XSS risk, partially mitigated by strict `script-src` CSP).
- **Reproduction Steps (Non-Destructive):** Inspect `frontend/templates/public/course_detail.html:L9` and `backend/academy/public/course_detail.py:L18–L30`.
- **Recommended Fix:** Pass the Python dict `schema_data` to the template and render it using Django's built-in `{{ schema_data|json_script:"course-schema" }}` (which safely escapes `<`, `>`, and `&`), or escape `</` in `json.dumps`.
- **Verification Procedure:** Verify rendered `/courses/<slug>` HTML escapes `<` as `\u003C` inside the JSON-LD script block and CSP/tests pass.

#### [MED-02] Teacher Attendance Marking Does Not Verify Batch Enrollment
- **Severity:** Medium
- **File Path:** `backend/academy/teacher/attendance.py`
- **Line Number:** `L23–L28` (and `L41–L42`)
- **Technical Explanation:** `mark_attendance` verifies that `session` belongs to the logged-in teacher (`session.faculty_id == fac.id`), but does not check whether the target `student` (`user_id`) has an `Active` enrollment in `session.batch`. If `batch_ids` has no active students, `L41–L42` falls back to listing non-staff users.
- **Potential Impact:** A teacher can record attendance for a student who is not enrolled in that batch (or for an unintended user ID), affecting `study_streak` and `attendance_pct` metrics.
- **Reproduction Steps (Non-Destructive):** While logged in as a teacher, POST `session_id` (teacher's own session) and `user_id` of a student not enrolled in `session.batch` to `/teacher/attendance`.
- **Recommended Fix:** Verify `Enrollment.objects.filter(user=student, batch=session.batch, status="Active").exists()` before calling `Attendance.objects.update_or_create(...)` and remove the non-enrolled fallback query on `L41–L42`.
- **Verification Procedure:** Verify POSTing an unenrolled `user_id` returns `403 Forbidden` or validation error.

#### [MED-03] Nginx Configs Lack Explicit Dotfile/Backup Block & `nxtias.conf` Keeps 30d `immutable` Static Cache
- **Severity:** Medium
- **File Path:** `deploy/nginx/nxtias.conf` (`L28–L32`), `deploy/nginx/nxtias.compose.conf` (`L16–L35`)
- **Line Number:** `nxtias.conf:L28–L32`, `nxtias.compose.conf:L16–L35`
- **Technical Explanation:** Neither Nginx server block includes `server_tokens off;` or an explicit `location ~ /\.(?!well-known) { deny all; }` rule (though Gunicorn currently returns 404 for unknown paths). Additionally, `nxtias.conf` still serves unhashed `/static/` assets with `expires 30d; add_header Cache-Control "public, immutable";` (unlike `nxtias.compose.conf`, which was updated to `1h` + `must-revalidate`).
- **Potential Impact:** Without explicit Nginx dotfile denial, future static alias misconfigurations could expose dotfiles; `nxtias.conf`'s 30-day `immutable` header causes stale CSS/JS on non-Docker VPS deploys.
- **Reproduction Steps (Non-Destructive):** Inspect `deploy/nginx/nxtias.conf` and `deploy/nginx/nxtias.compose.conf`.
- **Recommended Fix:** Add `server_tokens off;` and `location ~ /\.(?!well-known) { deny all; }` to both Nginx configs, and align `nxtias.conf` `/static/` caching to `expires 1h; add_header Cache-Control "public, must-revalidate";`.
- **Verification Procedure:** Run `nginx -t` in Docker/VPS and verify `curl -I https://nxtias.in/.env` returns `403` and `Server` header omits version.

#### [MED-04] Static Dev Fallback JWT Secret When `DEBUG=True`
- **Severity:** Medium
- **File Path:** `backend/academy/shared/auth_jwt.py`
- **Line Number:** `L19–L26`
- **Technical Explanation:** When `JWT_SECRET_KEY` is unset and `DEBUG=True`, `get_jwt_secret()` returns the hardcoded string `"nxtias-dev-only-jwt-secret-key-min-32-bytes"`.
- **Potential Impact:** Production (`nxtias.settings.prod`) sets `DEBUG=False` and raises `RuntimeError`, which prevents this in prod. However, if a staging/VPS instance ever runs with `dev.py` (`DEBUG=True`), anyone reading the repo could forge JWT tokens.
- **Reproduction Steps (Non-Destructive):** Inspect `backend/academy/shared/auth_jwt.py:L19–L26`.
- **Recommended Fix:** Generate an ephemeral random per-process secret (`secrets.token_urlsafe(32)`) in dev when `JWT_SECRET_KEY` is unset (or require `JWT_SECRET_KEY` in `.env.example` / `.env`), instead of a fixed string in source code.
- **Verification Procedure:** Run `pytest -q academy/tests/test_security.py` to confirm JWT tests continue passing.

---

### 4. Low-Risk Vulnerabilities

#### [LOW-01] GET-Based Logout Allows Cross-Site Logout CSRF
- **Severity:** Low
- **File Path:** `backend/academy/public/login.py`
- **Line Number:** `L228–L232`
- **Technical Explanation:** `logout_view` accepts `GET` requests without `@require_POST`.
- **Recommended Fix:** Convert navbar/drawer logout links to a small `<form method="post" action="{% url 'public:logout' %}">` with `{% csrf_token %}` and decorate `logout_view` with `@require_POST`.

#### [LOW-02] CSP `style-src` Allows `'unsafe-inline'`
- **Severity:** Low
- **File Path:** `backend/nxtias/settings/base.py`
- **Line Number:** `L151`
- **Technical Explanation:** `CONTENT_SECURITY_POLICY["DIRECTIVES"]["style-src"]` includes `"'unsafe-inline'"`. (`script-src` is strictly `'self'` and `https://checkout.razorpay.com`.)
- **Recommended Fix:** Audit templates for inline `style="..."` attributes (if any), move them to CSS classes, and remove `'unsafe-inline'` from `style-src` if feasible without breaking HTMX/Razorpay UI.

#### [LOW-03] Outdated Python Packages in Virtual Environment
- **Severity:** Low
- **File Path:** `backend/requirements/base.txt`, `backend/requirements/prod.txt`, `backend/requirements/dev.txt`
- **Technical Explanation:** `pip list --outdated` reported minor/patch updates available: `psycopg` / `psycopg-binary` `3.2.6 -> 3.3.10`, `reportlab` `5.1.0 -> 5.1.3`, `pytest` `8.3.4 -> 9.2.0`, `pip` `21.2.3 -> 26.3`, `setuptools` `57.4.0 -> 84.2.1`.
- **Recommended Fix:** Upgrade `psycopg[binary]` and `reportlab` to latest patched versions and run `pip-audit` in CI.

#### [LOW-04] Unencrypted Local SQLite/JSON Backups in `backups/`
- **Severity:** Low
- **File Path:** `backups/` (`db_backup_20261203_153143.sqlite3`, `data_backup_*.json`)
- **Technical Explanation:** 15 local backup files exist on disk. They are properly excluded by `.gitignore` (`backups/`), so they are not in Git, but they are unencrypted on the local machine.
- **Recommended Fix:** Ensure `backups/` is never mounted inside Nginx public locations on VPS and encrypt offsite backups (e.g., `gpg` or encrypted S3 bucket).

---

### 5. Informational Findings

1. **Registration Account Enumeration (`public/login.py:L121–L126`, `api/auth.py:L47–L50`):** Registration returns explicit `"Username already exists."` / `"This email is already registered."` messages. Standard UX tradeoff; rate-limited to 5 req/min per IP.
2. **Demo Login Endpoints (`public/login.py:L69–L112`):** `demo_student`, `demo_admin`, `demo_teacher` are present in `login_view` and strictly blocked with `403 Forbidden` whenever `settings.DEBUG` is `False`.
3. **Default Session Cookie Lifetime (`nxtias/settings/base.py`):** Uses Django's default `SESSION_COOKIE_AGE` (14 days). Consider reducing idle timeout for staff/admin sessions.

---

## Domain Security Checklists (Phase 11)

### Admin Panel Security (`/manage/*` & `DJANGO_ADMIN_URL`)
- [x] Every `/manage/*` route is protected by `@admin_required` (`is_staff` / `is_superuser`).
- [x] Django Admin URL is configurable via `DJANGO_ADMIN_URL` and `prod.py` forbids default `"admin/"`.
- [x] Admin cannot demote their own admin account (`roles.py:L73`).
- [x] Razorpay refunds use `transaction.atomic()` + `select_for_update()` and release batch seats.
- [x] Audit logging (`AuditLog`) records course/batch/coupon/refund/role/permission-denied events.

### Teacher Panel Security (`/teacher/*`)
- [x] Every `/teacher/*` route is protected by `@teacher_required` (requires `Faculty` group; students/anon get `403`/`302`).
- [x] Session ownership (`session.faculty_id == fac.id`) enforced on `go_live`, `end_live`, `notes`, `recordings`, `attendance`.
- [x] Course ownership enforced on `resolve_doubt` (`doubt.course.faculty.filter(id=fac.id)`).
- [x] Mains review scoped to assigned mentor (`sub.mentor_name == fac.name` or existing feedback).
- [x] File uploads validated by extension, size, and magic bytes (`validate_uploaded_file`).
- [ ] **Action Needed (`MED-02`):** Enforce `Enrollment(batch=session.batch, status="Active")` check in `teacher/attendance.py`.

### Student Panel Security (`/student/*`)
- [x] Every `/student/*` route is protected by `@student_required`.
- [x] IDOR protection verified on `download_invoice_pdf`, `download_session_notes`, `stream_recording_video`, `watch_recording`, `update_recording_progress`, `download_checked_pdf`, `download_answer_file`, `test_result`.
- [x] Protected media served via `FileResponse` (dev) or Nginx internal `X-Accel-Redirect` (`/protected-media/`).
- [x] Checkout enrollment checks email verification, active enrollment uniqueness, seat capacity, and server-side Razorpay HMAC-SHA256 signature.
- [ ] **Action Needed (`HIGH-01`):** Validate/unique-check email and reset `email_verified=False` on email change in `student/profile.py`.

### API Security (`/api/*`)
- [x] `api_jwt_login`, `api_jwt_register`, `api_send_otp`, `api_verify_otp` all enforce per-IP `@rate_limit`.
- [x] `jwt_required` re-queries `User` from DB, verifies `user.is_active`, and checks DB role.
- [x] All ORM queries are parameterized (no raw SQL string interpolation; only `healthz` executes `"SELECT 1"`).
- [x] Razorpay webhook verifies `X-Razorpay-Signature` via `hmac.compare_digest`.

### Server & Nginx Security
- [x] `prod.py` enforces `DEBUG=False`, `SESSION_COOKIE_SECURE`, `CSRF_COOKIE_SECURE`, `SESSION_COOKIE_HTTPONLY`, `SECURE_HSTS_SECONDS=31536000`, `X_FRAME_OPTIONS="DENY"`.
- [x] `Dockerfile` runs as non-root `app` user.
- [x] `/protected-media/` marked `internal;` in both Nginx configs.
- [ ] **Action Needed (`MED-03`):** Add `server_tokens off;` + `location ~ /\.(?!well-known) { deny all; }` to Nginx configs, and align `nxtias.conf` static cache headers.

### Secret Leakage Audit
- [x] `.env` not committed; `.gitignore` excludes `.env`, `.env.*`, `backups/`, `logs/`, `node_modules/`.
- [x] No hardcoded Razorpay, Gemini, PostgreSQL, Redis, or SMTP secrets in backend or `frontend/static/js/`.
- [x] Past `node_modules/` large-file history removed from `main`/`polish` (`f9ca2cb`).
- [ ] **Action Needed (`MED-04`):** Replace static dev fallback string in `auth_jwt.py:L25` with ephemeral random token when `DEBUG=True`.

---

## Non-Destructive Security Testing Summary (Phase 10)
- **Command Run:** `pytest -q academy/tests/test_security.py`
- **Result:** **10 passed in 10.58s** (covering unauthenticated `302` redirects, Student/Teacher/Admin `403` role matrix isolation, bcrypt hashing, JWT registration/login/refresh/admin-stats RBAC, OTP rate limiting, and password reset flow).

---

*End of Read-Only Security Audit Report. Awaiting your approval before applying any fixes.*
