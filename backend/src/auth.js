"use strict";

const crypto = require("crypto");
const util = require("util");
const bcrypt = require("bcryptjs");
const scryptAsync = util.promisify(crypto.scrypt);
let argon2 = null;
try {
  argon2 = require("argon2");
} catch (_) {
  argon2 = null;
}
const jwt = require("jsonwebtoken");
const { generateSecret, generateURI, verifySync } = require("otplib");
const { db } = require("./db");
const { cacheGet, cacheSet, cacheDel, getClientIp, getDeckUrl, logAudit } = require("./security");
const { logger } = require("./logger");
const {
  normalizeEmail,
  isValidEmailFormat,
  validateRegistrationEmail,
} = require("./email_validation");

const _EPHEMERAL_DEV_JWT = crypto.randomBytes(32).toString("hex");
const ACCESS_MINS = Number(process.env.JWT_ACCESS_MINUTES || 30);
const REFRESH_DAYS = Number(process.env.JWT_REFRESH_DAYS || 7);

const SESSION_COOKIE = "nxtias_session_key";
const ACCESS_COOKIE = "nxtias_access_token";
const REFRESH_COOKIE = "nxtias_refresh_token";
const USER_COLUMNS =
  "id, username, email, full_name, role, requested_role, approval_status, is_staff, is_active, email_verified, dpdpa_consent, dpdpa_consent_at, phone, medium, target_year, optional_subject, erasure_requested_at, created_at, oauth_provider, oauth_sub, totp_enabled";

function getJwtSecret() {
  const env = (process.env.JWT_SECRET_KEY || process.env.JWT_SECRET || "").trim();
  if (env) return env;
  if (process.env.NODE_ENV === "production") {
    throw new Error("JWT_SECRET_KEY environment variable is required in production.");
  }
  return _EPHEMERAL_DEV_JWT;
}

function getPasswordPepper() {
  return (process.env.PASSWORD_PEPPER || "").trim();
}

function applyPepper(plain) {
  const pepper = getPasswordPepper();
  if (!pepper) return String(plain || "");
  return crypto.createHmac("sha256", pepper).update(String(plain || "")).digest("hex");
}

function hashWithScrypt(plain) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(applyPepper(plain), salt, 64).toString("hex");
  return `$scrypt$v1$${salt}$${derived}`;
}

async function hashWithScryptAsync(plain) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = (await scryptAsync(applyPepper(plain), salt, 64)).toString("hex");
  return `$scrypt$v1$${salt}$${derived}`;
}

const ARGON2_OPTS = argon2
  ? {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 1,
    }
  : null;

const COMMON_COMPROMISED_PASSWORDS = new Set([
  "password",
  "password123",
  "password@123",
  "12345678",
  "123456789",
  "1234567890",
  "qwerty123",
  "qwertyui",
  "admin123",
  "admin@123",
  "admin1234",
  "welcome1",
  "letmein1",
  "passw0rd",
  "iloveyou1",
  "abc12345",
  "nxtias123",
  "nxtias@123",
  "changeme1",
]);

