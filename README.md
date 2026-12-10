# NXT IAS — UPSC CSE Hybrid Coaching & LMS Platform

Production-ready **Node.js + Express + EJS + SQLite (`node:sqlite`)** platform styled in the **Signature Royal Dark** theme (`#121212` / `#1E1E1E` / `#F5F2EB` / `#D4AF37` / `#8B1E1E`), structured cleanly into separate **`backend/`** and **`frontend/`** folders.

## Architecture

- **`backend/`** — Server, APIs, database, security & business logic
  - `server.js` — Express entrypoint, Helmet CSP, session/CSRF middleware, and 10-minute class-reminder scheduler
  - `src/db.js` — Built-in `node:sqlite` (`DatabaseSync`) schema & WAL connection (`backend/data/nxtias.sqlite3`)
  - `src/auth.js` — `bcryptjs` password hashing, session RBAC (`student` / `faculty` / `admin`), JWT access/refresh tokens, and brute-force lockout
  - `src/security.js` — CSRF protection, magic-byte file upload validation (up to 20 MB images), protected media serving (`backend/media/`), rate limiter, and audit logging
  - `src/services.js` — `+ 18% GST` checkout calculator, Razorpay HMAC-SHA256 verification, PDFKit GST invoice generator, Gemini AI Mains evaluator, and Nodemailer helper
  - `src/i18n.js` — Bilingual (`en` / `hi`) dictionary
  - `src/seed.js` — Idempotent initial data seeder
  - `src/routes/` — `public.js`, `student.js`, `teacher.js`, `manage.js`, `api.js`
  - `tests/app.test.js` — End-to-end test suite (`node:test`)
- **`frontend/`** — Templates, CSS design tokens, client scripts, fonts & posters
  - `views/` — EJS templates (`partials/`, `public/`, `student/`, `teacher/`, `manage/`, `errors/`)
  - `static/` — Design tokens (`css/tokens.css`), Tailwind source (`css/input.css`), compiled bundle (`css/app.min.css`), JS (`js/`), fonts (`fonts/`), and posters (`images/`)

## Quick Start (Local)

Requires **Node.js 22.5+** (tested on Node `v24.18.0`).

```bash
npm install
npm run build:css
npm test
npm start
```

Open `http://127.0.0.1:3000/`.

## Hostinger Node.js Deployment

1. Upload the repository (or connect Git) and select **Node.js 22+ / 24**.
2. Set Application Startup File to **`backend/server.js`**.
3. Copy `.env.example` to the ignored `backend/.env` file and configure the required environment variables. For first-time Admin creation, set `ADMIN_EMAIL` or `ADMIN_ID` and a unique `ADMIN_INITIAL_PASSWORD` of at least 12 characters. Optionally set `ADMIN_LOGIN_PATH` to an unlinked, private login path. The password is consumed and removed from the process environment during initialization; it is only used when the database has no Admin account.
4. Run `npm install && npm run build` during build, then start the app.
