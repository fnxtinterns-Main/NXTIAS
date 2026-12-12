"use strict";

const express = require("express");
const { db } = require("../db");
const {
  REFRESH_COOKIE,
  authenticateIdentifierAsync,
  checkLoginEligibility,
  createEmailVerifyToken,
  getUserRole,
  hashPasswordArgon2,
  isPasswordCompromised,
  issueAuthSession,
  isValidEmail,
  jwtRequired,
  revokeAuthSession,
  rotateRefreshSession,
  validatePasswordStrength,
} = require("../auth");
const { getDeckUrl, logAudit, rateLimitMiddleware } = require("../security");
const { finalizePaidEnrollment, sendMailSafe, sendWelcomeEmail, verifyRazorpayWebhookSignature } = require("../services");

const router = express.Router();

router.get("/healthz", async (_req, res) => {
  try {
    await db.get("SELECT 1");
    return res.json({ status: "ok", db: "connected", engine: db.isMySQL ? "mysql" : "sqlite" });
  } catch (err) {
    return res.status(503).json({ status: "error", detail: "Database health check failed." });
  }
});

router.post("/api/auth/register", rateLimitMiddleware("api_register", 2, 60, "Please login after some time."), async (req, res) => {
  const { username, email, password, full_name, dpdpa_consent } = req.body || {};
  if (!username || !email || !isValidEmail(email) || !String(full_name || "").trim() || !password || !dpdpa_consent) {
    return res.status(400).json({ error: "All fields, a valid email, 8+ char password, and DPDPA consent are required." });
  }
  const pwCheck = validatePasswordStrength(password, 8);
  if (!pwCheck.ok || (await isPasswordCompromised(password))) {
    return res.status(400).json({ error: pwCheck.error || "This password has appeared in a known data breach. Please choose a different password." });
  }
  if (await db.get("SELECT 1 FROM users WHERE lower(username) = lower(?)", username)) {
    return res.status(409).json({ error: "Username already exists." });
  }
  if (await db.get("SELECT 1 FROM users WHERE lower(email) = lower(?)", email)) {
    return res.status(409).json({ error: "This email is already registered." });
  }
  const smtpConfigured = Boolean((process.env.SMTP_HOST || "").trim());
  const argonHash = await hashPasswordArgon2(password);
  const r = await db.run(
    "INSERT INTO users (username, email, password_hash, full_name, role, email_verified, dpdpa_consent, dpdpa_consent_at) VALUES (?, ?, ?, ?, 'student', ?, 1, ?)",
    username.trim(),
    email.trim(),
    argonHash,
    (full_name || "").trim(),
    smtpConfigured ? 0 : 1,
    new Date().toISOString()
  );
  const user = await db.get("SELECT id, username, email, full_name, role, is_staff FROM users WHERE id = ?", r.lastInsertRowid);
  const baseOrigin = res.locals.baseUrl || `${req.protocol}://${req.get("host")}`;
  sendWelcomeEmail({ to: user.email, name: user.full_name || user.username, siteUrl: baseOrigin });
  if (smtpConfigured) {
    const verifyUrl = `${baseOrigin}/verify-email?token=${encodeURIComponent(createEmailVerifyToken(user))}`;
    sendMailSafe({
      to: user.email,
      subject: "Verify your NXT IAS account email",
      text: `Welcome to NXT IAS!\n\nVerify your email address by opening:\n${verifyUrl}\n`,
    });
  }
  const bundle = await issueAuthSession(req, res, user, "api_register");
  logAudit(req, "JWT_USER_REGISTERED", "User", user.id);
  return res.status(201).json({
    user: { id: user.id, username: user.username, email: user.email, role: bundle.role },
    ...bundle,
  });
});

router.post("/api/auth/login", rateLimitMiddleware("api_login", 2, 60, "Please login after some time."), async (req, res) => {
  const { username, email, password } = req.body || {};
  const identifier = username || email || "";
  const { user, locked } = await authenticateIdentifierAsync(identifier, password);
  if (!user) return res.status(locked ? 429 : 401).json({ error: "Invalid credentials or account temporarily locked." });
  const elig = checkLoginEligibility(user);
  if (!elig.ok) return res.status(elig.status).json({ error: elig.error });
  const adminLoginPath = (process.env.ADMIN_LOGIN_PATH || "").trim();
  if (adminLoginPath && getUserRole(user) === "admin") {
    return res.status(401).json({ error: "Invalid credentials or account temporarily locked." });
  }
  const bundle = await issueAuthSession(req, res, user, "api_login");
  return res.json({
    user: { id: user.id, username: user.username, email: user.email, role: bundle.role },
    ...bundle,
  });
});

