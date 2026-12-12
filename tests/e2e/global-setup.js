"use strict";

const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");

const ROOT = path.resolve(__dirname, "..", "..");
const DB_PATH = path.join(ROOT, "backend", "data", "pw_e2e.sqlite3");

module.exports = async function globalSetup() {
  for (const sfx of ["", "-wal", "-shm"]) {
    try {
      if (fs.existsSync(DB_PATH + sfx)) fs.unlinkSync(DB_PATH + sfx);
    } catch (_) {}
  }

  const port = Number(process.env.E2E_PORT || 3005);
  const env = {
    ...process.env,
    PORT: String(port),
    NODE_ENV: "development",
    DISABLE_HIBP_CHECK: "1",
    SQLITE_PATH: DB_PATH,
    MYSQL_HOST: "",
    DATABASE_URL: "",
    SMTP_HOST: "",
    TURNSTILE_SITE_KEY: "",
    TURNSTILE_SECRET_KEY: "",
    ADMIN_ID: "pw_admin",
    ADMIN_EMAIL: "pw_admin@nxtias.in",
    ADMIN_INITIAL_PASSWORD: "PwAdminStrong!2026",
    ADMIN_LOGIN_PATH: "/pw-admin-login",
    RAZORPAY_KEY_ID: "rzp_test_pw123",
    RAZORPAY_KEY_SECRET: "rzp_secret_pw123",
    ALLOWED_ORIGINS: "https://nxtias.in",
    GLOBAL_RATE_LIMIT_MAX: "5000",
  };

  const child = spawn(process.execPath, ["backend/server.js"], {
    cwd: ROOT,
    env,
    stdio: "ignore",
  });
  globalThis.__PW_SERVER_PROC__ = child;

  const healthUrl = `http://127.0.0.1:${port}/healthz`;
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(healthUrl);
      if (r.ok) return;
    } catch (_) {}
    await new Promise((r) => setTimeout(r, 150));
  }
  try {
    child.kill("SIGKILL");
  } catch (_) {}
  throw new Error(`E2E server failed to start on ${healthUrl}`);
};
