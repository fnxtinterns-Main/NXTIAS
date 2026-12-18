"use strict";

const express = require("express");
const { db } = require("../db");
const {
  REFRESH_COOKIE,
  authenticateIdentifierAsync,
  canResendEmailOtp,
  checkLoginEligibility,
  getUserRole,
  hashPasswordArgon2,
  isPasswordCompromised,
  issueAuthSession,
  isValidEmail,
  jwtRequired,
  normalizeEmail,
  revokeAuthSession,
  rotateRefreshSession,
  validatePasswordStrength,
  validateRegistrationEmail,
  verifyEmailOtp,
} = require("../auth");
const { cleanStr, getClientIp, getDeckUrl, logAudit, rateLimitMiddleware } = require("../security");
const { parseWithSchema, registerSchema, sanitizePlainText } = require("../validation");
const {
  finalizePaidEnrollment,
  issueAndSendVerificationOtp,
  sendWelcomeEmail,
  verifyRazorpayWebhookSignature,
} = require("../services");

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
  const { username, email: rawEmail, password, full_name, dpdpa_consent, requested_role } = req.body || {};
  const emailCheck = validateRegistrationEmail(typeof rawEmail === "string" ? rawEmail : "");
  const email = emailCheck.email;
  const cleanUsername = cleanStr(username);
  const cleanName = sanitizePlainText(typeof full_name === "string" ? full_name : "", 120);
  if (
    !cleanUsername ||
    !email ||
    !cleanName ||
    typeof password !== "string" ||
    !password ||
    password.length > 128 ||
    !dpdpa_consent
  ) {
    return res.status(400).json({ error: "All fields, a valid email, 8-128 char password, and DPDPA consent are required." });
  }
  if (!emailCheck.ok) {
    return res.status(400).json({ error: emailCheck.error });
  }
  const rawRole = cleanStr(requested_role || "student").toLowerCase();
  const reqRole = ["student", "faculty", "admin"].includes(rawRole) ? rawRole : "student";
  const regCheck = parseWithSchema(registerSchema, { full_name: cleanName, username: cleanUsername, email, password, requested_role: reqRole });
  if (!regCheck.ok) {
    return res.status(400).json({ error: regCheck.error });
  }
  const pwCheck = validatePasswordStrength(password, 8);
  if (!pwCheck.ok || (await isPasswordCompromised(password))) {
    return res.status(400).json({ error: pwCheck.error || "This password has appeared in a known data breach. Please choose a different password." });
  }
  if (await db.get("SELECT 1 FROM users WHERE lower(username) = lower(?)", cleanUsername)) {
    return res.status(409).json({ error: "Username already exists." });
  }
  if (await db.get("SELECT 1 FROM users WHERE lower(email) = lower(?)", email)) {
    return res.status(409).json({ error: "This email is already registered." });
  }
  const argonHash = await hashPasswordArgon2(password);
  let r;
  try {
    r = await db.run(
      "INSERT INTO users (username, email, password_hash, full_name, role, requested_role, approval_status, email_verified, dpdpa_consent, dpdpa_consent_at) VALUES (?, ?, ?, ?, 'student', ?, ?, 0, 1, ?)",
      cleanUsername,
      email,
      argonHash,
      cleanName,
      reqRole,
      reqRole === "student" ? "Approved" : "Pending",
      new Date().toISOString()
    );
  } catch (_) {
    return res.status(409).json({ error: "Username or email is already registered." });
  }
  const user = await db.get(
    "SELECT id, username, email, full_name, role, requested_role, approval_status, email_verified, is_staff FROM users WHERE id = ?",
    r.lastInsertRowid
  );
  const { sent: otpSent } = await issueAndSendVerificationOtp(user, req, res);
  if (!otpSent && (process.env.SMTP_HOST || process.env.RESEND_API_KEY)) {
    logAudit(req, "API_EMAIL_OTP_DELIVERY_FAILED", "User", user.id);
  }
  logAudit(req, "API_USER_REGISTERED_UNVERIFIED", "User", user.id, { requested_role: reqRole });
  return res.status(201).json({
    ok: true,
    verification_required: true,
    email_verified: false,
    email_sent: Boolean(otpSent),
    message:
      !otpSent && (process.env.SMTP_HOST || process.env.RESEND_API_KEY)
        ? "Account created, but OTP email delivery failed. Please use Resend OTP shortly."
        : "Verification OTP sent to your email. Please verify your email before logging in.",
    user: {
      id: user.id,
      username: user.username,
      email: user.email,
      role: getUserRole(user),
      requested_role: user.requested_role,
      approval_status: user.approval_status,
    },
  });
});

router.post("/api/auth/verify-otp", rateLimitMiddleware("api_otp", 10, 60), async (req, res) => {
  const email = normalizeEmail(req.body?.email || "");
  const otp = String(req.body?.otp || "").trim();
  const result = await verifyEmailOtp(email, otp);
  if (!result.ok) {
    logAudit(req, "API_EMAIL_OTP_FAILED", "User", "", { email, status: result.status });
    return res.status(result.status).json({ error: result.error });
  }
  const uRow = await db.get("SELECT id, username, email, full_name, requested_role FROM users WHERE id = ?", result.userId);
  if (uRow) {
    const baseOrigin = res.locals.baseUrl || `${req.protocol}://${req.get("host")}`;
    sendWelcomeEmail({ to: uRow.email, name: uRow.full_name || uRow.username, siteUrl: baseOrigin });
  }
  logAudit(req, "API_EMAIL_OTP_VERIFIED", "User", result.userId);
  return res.json({
    ok: true,
    email_verified: true,
    message:
      uRow && uRow.requested_role && uRow.requested_role !== "student"
        ? "Email verified. Your role request is pending Admin approval."
        : "Email verified successfully. You can now log in.",
  });
});