// RFC 6749 OAuth 2.0 Token Endpoint (password & refresh_token grants)
router.post("/oauth/token", rateLimitMiddleware("oauth_token", 10, 60), async (req, res) => {
  const grantType = String(req.body?.grant_type || "").trim();
  if (grantType === "password") {
    const identifier = req.body?.username || req.body?.email || "";
    const password = req.body?.password || "";
    const { user, locked } = await authenticateIdentifierAsync(identifier, password);
    if (!user) {
      return res.status(locked ? 429 : 401).json({
        error: "invalid_grant",
        error_description: "Invalid credentials or account temporarily locked.",
      });
    }
    const elig = checkLoginEligibility(user);
    if (!elig.ok) {
      return res.status(elig.status).json({ error: "access_denied", error_description: elig.error });
    }
    const adminLoginPath = (process.env.ADMIN_LOGIN_PATH || "").trim();
    if (adminLoginPath && getUserRole(user) === "admin") {
      return res.status(401).json({
        error: "invalid_grant",
        error_description: "Invalid credentials or account temporarily locked.",
      });
    }
    const bundle = await issueAuthSession(req, res, user, "oauth_token");
    return res.json(bundle);
  }
  if (grantType === "refresh_token") {
    const token = String(req.body?.refresh_token || req.cookies?.[REFRESH_COOKIE] || "").trim();
    const rotated = await rotateRefreshSession(token, req, res);
    if (rotated.error || !rotated.bundle) {
      return res.status(401).json({ error: "invalid_grant", error_description: rotated.error || "Invalid refresh token." });
    }
    return res.json(rotated.bundle);
  }
  return res.status(400).json({
    error: "unsupported_grant_type",
    error_description: "Supported grant_type values: 'password', 'refresh_token'.",
  });
});

async function handleRefresh(req, res) {
  const token = String((req.body && req.body.refresh_token) || req.cookies?.[REFRESH_COOKIE] || "").trim();
  const rotated = await rotateRefreshSession(token, req, res);
  if (rotated.error || !rotated.bundle) {
    return res.status(401).json({ error: rotated.error || "Invalid refresh token.", redirect_to: "/login" });
  }
  return res.json(rotated.bundle);
}

router.post("/auth/refresh", rateLimitMiddleware("auth_refresh", 20, 60), handleRefresh);
router.post("/api/auth/refresh", rateLimitMiddleware("auth_refresh", 20, 60), handleRefresh);

async function handleRevoke(req, res) {
  await revokeAuthSession(req, res);
  if (req.session) {
    req.session.destroy(() => {});
  }
  return res.json({ status: "revoked", redirect_to: "/login" });
}

router.post("/auth/revoke", jwtRequired(), handleRevoke);
router.post("/api/auth/logout", jwtRequired(), handleRevoke);

router.get("/api/auth/session", jwtRequired(), (req, res) =>
  res.json({
    active: true,
    role: req.jwtUser.role,
    scope: req.jwtUser.scope,
    session_key: req.authSession.session_key,
    deck_url: getDeckUrl(req.jwtUser.role),
  })
);

router.get("/api/auth/me", jwtRequired(), (req, res) =>
  res.json({
    user: req.jwtUser,
    session_key: req.authSession.session_key,
    deck_url: getDeckUrl(req.jwtUser.role),
  })
);

// Uniform Deck API verification endpoints with strict role-bound RBAC
router.get("/api/deck/student", jwtRequired(["student"]), (req, res) =>
  res.json({ deck: "student", role: "student", user: req.jwtUser.username, deck_url: "/student/dashboard" })
);
router.get("/api/deck/teacher", jwtRequired(["teacher"]), (req, res) =>
  res.json({ deck: "teacher", role: "teacher", user: req.jwtUser.username, deck_url: "/teacher/dashboard" })
);
router.get("/api/deck/admin", jwtRequired(["admin"]), (req, res) =>
  res.json({ deck: "admin", role: "admin", user: req.jwtUser.username, deck_url: "/manage/dashboard" })
);

router.get("/api/auth/admin-stats", jwtRequired(["admin"]), async (req, res) => {
  const totalCourses = (await db.get("SELECT COUNT(*) AS c FROM courses")).c;
  const totalEnrollments = (await db.get("SELECT COUNT(*) AS c FROM enrollments")).c;
  const totalRevenue = (await db.get("SELECT COALESCE(SUM(amount), 0) AS t FROM payments WHERE status = 'Paid'")).t;
  return res.json({
    total_courses: totalCourses,
    total_enrollments: totalEnrollments,
    total_revenue: totalRevenue,
    requested_by: req.jwtUser.username,
  });
});

router.post("/api/razorpay/webhook", async (req, res) => {
  const sig = req.headers["x-razorpay-signature"] || "";
  const raw = req.rawBody || Buffer.from(JSON.stringify(req.body || {}));
  if (!verifyRazorpayWebhookSignature(raw, sig)) {
    return res.status(400).json({ error: "Invalid webhook signature." });
  }
  const event = req.body?.event || "";
  if (event === "payment.captured" || event === "order.paid") {
    const payEntity = req.body?.payload?.payment?.entity || {};
    const orderId = payEntity.order_id;
    const pay = await db.get("SELECT id FROM payments WHERE razorpay_order_id = ?", orderId);
    if (pay) await finalizePaidEnrollment(pay.id, payEntity.id || "");
  }
  return res.json({ status: "ok" });
});

module.exports = router;
