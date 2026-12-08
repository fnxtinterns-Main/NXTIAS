# NXT IAS — Final Launch Readiness & Quality Gate Report

**Project:** NXT IAS (Futurenxt Edutech Pvt. Ltd., New Delhi)  
**Target Domain:** `https://nxtias.in`  
**Stack:** Django 5.2 + Django Templates + Tailwind (`static/css/style.css`) + HTMX + PostgreSQL + Redis + Razorpay + Gemini AI + SQLAlchemy (`/api/auth/admin-stats/`)  
**Branch:** `restructure`

---

## 1. PASS / FAIL / PENDING Gate Summary

| Gate | Check | Status | Observed Evidence / Notes |
|---|---|---|---|
| **R5.1** | Django `makemigrations --check --dry-run` | **PASS** | `No changes detected` across all 28 models in `academy/models/` |
| **R5.1** | `manage.py check --deploy --fail-level WARNING` | **PASS** | `System check identified no issues (0 silenced)` with `nxtias.settings.prod` |
| **R5.1** | `pytest -q` (Role, Payment, Security, AI, Public, Student, Teacher, Admin) | **PASS** | All 31 tests in `academy/tests/` passing |
| **R5.1** | `pytest --cov=academy (>= 80%)` | **PENDING (Tool Missing)** | `pytest-cov` is not installed in `.venv` (`pip install pytest-cov` required) |
| **R5.1** | Playwright E2E + Mobile Viewport Screenshots | **PENDING (Tool/Browser)** | `playwright` not installed; Chrome DevTools MCP had no active `DevToolsActivePort` |
| **R5.1** | `pip-audit` / `npm audit` | **PENDING (Tool Missing)** | `pip-audit` not installed in `.venv`; `node_modules/` is legacy & gitignored |
| **R5.1** | Locust 200 concurrent users (`p95 < 800 ms`) | **PENDING (Pre-Launch VPS)** | `locust` not installed; run against staging/VPS before T-0 |
| **R5.2** | Role x URL Matrix (`public`, `student`, `teacher`, `manage`, `api`) | **PASS** | Verified via `test_role_matrix_access_control` & `test_bcrypt_and_jwt_auth_flow` |
| **R5.2** | IDOR Protection (Invoice PDF, Notes, Essay status, TestAttempt) | **PASS** | Verified via `test_invoice_pdf_idor_protection`, `test_r5_2_idor_notes_essay_and_upload_double_ext_svg`, `test_cbt_test_engine_scoring_and_result_and_idor` |
| **R5.2** | File Upload Validation (`.exe`, double ext `.pdf.exe`, `.svg` XSS) | **PASS** | Rejected cleanly in `test_upload_validation_rejects_executable` & `test_r5_2_idor_notes_essay_and_upload_double_ext_svg` |
| **R5.2** | Brute-force Rate Limits (`/login/` 30/min, `/api/otp/send/` 5/hr) | **PASS** | HTTP 429 verified in `test_r5_2_xss_escaping_and_login_bruteforce_rate_limit` & `test_otp_send_verify_rate_limit_and_password_reset` |
| **R5.2** | CSRF, XSS Escaping, Hidden Admin URL, `DEBUG=False`, HTTPS headers | **PASS** | Verified in `test_r5_2_xss_escaping_and_login_bruteforce_rate_limit`, `test_sitemap_robots_and_debug_demo_gate`, `nxtias/settings/prod.py`, `deploy/nginx/nxtias.conf` |
| **R5.3** | Manual Cross-Browser Matrix (Chrome, Safari iOS, Firefox, Samsung Internet) | **PENDING (Manual)** | Requires manual QA on physical/cloud devices + Razorpay live/test cancel/delay flows |
| **R5.4** | Legal & Compliance Drafts (DPDPA 2023, Privacy/Terms/Refund/Grievance, GST Invoice) | **PASS (Drafts Ready)** | Templates & ReportLab GST PDF implemented; lawyer sign-off required before T-0 |
| **R5.5** | Deployment Stack & Runbook (`deploy/`, `Dockerfile`, CI, `/healthz/`) | **PASS** | `/healthz/` tested (HTTP 200 DB+Cache); VPS deployment & Rs.1 live test pending server provisioning |