router.post("/api/auth/resend-otp", rateLimitMiddleware("api_resend_otp", 5, 60), async (req, res) => {
  const email = normalizeEmail(req.body?.email || "");
  if (!isValidEmail(email)) {
    return res.status(400).json({ error: "Please enter a valid email address." });
  }
  const cooldown = await canResendEmailOtp(email);
  if (!cooldown.ok) {
    return res.status(429).json({ error: "Please wait before requesting a new OTP." });
  }
  const uRow = await db.get("SELECT id, username, email, full_name, email_verified FROM users WHERE lower(email) = lower(?)", email);
  if (uRow && !uRow.email_verified) {
    await issueAndSendVerificationOtp(uRow, req, res);
    logAudit(req, "API_EMAIL_OTP_RESENT", "User", uRow.id);
  }
  return res.json({
    ok: true,
    message: "If this email is registered and unverified, a new 6-digit OTP has been sent (valid for 5 minutes).",
  });
});

router.post("/api/auth/login", rateLimitMiddleware("api_login", 2, 60, "Please login after some time."), async (req, res) => {
  const { username, email, password } = req.body || {};
  if ((username !== undefined && typeof username !== "string") || (email !== undefined && typeof email !== "string") || typeof password !== "string") {
    return res.status(401).json({ error: "Invalid credentials or account temporarily locked." });
  }
  const cleanEmail = cleanStr(email);
  const identifier = cleanStr(username) || cleanEmail;
  if ((cleanEmail && !isValidEmail(cleanEmail)) || (identifier.includes("@") && !isValidEmail(identifier))) {
    return res.status(400).json({ error: "Please enter a valid email address." });
  }
  const { user, locked } = await authenticateIdentifierAsync(identifier, password, getClientIp(req));
  if (!user) return res.status(locked ? 429 : 401).json({ error: "Invalid credentials or account temporarily locked." });
  const elig = checkLoginEligibility(user);
  if (!elig.ok) return res.status(elig.status).json({ error: elig.error });
  const adminLoginPath = (process.env.ADMIN_LOGIN_PATH || "").trim();
  if ((adminLoginPath && getUserRole(user) === "admin") || (getUserRole(user) === "admin" && user.totp_enabled)) {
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
  const grantType = cleanStr(req.body?.grant_type);
  if (grantType === "password") {
    const rawUser = req.body?.username;
    const rawEmailVal = req.body?.email;
    const password = req.body?.password;
    if ((rawUser !== undefined && typeof rawUser !== "string") || (rawEmailVal !== undefined && typeof rawEmailVal !== "string") || typeof password !== "string") {
      return res.status(401).json({
        error: "invalid_grant",
        error_description: "Invalid credentials or account temporarily locked.",
      });
    }
    const rawEmail = cleanStr(rawEmailVal);
    const identifier = cleanStr(rawUser) || rawEmail;
    if ((rawEmail && !isValidEmail(rawEmail)) || (identifier.includes("@") && !isValidEmail(identifier))) {
      return res.status(400).json({ error: "invalid_request", error_description: "Please enter a valid email address." });
    }
    const { user, locked } = await authenticateIdentifierAsync(identifier, password, getClientIp(req));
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
    if ((adminLoginPath && getUserRole(user) === "admin") || (getUserRole(user) === "admin" && user.totp_enabled)) {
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
  const totalEnrollments = (await db.get("SELECT COUNT(*) AS c FROM enrollments WHERE status IN ('Active', 'Waitlist')")).c;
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
  if (!Buffer.isBuffer(req.rawBody) || req.rawBody.length === 0) {
    return res.status(400).json({ error: "Raw JSON request body is required." });
  }
  if (!verifyRazorpayWebhookSignature(req.rawBody, sig)) {
    return res.status(400).json({ error: "Invalid webhook signature." });
  }
  const event = req.body?.event || "";
  if (event === "payment.captured" || event === "order.paid") {
    const payEntity = req.body?.payload?.payment?.entity || {};
    const orderId = String(payEntity.order_id || "").trim();
    if (!orderId) return res.json({ status: "ignored" });
    const pay = await db.get("SELECT id, amount, status FROM payments WHERE razorpay_order_id = ?", orderId);
    if (pay && pay.status !== "Refunded") {
      const entityAmount = Number(payEntity.amount);
      const entityCurr = String(payEntity.currency || "INR").toUpperCase();
      if (!Number.isFinite(entityAmount) || entityAmount !== pay.amount * 100 || entityCurr !== "INR") {
        logAudit(req, "RAZORPAY_WEBHOOK_AMOUNT_MISMATCH", "Payment", pay.id, { expected: pay.amount * 100, got: payEntity.amount, currency: entityCurr });
        return res.status(400).json({ error: "Payment amount or currency mismatch." });
      }
      await finalizePaidEnrollment(pay.id, String(payEntity.id || ""));
    }
  }
  return res.json({ status: "ok" });
});

module.exports = router;
