# NXT IAS — UPSC CSE Hybrid Coaching & LMS Platform

> **Learn • Lead • Serve**  
> Production-ready **Django 5.2 + Tailwind CSS + HTMX** UPSC Civil Services coaching platform (Futurenxt Edutech Pvt. Ltd., New Delhi).

---

## Architecture & Tech Stack
- **Backend & Web Framework:** Python 3.11+, Django 5.2.20 (`nxtias/settings/{base,dev,prod}.py`), role-wise packages (`academy/{public,student,teacher,admin_panel,api,shared,models,tests}/`)
- **Frontend:** Django Templates (`templates/{public,student,teacher,admin_panel,partials,errors,components,layouts}/`) + Compiled Tailwind CSS (`static/css/tokens.css`, `static/css/app.min.css`) + HTMX + role-wise deferred JS (`static/js/`)
- **Theme:** 60-30-10 Palette — White (`#FFFFFF`), Midnight Slate (`#253746`), Golden Accent (`#D9AC52`), Navy Highlight (`#142B4A`) • Fonts: Playfair Display, Inter, Noto Sans Devanagari (Hindi i18n)
- **Database & Cache:** SQLite (dev) / PostgreSQL + Redis (prod via `DATABASE_URL` & `REDIS_URL`)
- **Payments, AI & PDF:** Razorpay (HMAC-SHA256 + idempotent webhook), async Gemini 2.5 Flash + Pydantic validation (`ThreadPoolExecutor` worker + HTMX polling), ReportLab GST Tax Invoices (`SAC 999293`)
- **Security:** Database-backed RBAC (`@student_required`, `@teacher_required`, `@admin_required`), protected media (`X-Accel-Redirect` / `FileResponse`) + magic-byte upload validation, IDOR-protected invoices/notes/essays/CBT attempts, CSP (`django-csp`), per-IP & per-account rate limiting + lockout, email verification, `AuditLog`, DPDPA 2023 consent & Section 12 erasure

---

## Key Routes
- **Public (`public:`):** `/`, `/courses/`, `/courses/<slug>/`, `/courses/<slug>/enroll/`, `/classes/`, `/current-affairs/`, `/resources/`, `/ai-pilot/` (Prelims Practice), `/human-intervention/`, `/about/`, `/contact/`, `/login/`, `/verify-email/<token>/`, `/privacy-policy/`, `/terms/`, `/refund-policy/`, `/grievance/`
- **Student (`student:`):** `/student/dashboard/`, `/student/tests/`, `/student/tests/<id>/take/`, `/student/invoices/`, `/student/doubts/`, `/student/profile/`
- **Teacher (`teacher:`):** `/teacher/dashboard/` (Go Live, Recordings, Notes, Bulk Attendance, Mains Review, Doubts, CBT Test Builder)
- **Admin (`manage:`):** `/manage/dashboard/` (Analytics, Courses/Batches/Sessions/Coupons CRUD, Razorpay Refunds, Current Affairs CMS, Roles, Audit Logs + CSV export)
- **API & Ops (`api:`):** `/api/auth/*`, `/api/otp/*`, `/healthz/`, `/sitemap.xml`, `/robots.txt`

---

## Local Setup & Commands

```powershell
# 1. Create virtual environment & install dependencies
python -m venv .venv
.\.venv\Scripts\pip.exe install -r backend\requirements\dev.txt

# 2. Apply migrations & seed sample data (from backend/)
cd backend
..\.venv\Scripts\python.exe manage.py migrate
..\.venv\Scripts\python.exe manage.py seed_nxtias

# 3. Build Tailwind CSS (from repo root, optional when editing templates/CSS)
npm install
npm run build:css

# 4. Run development server & test suite (from backend/)
..\.venv\Scripts\python.exe manage.py runserver 8001
..\.venv\Scripts\pytest.exe -q
```

See [deploy/README_DEPLOY.md](deploy/README_DEPLOY.md) for Docker Compose & Ubuntu 22.04 VPS deployment (`Nginx + Gunicorn + PostgreSQL + Redis`).
