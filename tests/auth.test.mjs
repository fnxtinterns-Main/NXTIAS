import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const PORT = 3917;
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = path.join(process.cwd(), ".data");
const STORE_FILE = path.join(DATA_DIR, "nxtias-store.json");

let serverProc;
let hadStoreFile = false;
let prevStoreContent = "";

async function waitForHealth(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${url}/api/health`);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("Server did not become healthy in time");
}

before(async () => {
  if (fs.existsSync(STORE_FILE)) {
    hadStoreFile = true;
    prevStoreContent = fs.readFileSync(STORE_FILE, "utf-8");
    fs.unlinkSync(STORE_FILE);
  }

  serverProc = spawn(process.execPath, ["src/server.js"], {
    env: {
      ...process.env,
      NODE_ENV: "production",
      PORT: String(PORT),
      HOSTNAME: "127.0.0.1",
      JWT_SECRET_KEY: "test-jwt-secret-key-at-least-32-bytes-long",
      ADMIN_ID: "e2e_admin",
      ADMIN_EMAIL: "e2e_admin@nxtias.in",
      ADMIN_FULL_NAME: "E2E Admin",
      ADMIN_INITIAL_PASSWORD: "Admin!StrongPassword2027",
    },
    stdio: "pipe",
  });

  await waitForHealth(BASE);
});

after(() => {
  if (serverProc) {
    serverProc.kill();
  }
  if (hadStoreFile) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(STORE_FILE, prevStoreContent, "utf-8");
  } else if (fs.existsSync(STORE_FILE)) {
    fs.unlinkSync(STORE_FILE);
  }
});

test("Unified Auth, OAuth 2.0, Session Key, Exclusive Deck Routing, Cross-Deck 403, Refresh & Revocation", async () => {
  // 1. Admin logs in via /api/auth/login with .env bootstrapped credentials (never exposes passwordHash)
  const admRes = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      username: "e2e_admin@nxtias.in",
      password: "Admin!StrongPassword2027",
      adminOnly: true,
      next: "/student/dashboard",
    }),
  });
  assert.equal(admRes.status, 200);
  const admBody = await admRes.json();
  assert.equal(admBody.role, "admin");
  assert.equal(admBody.redirect_url, "/manage/dashboard");
  assert.ok(admBody.session_key);
  assert.ok(admBody.access_token);
  assert.equal("passwordHash" in admBody.user, false);
  assert.equal("password" in admBody.user, false);

  // 2. Admin creates Student and Teacher accounts (and invalid role is rejected with 400)
  const badRoleRes = await fetch(`${BASE}/api/manage/users`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${admBody.access_token}` },
    body: JSON.stringify({
      username: "bad_role",
      email: "bad@nxtias.in",
      fullName: "Bad Role",
      role: "admin",
      password: "Password123!",
    }),
  });
  assert.equal(badRoleRes.status, 400);

  const stuCreate = await fetch(`${BASE}/api/manage/users`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${admBody.access_token}` },
    body: JSON.stringify({
      username: "stu_e2e",
      email: "stu_e2e@nxtias.in",
      fullName: "Student E2E",
      role: "student",
      password: "StuPassword!2027",
    }),
  });
  assert.equal(stuCreate.status, 201);

  const teachCreate = await fetch(`${BASE}/api/manage/users`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${admBody.access_token}` },
    body: JSON.stringify({
      username: "teach_e2e",
      email: "teach_e2e@nxtias.in",
      fullName: "Teacher E2E",
      role: "teacher",
      password: "TeachPassword!2027",
    }),
  });
  assert.equal(teachCreate.status, 201);

  // 3. Student cannot log in on admin-only endpoint (/admin-panal-login -> adminOnly: true)
  const stuAdmAttempt = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      username: "stu_e2e@nxtias.in",
      password: "StuPassword!2027",
      adminOnly: true,
    }),
  });
  assert.equal(stuAdmAttempt.status, 403);

  // 4. OAuth 2.0 token endpoint issues Session Key + tokens bound to role
  const stuTokRes = await fetch(`${BASE}/api/auth/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      grant_type: "password",
      username: "stu_e2e@nxtias.in",
      password: "StuPassword!2027",
    }),
  });
  assert.equal(stuTokRes.status, 200);
  const stuTok = await stuTokRes.json();
  assert.equal(stuTok.role, "student");
  assert.equal(stuTok.deck_url, "/student/dashboard");

  const teachTokRes = await fetch(`${BASE}/api/auth/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      grant_type: "password",
      username: "teach_e2e@nxtias.in",
      password: "TeachPassword!2027",
    }),
  });
  assert.equal(teachTokRes.status, 200);
  const teachTok = await teachTokRes.json();
  assert.equal(teachTok.role, "teacher");
  assert.equal(teachTok.deck_url, "/teacher/dashboard");

  // 5. Strict Cross-Deck Isolation (403 Forbidden + X-Redirect-To) across all 3 decks
  assert.equal((await fetch(`${BASE}/api/student/dashboard`, { headers: { Authorization: `Bearer ${stuTok.access_token}` } })).status, 200);
  const stuHitTeach = await fetch(`${BASE}/api/teacher/dashboard`, { headers: { Authorization: `Bearer ${stuTok.access_token}` } });
  assert.equal(stuHitTeach.status, 403);
  assert.equal(stuHitTeach.headers.get("x-redirect-to"), "/student/dashboard");
  const stuHitAdm = await fetch(`${BASE}/api/manage/users`, { headers: { Authorization: `Bearer ${stuTok.access_token}` } });
  assert.equal(stuHitAdm.status, 403);
  assert.equal(stuHitAdm.headers.get("x-redirect-to"), "/student/dashboard");

  assert.equal((await fetch(`${BASE}/api/teacher/dashboard`, { headers: { Authorization: `Bearer ${teachTok.access_token}` } })).status, 200);
  assert.equal((await fetch(`${BASE}/api/student/dashboard`, { headers: { Authorization: `Bearer ${teachTok.access_token}` } })).status, 403);
  assert.equal((await fetch(`${BASE}/api/manage/users`, { headers: { Authorization: `Bearer ${teachTok.access_token}` } })).status, 403);

  assert.equal((await fetch(`${BASE}/api/manage/users`, { headers: { Authorization: `Bearer ${admBody.access_token}` } })).status, 200);
  assert.equal((await fetch(`${BASE}/api/student/dashboard`, { headers: { Authorization: `Bearer ${admBody.access_token}` } })).status, 403);
  assert.equal((await fetch(`${BASE}/api/teacher/dashboard`, { headers: { Authorization: `Bearer ${admBody.access_token}` } })).status, 403);

  // 6. Refresh preserves role & session_key; Logout revokes session immediately
  const refRes = await fetch(`${BASE}/api/auth/refresh`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refresh_token: stuTok.refresh_token }),
  });
  assert.equal(refRes.status, 200);
  const refBody = await refRes.json();
  assert.equal(refBody.role, "student");
  assert.equal(refBody.session_key, stuTok.session_key);

  const logoutRes = await fetch(`${BASE}/api/auth/logout`, {
    method: "POST",
    headers: { Authorization: `Bearer ${refBody.access_token}` },
  });
  assert.equal(logoutRes.status, 200);

  assert.equal((await fetch(`${BASE}/api/auth/me`, { headers: { Authorization: `Bearer ${refBody.access_token}` } })).status, 401);
  assert.equal((await fetch(`${BASE}/api/student/dashboard`, { headers: { Authorization: `Bearer ${refBody.access_token}` } })).status, 401);
  assert.equal(
    (
      await fetch(`${BASE}/api/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token: stuTok.refresh_token }),
      })
    ).status,
    401
  );
});
