# NXT IAS — UPSC CSE Platform (Next.js / Hostinger Node.js 22.x)

> **Learn • Lead • Serve**  
> Built with **Next.js 14 + TypeScript + Tailwind CSS** for direct deployment on **Hostinger Node.js 22.x Web App Hosting**.

## Security, OAuth 2.0 & RBAC Architecture
- **Unified Auth + Role-Based Deck Routing:** Email/Password (`/login`, `/admin-panal-login`, `/api/auth/login`) and OAuth 2.0 (`/api/oauth/login`, `/api/oauth/callback`, `/api/auth/oauth/token`) issue a server-tracked `session_key` and HS256 OAuth Access/Refresh JWTs bound to the user's role (`student`, `teacher`, or `admin`).
- **Strict Cross-Deck Isolation:** Edge Middleware (`src/middleware.ts`) + server API guards (`requireDeckApi`) isolate `/student/*`, `/teacher/*`, and `/manage/*` (returning `403` + `X-Redirect-To` on cross-role access).
- **Session Refresh & Revocation:** `POST /api/auth/refresh` re-verifies the active `session_key` and role; `POST /api/auth/logout` revokes the session immediately.
- **`.env` Admin Bootstrap:** On first boot when zero Admin accounts exist, `ADMIN_ID` / `ADMIN_EMAIL` and `ADMIN_INITIAL_PASSWORD` are read from `.env`, hashed with `bcryptjs` (12 salt rounds), and purged from runtime memory.

## Hostinger Node.js 22.x Settings
- **Framework preset:** `Next.js` (or `Other`)
- **Node version:** `22.x`
- **Build command:** `npm run build`
- **Entry file / Start command:** `src/server.js` (`npm start`)