function validatePasswordStrength(plain, minLen = 8) {
  const s = String(plain || "");
  if (s.length < minLen || s.length > 128) {
    return { ok: false, error: `Password must be between ${minLen} and 128 characters.` };
  }
  if (!/[A-Za-z]/.test(s) || !/[0-9!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(s)) {
    return { ok: false, error: "Password must include at least one letter and one number or symbol." };
  }
  if (COMMON_COMPROMISED_PASSWORDS.has(s.toLowerCase())) {
    return { ok: false, error: "This password is too common or known to be compromised. Please choose a stronger password." };
  }
  return { ok: true, error: null };
}

async function isPasswordCompromised(plain) {
  const s = String(plain || "");
  if (!s) return false;
  if (COMMON_COMPROMISED_PASSWORDS.has(s.toLowerCase())) return true;
  if (process.env.DISABLE_HIBP_CHECK === "1" || process.env.NODE_ENV === "test") return false;
  try {
    const sha1 = crypto.createHash("sha1").update(s).digest("hex").toUpperCase();
    const prefix = sha1.slice(0, 5);
    const suffix = sha1.slice(5);
    const resp = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, {
      headers: { "Add-Padding": "true", "User-Agent": "NXTIAS-SecurityCheck/1.0" },
      signal: AbortSignal.timeout(2500),
    });
    if (!resp.ok) return false;
    const body = await resp.text();
    for (const line of body.split(/\r?\n/)) {
      const [hashSuffix, countStr] = line.split(":");
      if (hashSuffix && hashSuffix.trim().toUpperCase() === suffix && Number(countStr || 0) > 0) {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

async function hashPasswordArgon2(plain) {
  if (argon2 && ARGON2_OPTS) {
    try {
      return await argon2.hash(applyPepper(plain), ARGON2_OPTS);
    } catch (_) {}
  }
  return hashWithScryptAsync(plain);
}

async function verifyPasswordAsync(plain, hashed) {
  try {
    if (!plain || !hashed) return false;
    if (hashed.startsWith("$argon2")) {
      if (!argon2) return false;
      if (await argon2.verify(hashed, applyPepper(plain))) return true;
      if (getPasswordPepper() && (await argon2.verify(hashed, String(plain)))) return true;
      return false;
    }
    if (hashed.startsWith("$scrypt$v1$")) {
      const parts = hashed.split("$");
      if (parts.length !== 5) return false;
      const salt = parts[3];
      const expectedBuf = Buffer.from(parts[4], "hex");
      const checkInput = async (val) => {
        const derived = await scryptAsync(val, salt, 64);
        return derived.length === expectedBuf.length && crypto.timingSafeEqual(derived, expectedBuf);
      };
      if (await checkInput(applyPepper(plain))) return true;
      if (getPasswordPepper() && (await checkInput(String(plain)))) return true;
      return false;
    }
    if (await bcrypt.compare(applyPepper(plain), hashed)) return true;
    if (getPasswordPepper() && (await bcrypt.compare(String(plain), hashed))) return true;
    return false;
  } catch {
    return false;
  }
}

function hashPassword(plain, preferFormat = "scrypt") {
  if (preferFormat === "bcrypt") return bcrypt.hashSync(applyPepper(plain), 10);
  return hashWithScrypt(plain);
}

function sanitizeUser(user) {
  if (!user) return null;
  const safeUser = { ...user };
  delete safeUser.password_hash;
  return safeUser;
}

function verifyPassword(plain, hashed) {
  try {
    if (!plain || !hashed) return false;
    if (hashed.startsWith("$scrypt$v1$")) {
      const parts = hashed.split("$");
      if (parts.length !== 5) return false;
      const salt = parts[3];
      const expectedBuf = Buffer.from(parts[4], "hex");
      const checkInput = (val) => {
        const derived = crypto.scryptSync(val, salt, 64);
        return derived.length === expectedBuf.length && crypto.timingSafeEqual(derived, expectedBuf);
      };
      if (checkInput(applyPepper(plain))) return true;
      if (getPasswordPepper() && checkInput(String(plain))) return true;
      return false;
    }
    if (bcrypt.compareSync(applyPepper(plain), hashed)) return true;
    if (getPasswordPepper() && bcrypt.compareSync(String(plain), hashed)) return true;
    return false;
  } catch {
    return false;
  }
}

const MAX_CONCURRENT_ROTATIONS = 2;
let _activeRotations = 0;
const _rotationQueue = [];
const _rotatingUserIds = new Set();

function _pumpRotationQueue() {
  while (_activeRotations < MAX_CONCURRENT_ROTATIONS && _rotationQueue.length > 0) {
    const job = _rotationQueue.shift();
    _activeRotations += 1;
    setImmediate(async () => {
      try {
        const nextHash = argon2 && ARGON2_OPTS ? await argon2.hash(job.peppered, ARGON2_OPTS) : await hashWithScryptAsync(job.plain);
        await db.run(
          "UPDATE users SET password_hash = ? WHERE id = ? AND password_hash = ?",
          nextHash,
          job.userId,
          job.expectedOldHash
        );
      } catch (_) {
      } finally {
        _rotatingUserIds.delete(job.userId);
        _activeRotations -= 1;
        _pumpRotationQueue();
      }
    });
  }
}

function rotatePasswordHashOnLogin(user, plain) {
  if (!user || !plain) return;
  const userId = user.id;
  if (_rotatingUserIds.has(userId) || _rotationQueue.length >= 200) return;
  _rotatingUserIds.add(userId);
  _rotationQueue.push({
    userId,
    expectedOldHash: String(user.password_hash || ""),
    peppered: applyPepper(plain),
    plain,
  });
  _pumpRotationQueue();
}

function isValidEmail(email) {
  return isValidEmailFormat(email);
}

function checkLoginEligibility(user) {
  if (!user) return { ok: false, status: 401, error: "Invalid credentials or account temporarily locked." };
  if (!user.email_verified && getUserRole(user) !== "admin") {
    return {
      ok: false,
      status: 403,
      error: "Please verify your email address using the 6-digit OTP or verification link sent to your email before logging in.",
    };
  }
  if (user.approval_status === "Pending" && user.requested_role && user.requested_role !== "student") {
    const label = user.requested_role === "faculty" ? "Teacher" : "Admin";
    return { ok: false, status: 403, error: `Your ${label} account is still pending Admin approval.` };
  }
  if (user.approval_status === "Rejected") {
    return { ok: false, status: 403, error: "Your role request was not approved. Please contact support." };
  }
  return { ok: true, status: 200, error: null };
}

function getUserRole(user) {
  if (!user) return "anonymous";
  if (user.is_staff || user.role === "admin") return "admin";
  if (user.role === "faculty" || user.role === "teacher") return "teacher";
  return "student";
}

function getDeckScope(role) {
  return `deck:${role}`;
}

function createAccessToken(user, sessionKey = "", jti = "") {
  const role = getUserRole(user);
  return jwt.sign(
    {
      sub: String(user.id),
      username: user.username,
      role,
      scope: getDeckScope(role),
      sid: sessionKey,
      jti: jti || crypto.randomUUID(),
      type: "access",
    },
    getJwtSecret(),
    { algorithm: "HS256", expiresIn: `${ACCESS_MINS}m` }
  );
}

function createRefreshToken(user, sessionKey = "", jti = "") {
  const role = getUserRole(user);
  return jwt.sign(
    {
      sub: String(user.id),
      username: user.username,
      role,
      scope: getDeckScope(role),
      sid: sessionKey,
      jti: jti || crypto.randomUUID(),
      type: "refresh",
    },
    getJwtSecret(),
    { algorithm: "HS256", expiresIn: `${REFRESH_DAYS}d` }
  );
}

function decodeJwt(token, expectedType = "access") {
  if (!token) return { payload: null, error: "Missing authentication token." };
  try {
    const payload = jwt.verify(token, getJwtSecret(), { algorithms: ["HS256"] });
    if (payload.type !== expectedType) {
      return { payload: null, error: `Invalid token type; expected '${expectedType}'.` };
    }
    return { payload, error: null };
  } catch (err) {
    return {
      payload: null,
      error: err.name === "TokenExpiredError" ? "Token has expired." : "Invalid authentication token.",
      expired: err.name === "TokenExpiredError",
    };
  }
}

function setAuthCookies(res, sessionKey, accessToken, refreshToken) {
  if (!res) return;
  const isProd = process.env.NODE_ENV === "production";
  const baseOpts = { httpOnly: true, sameSite: "lax", secure: isProd, path: "/" };
  res.cookie(SESSION_COOKIE, sessionKey, { ...baseOpts, maxAge: REFRESH_DAYS * 86400000 });
  res.cookie(ACCESS_COOKIE, accessToken, { ...baseOpts, maxAge: ACCESS_MINS * 60000 });
  res.cookie(REFRESH_COOKIE, refreshToken, { ...baseOpts, maxAge: REFRESH_DAYS * 86400000 });
}

function clearAuthCookies(res) {
  if (!res) return;
  res.clearCookie(SESSION_COOKIE, { path: "/" });
  res.clearCookie(ACCESS_COOKIE, { path: "/" });
  res.clearCookie(REFRESH_COOKIE, { path: "/" });
}

/**
 * Unified issuer for Email/Password, OAuth 2.0, Registration, and API logins.
 * Persists a role-bound Session Key + OAuth Access/Refresh token pair.
 */
async function issueAuthSession(req, res, user, authMethod = "password") {
  const role = getUserRole(user);
  const scope = getDeckScope(role);
  const sessionKey = crypto.randomBytes(32).toString("hex");
  const accessJti = crypto.randomUUID();
  const refreshJti = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + REFRESH_DAYS * 86400000).toISOString();
  const ip = req ? getClientIp(req) : "";
  const ua = req ? String(req.headers?.["user-agent"] || "").slice(0, 250) : "";

  await db.run(
    `INSERT INTO auth_sessions (session_key, user_id, role, auth_method, access_jti, refresh_jti, ip_address, user_agent, expires_at, revoked)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
    sessionKey,
    user.id,
    role,
    authMethod,
    accessJti,
    refreshJti,
    ip,
    ua,
    expiresAt
  );

  const accessToken = createAccessToken(user, sessionKey, accessJti);
  const refreshToken = createRefreshToken(user, sessionKey, refreshJti);

  if (req && req.session) {
    req.session.userId = user.id;
    req.session.sessionKey = sessionKey;
    req.session.role = role;
  }
  setAuthCookies(res, sessionKey, accessToken, refreshToken);

  if (req) {
    req.user = sanitizeUser(user);
    logAudit(req, "AUTH_SESSION_ISSUED", "AuthSession", sessionKey.slice(0, 12), { role, auth_method: authMethod });
  }

  return {
    session_key: sessionKey,
    access_token: accessToken,
    refresh_token: refreshToken,
    token_type: "Bearer",
    expires_in: ACCESS_MINS * 60,
    role,
    scope,
    deck_url: getDeckUrl(role),
  };
}

async function rotateRefreshSession(refreshToken, req = null, res = null, explicitSessionKey = "") {
  const { payload, error } = decodeJwt(refreshToken, "refresh");
  if (error || !payload) return { bundle: null, user: null, session: null, error: error || "Invalid refresh token." };

  if (!payload.sid || !payload.jti) {
    return { bundle: null, user: null, session: null, error: "Refresh token is not bound to a valid session key." };
  }

  const callerSid =
    explicitSessionKey ||
    (req?.body?.session_key ? String(req.body.session_key).trim() : "") ||
    (req?.headers?.["x-session-key"] ? String(req.headers["x-session-key"]).trim() : "") ||
    (!req?.body?.refresh_token ? String(req?.session?.sessionKey || req?.cookies?.[SESSION_COOKIE] || "").trim() : "");

  if (callerSid && callerSid !== payload.sid) {
    return { bundle: null, user: null, session: null, error: "Session key does not match refresh token." };
  }

  const sess = await db.get("SELECT * FROM auth_sessions WHERE session_key = ? AND revoked = 0", payload.sid);
  if (!sess) return { bundle: null, user: null, session: null, error: "Session key has been revoked or does not exist." };
  if (new Date(sess.expires_at).getTime() <= Date.now()) {
    await db.run("UPDATE auth_sessions SET revoked = 1 WHERE session_key = ?", sess.session_key);
    return { bundle: null, user: null, session: null, error: "Session key has expired." };
  }

  const user = await db.get(`SELECT ${USER_COLUMNS} FROM users WHERE id = ? AND is_active = 1`, Number(payload.sub));
  if (!user || user.id !== sess.user_id) {
    return { bundle: null, user: null, session: null, error: "User account is inactive or missing." };
  }

  const dbRole = getUserRole(user);
  if (sess.refresh_jti !== payload.jti || sess.role !== dbRole || payload.role !== dbRole || payload.scope !== getDeckScope(dbRole)) {
    await db.run("UPDATE auth_sessions SET revoked = 1 WHERE session_key = ?", sess.session_key);
    return { bundle: null, user: null, session: null, error: "Role binding mismatch or refresh token replay detected." };
  }

  const newAccessJti = crypto.randomUUID();
  const newRefreshJti = crypto.randomUUID();
  const upd = await db.run(
    "UPDATE auth_sessions SET access_jti = ?, refresh_jti = ? WHERE session_key = ? AND refresh_jti = ? AND revoked = 0",
    newAccessJti,
    newRefreshJti,
    sess.session_key,
    payload.jti
  );
  if (!upd.changes) {
    await db.run("UPDATE auth_sessions SET revoked = 1 WHERE session_key = ?", sess.session_key);
    return { bundle: null, user: null, session: null, error: "Refresh token already rotated or revoked." };
  }

  const accessToken = createAccessToken(user, sess.session_key, newAccessJti);
  const refreshTokenNew = createRefreshToken(user, sess.session_key, newRefreshJti);
  if (req && req.session) {
    req.session.userId = user.id;
    req.session.sessionKey = sess.session_key;
    req.session.role = dbRole;
  }
  setAuthCookies(res, sess.session_key, accessToken, refreshTokenNew);

  const updatedSess = { ...sess, access_jti: newAccessJti, refresh_jti: newRefreshJti };
  return {
    user,
    session: updatedSess,
    error: null,
    bundle: {
      session_key: sess.session_key,
      access_token: accessToken,
      refresh_token: refreshTokenNew,
      token_type: "Bearer",
      expires_in: ACCESS_MINS * 60,
      role: dbRole,
      scope: getDeckScope(dbRole),
      deck_url: getDeckUrl(dbRole),
    },
  };
}

async function revokeAuthSession(req, res) {
  const candidates = new Set();
  if (req?.session?.sessionKey) candidates.add(req.session.sessionKey);
  if (req?.cookies?.[SESSION_COOKIE]) candidates.add(req.cookies[SESSION_COOKIE]);
  if (req?.headers?.["x-session-key"]) candidates.add(String(req.headers["x-session-key"]).trim());

  const authHdr = req?.headers?.authorization || "";
  const tok = authHdr.startsWith("Bearer ") ? authHdr.slice(7).trim() : req?.cookies?.[ACCESS_COOKIE] || "";
  if (tok) {
    try {
      const decoded = jwt.decode(tok);
      if (decoded?.sid) candidates.add(decoded.sid);
    } catch (_) {}
  }

  const keys = [...candidates].filter(Boolean);
  if (keys.length) {
    await db.run(`UPDATE auth_sessions SET revoked = 1 WHERE session_key IN (${keys.map(() => "?").join(",")})`, ...keys);
  }
  clearAuthCookies(res);
}

async function revokeAllUserSessions(userId) {
  if (!userId) return;
  await db.run("UPDATE auth_sessions SET revoked = 1 WHERE user_id = ?", Number(userId));
}

/**
 * Validates BOTH the OAuth 2.0 Access Token AND the server-side Session Key + Role Binding.
 */
async function resolveAuthenticatedContext(req, res) {
  const authHdr = req.headers.authorization || "";
  const hasBearer = authHdr.startsWith("Bearer ");
  const bearerToken = hasBearer ? authHdr.slice(7).trim() : "";
  const headerSessionKey = req.headers["x-session-key"] ? String(req.headers["x-session-key"]).trim() : "";

  if (hasBearer) {
    const { payload, error } = decodeJwt(bearerToken, "access");
    if (error || !payload) return { user: null, role: "anonymous", error: error || "Invalid access token." };
    if (!payload.sid || !payload.jti) return { user: null, role: "anonymous", error: "Token missing session key binding." };
    if (headerSessionKey && headerSessionKey !== payload.sid) {
      return { user: null, role: "anonymous", error: "Session key header does not match OAuth token." };
    }
    return verifyPayloadAgainstSession(payload);
  }

  const sessionKey = headerSessionKey || req.session?.sessionKey || req.cookies?.[SESSION_COOKIE] || "";
  const cookieAccess = (req.cookies?.[ACCESS_COOKIE] || "").trim();
  const cookieRefresh = (req.cookies?.[REFRESH_COOKIE] || "").trim();

  if (!sessionKey) {
    return { user: null, role: "anonymous", error: "Missing session key." };
  }
  if (req.session?.sessionKey && req.cookies?.[SESSION_COOKIE] && req.session.sessionKey !== req.cookies[SESSION_COOKIE]) {
    return { user: null, role: "anonymous", error: "Session key mismatch." };
  }

  if (cookieAccess) {
    const { payload, error, expired } = decodeJwt(cookieAccess, "access");
    if (!error && payload) {
      if (payload.sid !== sessionKey) {
        return { user: null, role: "anonymous", error: "OAuth token session binding mismatch." };
      }
      return verifyPayloadAgainstSession(payload);
    }
    if (!expired) {
      return { user: null, role: "anonymous", error: error || "Invalid access token." };
    }
  }

  // Access token missing or expired -> attempt seamless refresh rotation bound to the exact same sessionKey
  if (cookieRefresh) {
    const rotated = await rotateRefreshSession(cookieRefresh, req, res);
    if (rotated.user && rotated.session && rotated.session.session_key === sessionKey) {
      const role = getUserRole(rotated.user);
      return {
        user: rotated.user,
        role,
        session: rotated.session,
        jwtPayload: {
          sub: String(rotated.user.id),
          username: rotated.user.username,
          role,
          scope: getDeckScope(role),
          sid: sessionKey,
          jti: rotated.session.access_jti,
          type: "access",
        },
        error: null,
      };
    }
  }

  return { user: null, role: "anonymous", error: "Authentication expired or invalid." };
}

async function verifyPayloadAgainstSession(payload) {
  const sess = await db.get("SELECT * FROM auth_sessions WHERE session_key = ? AND revoked = 0", payload.sid);
  if (!sess) return { user: null, role: "anonymous", error: "Session key is revoked or invalid." };
  if (new Date(sess.expires_at).getTime() <= Date.now()) {
    await db.run("UPDATE auth_sessions SET revoked = 1 WHERE session_key = ?", sess.session_key);
    return { user: null, role: "anonymous", error: "Session key has expired." };
  }
  if (sess.access_jti !== payload.jti || sess.user_id !== Number(payload.sub)) {
    return { user: null, role: "anonymous", error: "OAuth token does not match active session." };
  }

  const user = await db.get(`SELECT ${USER_COLUMNS} FROM users WHERE id = ? AND is_active = 1`, sess.user_id);
  if (!user) return { user: null, role: "anonymous", error: "User account is inactive or missing." };

  const dbRole = getUserRole(user);
  if (sess.role !== dbRole || payload.role !== dbRole || payload.scope !== getDeckScope(dbRole)) {
    await db.run("UPDATE auth_sessions SET revoked = 1 WHERE session_key = ?", sess.session_key);
    return { user: null, role: "anonymous", error: "Session role mismatch; please sign in again." };
  }

  return { user, role: dbRole, session: sess, jwtPayload: { ...payload, role: dbRole }, error: null };
}

async function loadUserMiddleware(req, res, next) {
  try {
    const cleanPath = req.path.length > 1 ? req.path.replace(/\/+$/, "") : req.path;
    const isTokenRefreshRoute = cleanPath === "/auth/refresh" || cleanPath === "/api/auth/refresh" || cleanPath === "/oauth/token";
    if (isTokenRefreshRoute) {
      req.user = null;
      req.authSession = null;
      req.jwtUser = null;
      res.locals.user = null;
      res.locals.userRole = "anonymous";
      res.locals.deckUrl = "/login";
      return next();
    }
    const ctx = await resolveAuthenticatedContext(req, res);
    if (!ctx.user) {
      const hadStaleBrowserAuth = Boolean(
        req.session?.userId ||
          req.session?.sessionKey ||
          req.cookies?.[SESSION_COOKIE] ||
          req.cookies?.[ACCESS_COOKIE] ||
          req.cookies?.[REFRESH_COOKIE]
      );
      if (hadStaleBrowserAuth && !req.headers.authorization && !req.headers["x-session-key"]) {
        if (req.session) {
          delete req.session.userId;
          delete req.session.sessionKey;
          delete req.session.role;
        }
        clearAuthCookies(res);
      }
    }
    req._authCtx = ctx;
    req.user = sanitizeUser(ctx.user);
    req.authSession = ctx.session || null;
    req.jwtUser = ctx.jwtPayload || null;
    res.locals.user = req.user;
    res.locals.userRole = ctx.user ? ctx.role : "anonymous";
    res.locals.deckUrl = ctx.user ? getDeckUrl(ctx.role) : "/login";
    return next();
  } catch (err) {
    return next(err);
  }
}

function roleRequired(...allowedRoles) {
  const allowed = new Set(allowedRoles);
  return (req, res, next) => {
    if (!req.user || !req.authSession) {
      if (req.xhr || String(req.headers.accept || "").includes("application/json")) {
        return res.status(401).json({ error: "Session revoked or unauthenticated.", redirect_to: "/login" });
      }
      return res.redirect(`/login?next=${encodeURIComponent(req.originalUrl)}`);
    }
    const role = getUserRole(req.user);
    const expectedScope = getDeckScope(role);
    const ownDeck = getDeckUrl(role);
    if (!allowed.has(role) || req.authSession.role !== role || req.jwtUser?.scope !== expectedScope) {
      logAudit(req, "PERMISSION_DENIED", "Deck", req.originalUrl, {
        user_role: role,
        required: [...allowed],
        deck_url: ownDeck,
      });
      res.setHeader("X-Redirect-Deck", ownDeck);
      res.setHeader("Refresh", `0; url=${ownDeck}`);
      if (req.xhr || String(req.headers.accept || "").includes("application/json")) {
        return res.status(403).json({
          error: "Cross-deck access forbidden.",
          role,
          redirect_to: ownDeck,
          allowed_deck: ownDeck,
        });
      }
      return res.status(403).render("errors/403", {
        requiredRoles: [...allowed],
        userRole: role,
        deckUrl: ownDeck,
        autoRedirectDeck: ownDeck,
      });
    }
    next();
  };
}

function loginRequired(req, res, next) {
  if (!req.user || !req.authSession) {
    return res.redirect(`/login?next=${encodeURIComponent(req.originalUrl)}`);
  }
  next();
}

function jwtRequired(allowedRoles = null) {
  const allowed = allowedRoles ? new Set(allowedRoles) : null;
  return async (req, res, next) => {
    try {
      const ctx = req._authCtx || (await resolveAuthenticatedContext(req, res));
      if (!ctx.user || !ctx.session) {
        return res.status(401).json({
          error: ctx.error || "Unauthorized: valid OAuth token and Session Key required.",
          redirect_to: "/login",
        });
      }
      if (allowed && !allowed.has(ctx.role)) {
        const ownDeck = getDeckUrl(ctx.role);
        logAudit(req, "API_PERMISSION_DENIED", "Endpoint", req.originalUrl, {
          user_role: ctx.role,
          required: [...allowed],
          redirect_to: ownDeck,
        });
        res.setHeader("X-Redirect-Deck", ownDeck);
        return res.status(403).json({
          error: "Cross-deck access forbidden.",
          role: ctx.role,
          redirect_to: ownDeck,
          allowed_deck: ownDeck,
        });
      }
      req.user = sanitizeUser(ctx.user);
      req.authSession = ctx.session;
      req.jwtUser = ctx.jwtPayload;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

function clearAuthLockout(identifiers, clientIp = "") {
  const ip = String(clientIp || "").trim();
  for (const raw of Array.isArray(identifiers) ? identifiers : [identifiers]) {
    const norm = String(raw || "").trim().toLowerCase();
    if (!norm) continue;
    cacheDel(`auth_fail:${norm}`);
    cacheDel(`auth_lock:${norm}`);
    if (ip) {
      cacheDel(`auth_fail:${ip}:${norm}`);
      cacheDel(`auth_lock:${ip}:${norm}`);
    }
  }
}

async function authenticateIdentifierAsync(identifier, password, clientIp = "") {
  if (typeof identifier !== "string" || typeof password !== "string") return { user: null, locked: false };
  const norm = identifier.trim().toLowerCase();
  const ip = String(clientIp || "").trim();
  if (!norm || !password || norm.length > 254 || password.length > 128) return { user: null, locked: false };

  const user =
    (await db.get(`SELECT ${USER_COLUMNS}, password_hash FROM users WHERE lower(username) = ? AND is_active = 1`, norm)) ||
    (norm.includes("@")
      ? await db.get(`SELECT ${USER_COLUMNS}, password_hash FROM users WHERE lower(email) = ? AND is_active = 1`, norm)
      : null);

  const lockId = user ? `u:${user.id}` : norm;
  const lockKey = `auth_lock:${lockId}`;
  const failKey = `auth_fail:${lockId}`;
  const ipLockKey = ip ? `auth_lock:${ip}:${lockId}` : "";
  const ipFailKey = ip ? `auth_fail:${ip}:${lockId}` : "";
  if ((ipLockKey && cacheGet(ipLockKey)) || cacheGet(lockKey)) return { user: null, locked: true };

  if (!user || !(await verifyPasswordAsync(password, user.password_hash))) {
    const fails = (cacheGet(failKey) || 0) + 1;
    cacheSet(failKey, fails, 900);
    if (fails >= 10) cacheSet(lockKey, true, 900);
    let ipFails = 0;
    if (ipFailKey) {
      ipFails = (cacheGet(ipFailKey) || 0) + 1;
      cacheSet(ipFailKey, ipFails, 900);
      if (ipFails >= 5) cacheSet(ipLockKey, true, 900);
    }
    logger.warn(
      { event: "auth_failed", identifier: norm, fails, ipFails, locked: fails >= 10 || ipFails >= 5 },
      "Failed login attempt"
    );
    return { user: null, locked: false };
  }
  clearAuthLockout([lockId, norm, user.username, user.email], ip);
  rotatePasswordHashOnLogin(user, password);
  return { user: sanitizeUser(user), locked: false };
}

function createEmailVerifyToken(user) {
  return jwt.sign(
    { sub: String(user.id), email: String(user.email || "").trim().toLowerCase(), type: "email_verify" },
    getJwtSecret(),
    { algorithm: "HS256", expiresIn: "24h" }
  );
}

function verifyEmailToken(token) {
  const { payload, error } = decodeJwt(token, "email_verify");
  if (error || !payload || !payload.sub || !payload.email) return null;
  return { userId: Number(payload.sub), email: String(payload.email).toLowerCase() };
}

async function getTeacherFaculty(user) {
  if (!user) return null;
  return (await db.get("SELECT * FROM faculty WHERE user_id = ?", user.id)) || null;
}

function generateTotpSecret() {
  return generateSecret();
}

function generateTotpUri(label, secret) {
  return generateURI({ issuer: "NXT IAS", label: String(label || "admin"), secret });
}

function verifyTotpCode(token, secret) {
  const cleanTok = String(token || "").replace(/\s+/g, "");
  const cleanSec = String(secret || "").trim();
  if (!/^\d{6}$/.test(cleanTok) || !cleanSec) return false;
  try {
    const res = verifySync({ token: cleanTok, secret: cleanSec });
    return Boolean(res && res.valid);
  } catch {
    return false;
  }
}

const OTP_TTL_MS = 5 * 60 * 1000;
const OTP_RESEND_COOLDOWN_MS = 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;

function hashEmailOtp(otp, email) {
  const cleanEmail = normalizeEmail(email);
  const cleanOtp = String(otp || "").trim();
  return crypto.createHmac("sha256", getJwtSecret()).update(`${cleanEmail}:${cleanOtp}`).digest("hex");
}

async function createEmailOtp(userId, rawEmail) {
  const email = normalizeEmail(rawEmail);
  const otpCode = String(crypto.randomInt(100000, 1000000));
  const otpHash = hashEmailOtp(otpCode, email);
  const nowIso = new Date().toISOString();
  const expiresAt = new Date(Date.now() + OTP_TTL_MS).toISOString();
  await db.run("UPDATE email_otps SET consumed = 1 WHERE user_id = ? AND consumed = 0", userId);
  await db.run(
    "INSERT INTO email_otps (user_id, email, otp_hash, expires_at, last_sent_at, attempts, consumed) VALUES (?, ?, ?, ?, ?, 0, 0)",
    userId,
    email,
    otpHash,
    expiresAt,
    nowIso
  );
  return { otpCode, expiresAt };
}

async function canResendEmailOtp(rawEmail) {
  const email = normalizeEmail(rawEmail);
  const last = await db.get(
    "SELECT last_sent_at FROM email_otps WHERE lower(email) = lower(?) ORDER BY id DESC LIMIT 1",
    email
  );
  if (!last || !last.last_sent_at) return { ok: true, waitSeconds: 0 };
  const elapsed = Date.now() - new Date(last.last_sent_at).getTime();
  if (elapsed < OTP_RESEND_COOLDOWN_MS) {
    return { ok: false, waitSeconds: Math.max(1, Math.ceil((OTP_RESEND_COOLDOWN_MS - elapsed) / 1000)) };
  }
  return { ok: true, waitSeconds: 0 };
}

async function verifyEmailOtp(rawEmail, rawOtp) {
  const email = normalizeEmail(rawEmail);
  const otp = String(rawOtp || "").trim();
  if (!email || !/^\d{6}$/.test(otp)) {
    return { ok: false, status: 400, error: "Please enter a valid 6-digit OTP." };
  }
  const row = await db.get(
    "SELECT id, user_id, otp_hash, expires_at, attempts FROM email_otps WHERE lower(email) = lower(?) AND consumed = 0 ORDER BY id DESC LIMIT 1",
    email
  );
  if (!row) {
    return { ok: false, status: 400, error: "Invalid or expired 6-digit OTP. Please request a new OTP." };
  }
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    await db.run("UPDATE email_otps SET consumed = 1 WHERE id = ?", row.id);
    return { ok: false, status: 400, error: "Verification OTP has expired (5-minute limit). Please request a new OTP." };
  }
  const attUpd = await db.run(
    "UPDATE email_otps SET attempts = attempts + 1 WHERE id = ? AND consumed = 0 AND attempts < ?",
    row.id,
    OTP_MAX_ATTEMPTS
  );
  if (!attUpd.changes) {
    await db.run("UPDATE email_otps SET consumed = 1 WHERE id = ?", row.id);
    return { ok: false, status: 429, error: "Too many incorrect OTP attempts. Please request a new OTP." };
  }
  const fresh = await db.get("SELECT attempts FROM email_otps WHERE id = ?", row.id);
  const usedAttempts = Number(fresh?.attempts || Number(row.attempts || 0) + 1);
  const candidateHash = hashEmailOtp(otp, email);
  const a = Buffer.from(candidateHash, "hex");
  const b = Buffer.from(String(row.otp_hash || ""), "hex");
  const matched = a.length === b.length && a.length > 0 && crypto.timingSafeEqual(a, b);
  if (!matched) {
    if (usedAttempts >= OTP_MAX_ATTEMPTS) {
      await db.run("UPDATE email_otps SET consumed = 1 WHERE id = ?", row.id);
      return { ok: false, status: 429, error: "Too many incorrect OTP attempts. Please request a new OTP." };
    }
    const remaining = OTP_MAX_ATTEMPTS - usedAttempts;
    return { ok: false, status: 400, error: `Invalid 6-digit OTP. ${remaining} attempt${remaining === 1 ? "" : "s"} remaining.` };
  }
  const win = await db.run("UPDATE email_otps SET consumed = 1 WHERE id = ? AND consumed = 0", row.id);
  if (!win.changes) {
    return { ok: false, status: 400, error: "Invalid or expired 6-digit OTP. Please request a new OTP." };
  }
  await db.run("UPDATE users SET email_verified = 1 WHERE id = ? AND lower(email) = lower(?)", row.user_id, email);
  return { ok: true, status: 200, userId: row.user_id };
}

module.exports = {
  SESSION_COOKIE,
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  hashPassword,
  hashPasswordArgon2,
  verifyPassword,
  verifyPasswordAsync,
  validatePasswordStrength,
  isPasswordCompromised,
  getUserRole,
  getDeckScope,
  createAccessToken,
  createRefreshToken,
  createEmailVerifyToken,
  verifyEmailToken,
  decodeJwt,
  issueAuthSession,
  rotateRefreshSession,
  revokeAuthSession,
  revokeAllUserSessions,
  clearAuthCookies,
  loadUserMiddleware,
  roleRequired,
  loginRequired,
  studentRequired: roleRequired("student"),
  teacherRequired: roleRequired("teacher"),
  adminRequired: roleRequired("admin"),
  jwtRequired,
  authenticateIdentifierAsync,
  clearAuthLockout,
  checkLoginEligibility,
  isValidEmail,
  normalizeEmail,
  validateRegistrationEmail,
  OTP_TTL_MS,
  OTP_RESEND_COOLDOWN_MS,
  OTP_MAX_ATTEMPTS,
  hashEmailOtp,
  createEmailOtp,
  canResendEmailOtp,
  verifyEmailOtp,
  getTeacherFaculty,
  generateTotpSecret,
  generateTotpUri,
  verifyTotpCode,
};
