"use strict";

const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");
const multer = require("multer");
const { db } = require("./db");

const MEDIA_ROOT = path.join(__dirname, "..", "media");
if (!fs.existsSync(MEDIA_ROOT)) fs.mkdirSync(MEDIA_ROOT, { recursive: true });

const ALLOWED_IMAGE_EXT = new Set([".png", ".jpg", ".jpeg", ".webp"]);
const ALLOWED_DOC_EXT = new Set([".pdf", ".txt", ".md"]);
const ALLOWED_VIDEO_EXT = new Set([".mp4", ".webm", ".mkv"]);

// shortcut: single-process in-memory TTL store (sufficient for 1 Hostinger Node process; move reg_otp to DB if scaling to multiple workers)
const _memStore = new Map();
function cacheGet(key) {
  const entry = _memStore.get(key);
  if (!entry) return undefined;
  if (entry.exp && Date.now() > entry.exp) {
    _memStore.delete(key);
    return undefined;
  }
  return entry.val;
}
const MEM_STORE_MAX = 10000;
function cacheSet(key, val, ttlSeconds = 60) {
  const now = Date.now();
  if (_memStore.size >= MEM_STORE_MAX && !_memStore.has(key)) {
    for (const [k, entry] of _memStore.entries()) {
      if (entry.exp && now > entry.exp) _memStore.delete(k);
    }
    if (_memStore.size >= MEM_STORE_MAX) {
      const oldest = _memStore.keys().next().value;
      if (oldest !== undefined) _memStore.delete(oldest);
    }
  }
  _memStore.set(key, { val, exp: now + ttlSeconds * 1000 });
}
function cacheDel(key) {
  _memStore.delete(key);
}

// Periodic 60s sweep of expired in-memory rate-limit keys and DB sessions
setInterval(async () => {
  const now = Date.now();
  for (const [k, entry] of _memStore.entries()) {
    if (entry.exp && now > entry.exp) _memStore.delete(k);
  }
  try {
    await db.run("DELETE FROM http_sessions WHERE expires_at <= ?", now);
    await db.run("UPDATE auth_sessions SET revoked = 1 WHERE revoked = 0 AND expires_at <= ?", new Date().toISOString());
  } catch (_) {}
}, 60 * 1000).unref();

function createSqliteSessionStore(session) {
  class DbSessionStore extends session.Store {
    async get(sid, cb) {
      try {
        const row = await db.get("SELECT sess_json, expires_at FROM http_sessions WHERE sid = ?", sid);
        if (!row) return cb(null, null);
        if (Number(row.expires_at) <= Date.now()) {
          await db.run("DELETE FROM http_sessions WHERE sid = ?", sid);
          return cb(null, null);
        }
        return cb(null, JSON.parse(row.sess_json));
      } catch (err) {
        return cb(err);
      }
    }
    async set(sid, sess, cb) {
      try {
        const maxAge = sess?.cookie?.maxAge || 7 * 24 * 60 * 60 * 1000;
        const exp = sess?.cookie?.expires ? new Date(sess.cookie.expires).getTime() : Date.now() + maxAge;
        await db.run(
          "INSERT INTO http_sessions (sid, sess_json, expires_at) VALUES (?, ?, ?) ON CONFLICT(sid) DO UPDATE SET sess_json = excluded.sess_json, expires_at = excluded.expires_at",
          sid,
          JSON.stringify(sess),
          exp
        );
        return cb && cb(null);
      } catch (err) {
        return cb && cb(err);
      }
    }
    async destroy(sid, cb) {
      try {
        await db.run("DELETE FROM http_sessions WHERE sid = ?", sid);
        return cb && cb(null);
      } catch (err) {
        return cb && cb(err);
      }
    }
    touch(sid, sess, cb) {
      return this.set(sid, sess, cb);
    }
  }
  return new DbSessionStore();
}

function getClientIp(req) {
  if (req && req.ip) return String(req.ip).trim();
  return req?.socket?.remoteAddress || "127.0.0.1";
}

function cleanStr(val, maxLen = 0) {
  if (typeof val !== "string") return "";
  const trimmed = val.trim();
  return maxLen > 0 ? trimmed.slice(0, maxLen) : trimmed;
}

function isRateLimited(scopeKey, limit = 30, windowSeconds = 60) {
  const now = Date.now();
  const entry = _memStore.get(scopeKey);
  if (entry && (!entry.exp || now <= entry.exp)) {
    entry.val = (typeof entry.val === "number" ? entry.val : 0) + 1;
    return entry.val > limit;
  }
  cacheSet(scopeKey, 1, windowSeconds);
  return 1 > limit;
}

function rateLimitMiddleware(scope, limit = 5, windowSeconds = 60, message = "Too many requests. Please try again shortly.") {
  return (req, res, next) => {
    const ip = getClientIp(req);
    if (isRateLimited(`rl:${scope}:${ip}`, limit, windowSeconds)) {
      return res.status(429).json({ error: message });
    }
    next();
  };
}