---

## 2. R5.4 Legal & Content Compliance Checklist (India)

- **DPDPA 2023:**
  - Unbundled 18+ consent checkbox on `/login/` and `/courses/<slug>/enroll/`.
  - Section 12 Right-to-Erasure request flow with confirmation modal on `/student/profile/` (`AuditLog`: `DPDPA_ERASURE_REQUESTED`).
  - Dedicated `/grievance/` page and `GRIEVANCE_OFFICER_NAME` / `GRIEVANCE_OFFICER_EMAIL` env vars.
- **Policies (Drafts — Lawyer Approval Required):**
  - `/privacy-policy/`, `/terms/`, `/refund-policy/`, `/grievance/` implemented in `academy/public/legal.py` + `templates/academy/legal.html`.
- **GST Tax Invoice (ReportLab PDF):**
  - Displays `COMPANY_GSTIN`, `COMPANY_ADDRESS`, `SAC 999293`, Taxable Value, `CGST (9%)`, `SGST (9%)`, and Razorpay Order/Payment IDs.
- **MoE Coaching Centre Guidelines & CCPA Advertising Rules:**
  - No fake selection guarantees or unverifiable rank claims.
  - Real DB counts only on Home trust bar (hidden if `0`).
  - Sample testimonials & faculty claims marked `TODO(client)` for written consent & credential verification.

---

## 3. R5.5 Launch Runbook (`https://nxtias.in`)

### T-7 Days
1. Freeze feature scope; merge `restructure` -> `main` after final review.
2. Replace all `TODO(client)` placeholders (testimonials, lawyer-approved legal copy, real GSTIN/CIN/address).
3. Complete Razorpay LIVE KYC and configure `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`.
4. Configure DNS (Cloudflare Full Strict SSL + WAF) and email SPF / DKIM / DMARC records for `nxtias.in`.

### T-1 Day
1. Run `deploy/scripts/backup.sh` and verify restore via `deploy/scripts/restore.sh` on staging DB.
2. Run full regression (`python manage.py check --deploy` + `pytest -q`).
3. Perform a **live ₹1 Razorpay payment + PDF invoice + admin refund** test and verify webhook delivery.

### T-0 (Launch Day)
1. Tag release: `git tag -a v1.0.0 -m "NXT IAS Production Launch"`.
2. Deploy via `bash /var/www/nxtias/deploy/scripts/deploy.sh`.
3. Smoke-test 10 critical flows: `/`, `/courses/`, `/courses/<slug>/enroll/`, `/login/`, `/student/dashboard/`, `/student/tests/`, `/teacher/dashboard/`, `/manage/dashboard/`, `/healthz/`, and `/robots.txt`.
4. Verify `curl -I https://nxtias.in` returns `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and `Content-Security-Policy`.
5. Confirm Sentry test error delivery and UptimeRobot alert on `https://nxtias.in/healthz/`.

### T+1 to T+7 Days
1. Monitor Sentry error rate, Gunicorn JSON logs (`/var/log/nxtias/nxtias.jsonl`), and Razorpay webhook logs.
2. Verify daily `pg_dump` S3 backups and 14-day retention.
3. Monitor `admissions@nxtias.in` and `grievance@nxtias.in`.

### Rollback Procedure
```bash
cd /var/www/nxtias
git checkout <previous-stable-tag>   # e.g. pre-restructure or v0.9.x
sudo systemctl restart nxtias
# If DB rollback is required:
bash deploy/scripts/restore.sh /var/backups/nxtias/nxtias_pg_YYYYMMDD_HHMMSS.sql.gz
```

---

## 4. All `TODO(client)` Items Found in Codebase

1. `nxtias/settings/base.py:124` — `# TODO(client): provide real company GSTIN and registered address in .env` (plus CIN if applicable in footer).
2. `templates/academy/home.html:194-207` — Replace the 2 sample aspirant testimonials with verified, written-permission student quotes (or remove section).
3. `templates/academy/legal.html:13` — Replace summary Privacy, Terms, Refund, and Grievance text with lawyer-approved legal copy.
4. `academy/management/commands/seed_nxtias.py` / Faculty records — Verify real Ex-IAS/IPS faculty credentials and obtain written consent before publishing live.