function logAudit(req, action, targetModel = "", targetId = "", metadata = {}) {
  try {
    const actorId = req?.user?.id || null;
    const ip = req ? getClientIp(req) : "";
    db.run(
      "INSERT INTO audit_logs (actor_id, action, target_model, target_id, ip_address, metadata_json) VALUES (?, ?, ?, ?, ?, ?)",
      actorId,
      action,
      targetModel,
      String(targetId || ""),
      ip,
      JSON.stringify(metadata || {})
    ).catch(() => {});
  } catch (_) {}
}

function matchesSignature(ext, buf) {
  if (!buf || buf.length === 0) return false;
  if (ext === ".pdf") return buf.subarray(0, 4).toString("ascii") === "%PDF";
  if (ext === ".png") return buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (ext === ".jpg" || ext === ".jpeg") return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  if (ext === ".webp") return buf.length >= 12 && buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP";
  if (ext === ".mp4") return buf.subarray(0, 16).includes(Buffer.from("ftyp"));
  if (ext === ".webm" || ext === ".mkv") return buf.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
  if (ext === ".txt" || ext === ".md") return !buf.includes(0x00);
  if (ext === ".docx") return buf.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
  return true;
}

function unlinkTempFile(filePath) {
  if (!filePath) return;
  try {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch (_) {}
}

async function validateAndSaveUpload(file, subdir, allowedExts, maxMb = 15) {
  if (!file) return { ok: false, error: "No file provided." };
  try {
    const ext = path.extname(file.originalname || "").toLowerCase();
    if (!allowedExts.has(ext)) {
      return { ok: false, error: `Unsupported file type '${ext}'. Allowed: ${Array.from(allowedExts).sort().join(", ")}` };
    }
    if (file.size > maxMb * 1024 * 1024) {
      return { ok: false, error: `File exceeds maximum allowed size of ${maxMb} MB.` };
    }
    let headerBuf = null;
    if (file.buffer) {
      headerBuf = file.buffer.subarray(0, 32);
    } else if (file.path) {
      const fh = await fs.promises.open(file.path, "r");
      try {
        const tmp = Buffer.alloc(32);
        const { bytesRead } = await fh.read(tmp, 0, 32, 0);
        headerBuf = tmp.subarray(0, bytesRead);
      } finally {
        await fh.close();
      }
    }
    if (!matchesSignature(ext, headerBuf)) {
      return { ok: false, error: `File content does not match declared type '${ext}'.` };
    }
    const destDir = path.join(MEDIA_ROOT, subdir);
    await fs.promises.mkdir(destDir, { recursive: true });
    const fname = `${crypto.randomUUID().replace(/-/g, "")}${ext}`;
    const relPath = `${subdir}/${fname}`.replace(/\\/g, "/");
    const destPath = path.join(MEDIA_ROOT, relPath);
    if (file.buffer) {
      await fs.promises.writeFile(destPath, file.buffer);
    } else if (file.path) {
      await fs.promises.copyFile(file.path, destPath);
    }
    return { ok: true, relPath };
  } finally {
    unlinkTempFile(file.path);
  }
}

function removeMediaFile(relPath) {
  if (!relPath) return;
  const root = path.resolve(MEDIA_ROOT);
  const abs = path.resolve(root, relPath);
  if (abs === root || !abs.startsWith(root + path.sep)) return;
  try {
    if (fs.existsSync(abs)) fs.unlinkSync(abs);
  } catch (_) {}
}

function serveProtectedMedia(res, relPath, asAttachment = false) {
  if (!relPath) return res.status(404).send("Not found");
  const root = path.resolve(MEDIA_ROOT);
  const abs = path.resolve(root, relPath);
  if ((abs !== root && !abs.startsWith(root + path.sep)) || !fs.existsSync(abs)) {
    return res.status(404).send("File not found");
  }
  if (asAttachment) {
    res.setHeader("Content-Disposition", `attachment; filename="${path.basename(abs)}"`);
  }
  return res.sendFile(abs);
}

const MULTIPART_CSRF_PATHS = new Set([
  "/human-intervention",
  "/student/mains",
  "/teacher/recordings",
  "/teacher/notes",
  "/teacher/mains-review",
  "/teacher/test-builder",
  "/manage/courses/create",
  "/manage/testimonials",
]);

function csrfMiddleware(req, res, next) {
  if (!req.session) return next();
  if (!req.session.csrfToken) {
    req.session.csrfToken = crypto.randomBytes(24).toString("hex");
  }
  res.locals.csrfToken = req.session.csrfToken;
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  const cleanPath = req.path.length > 1 ? req.path.replace(/\/+$/, "") : req.path;
  if (cleanPath.startsWith("/api/") || cleanPath === "/oauth/token" || cleanPath === "/auth/refresh" || cleanPath === "/auth/revoke") {
    return next();
  }
  const ct = String(req.headers["content-type"] || "").toLowerCase();
  if (ct.startsWith("multipart/form-data") && MULTIPART_CSRF_PATHS.has(cleanPath) && !req.headers["x-csrftoken"]) {
    return next();
  }
  const submitted = req.body?.csrfmiddlewaretoken || req.headers["x-csrftoken"];
  if (!submitted || submitted !== req.session.csrfToken) {
    return res.status(403).send("CSRF verification failed.");
  }
  next();
}

function verifyMultipartCsrf(req, res, next) {
  const expected = req.session?.csrfToken;
  const submitted = req.body?.csrfmiddlewaretoken || req.headers["x-csrftoken"];
  if (!expected || !submitted || submitted !== expected) {
    return res.status(403).send("CSRF verification failed.");
  }
  next();
}

const DECK_ROUTES = {
  student: "/student/dashboard",
  teacher: "/teacher/dashboard",
  admin: "/manage/dashboard",
};

function getDeckUrl(role) {
  return DECK_ROUTES[role] || DECK_ROUTES.student;
}

function safeRedirectTarget(role, nextUrl) {
  const fallback = getDeckUrl(role);
  if (!nextUrl || typeof nextUrl !== "string") return fallback;
  const clean = nextUrl.trim();
  if (!clean.startsWith("/") || clean.startsWith("//")) return fallback;
  const allowedPrefixes = {
    student: ["/student"],
    teacher: ["/teacher"],
    admin: ["/manage"],
  }[role] || [];
  if (allowedPrefixes.some((p) => clean === p || clean.startsWith(`${p}/`) || clean.startsWith(`${p}?`))) {
    return clean;
  }
  return fallback;
}

function wrapAsyncRouter(router) {
  if (!router || !Array.isArray(router.stack)) return router;
  for (const layer of router.stack) {
    if (layer.route && Array.isArray(layer.route.stack)) {
      for (const routeLayer of layer.route.stack) {
        const fn = routeLayer.handle;
        if (typeof fn === "function" && fn.length < 4 && !fn.__asyncWrapped) {
          const wrapped = (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
          wrapped.__asyncWrapped = true;
          routeLayer.handle = wrapped;
        }
      }
    }
  }
  return router;
}

function createDiskUpload(maxMb = 20) {
  const uploader = multer({
    storage: multer.diskStorage({
      destination: (_req, _file, cb) => cb(null, os.tmpdir()),
      filename: (req, file, cb) => {
        const fname = `nxtias_up_${crypto.randomUUID()}${path.extname(file.originalname || "").toLowerCase()}`;
        if (!Array.isArray(req._uploadTempPaths)) req._uploadTempPaths = [];
        req._uploadTempPaths.push(path.join(os.tmpdir(), fname));
        cb(null, fname);
      },
    }),
    limits: { fileSize: maxMb * 1024 * 1024 },
  });
  const origSingle = uploader.single.bind(uploader);
  uploader.single = (fieldName) => {
    const mw = origSingle(fieldName);
    return (req, res, next) => {
      const cleanup = () => {
        if (req.file?.path) unlinkTempFile(req.file.path);
        if (Array.isArray(req._uploadTempPaths)) {
          for (const p of req._uploadTempPaths) unlinkTempFile(p);
          req._uploadTempPaths = [];
        }
      };
      res.once("finish", cleanup);
      res.once("close", cleanup);
      mw(req, res, (err) => {
        if (err) {
          cleanup();
          return next(err);
        }
        next();
      });
    };
  };
  return uploader;
}

function safeJsonParse(raw, fallback = {}) {
  try {
    const parsed = JSON.parse(raw || "");
    return parsed !== null && typeof parsed === "object" ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function setFlash(req, type, text) {
  if (!req || !req.session) return;
  req.session.flashes = req.session.flashes || [];
  req.session.flashes.push({ type, text });
}

module.exports = {
  MEDIA_ROOT,
  ALLOWED_IMAGE_EXT,
  ALLOWED_DOC_EXT,
  ALLOWED_VIDEO_EXT,
  DECK_ROUTES,
  getDeckUrl,
  cacheGet,
  cacheSet,
  cacheDel,
  cleanStr,
  getClientIp,
  isRateLimited,
  rateLimitMiddleware,
  logAudit,
  createDiskUpload,
  validateAndSaveUpload,
  removeMediaFile,
  serveProtectedMedia,
  csrfMiddleware,
  verifyMultipartCsrf,
  createSqliteSessionStore,
  safeRedirectTarget,
  safeJsonParse,
  setFlash,
  wrapAsyncRouter,
};
