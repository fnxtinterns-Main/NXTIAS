"use strict";

const crypto = require("crypto");
const express = require("express");
const { db } = require("../db");
const { adminRequired, generateTotpSecret, generateTotpUri, hashPasswordArgon2, isPasswordCompromised, issueAuthSession, revokeAllUserSessions, validatePasswordStrength, verifyPasswordAsync, verifyTotpCode } = require("../auth");
const { ALLOWED_IMAGE_EXT, cacheDel, cleanStr, createDiskUpload, isRateLimited, logAudit, removeMediaFile, setFlash, validateAndSaveUpload, verifyMultipartCsrf } = require("../security");
const { istDateString, publishCurrentAffairsArticle } = require("../services");

function parseCourseFee(raw) {
  const s = raw !== undefined ? String(raw).trim().replace(/[,\s]/g, "") : "";
  if (s === "") return { ok: true, empty: true, fee: null };
  const n = Number(s);
  if (!Number.isFinite(n) || n < 0) return { ok: false, empty: false, fee: null };
  return { ok: true, empty: false, fee: Math.round(n) };
}

const router = express.Router();
const upload = createDiskUpload(20);

router.get("/dashboard", adminRequired, async (req, res) => {
  const totalRevenue = (await db.get("SELECT COALESCE(SUM(amount), 0) AS t FROM payments WHERE status = 'Paid'")).t;
  const totalEnrollments = (await db.get("SELECT COUNT(*) AS c FROM enrollments WHERE status IN ('Active', 'Waitlist')")).c;
  const convertedUsers = (await db.get("SELECT COUNT(DISTINCT user_id) AS c FROM enrollments WHERE status IN ('Active', 'Waitlist')")).c;
  const totalUsers = (await db.get("SELECT COUNT(*) AS c FROM users")).c || 1;
  const conversionRate = Math.min(100, Number(((convertedUsers / totalUsers) * 100).toFixed(1)));
  const stageStats = await db.all("SELECT stage, COUNT(*) AS cnt FROM courses GROUP BY stage ORDER BY stage");
  const referralStats = await db.all(
    "SELECT referral_code, COUNT(*) AS admissions, SUM(amount) AS revenue FROM payments WHERE status = 'Paid' AND referral_code != '' GROUP BY referral_code ORDER BY revenue DESC LIMIT 8"
  );
  const couponStats = await db.all(
    "SELECT coupon_code, COUNT(*) AS admissions, SUM(amount) AS revenue FROM payments WHERE status = 'Paid' AND coupon_code != '' GROUP BY coupon_code ORDER BY revenue DESC LIMIT 8"
  );
  const pendingRoleRequests = await db.all(
    "SELECT id, username, email, full_name, requested_role, created_at FROM users WHERE approval_status = 'Pending' ORDER BY id DESC"
  );
  res.render("manage/dashboard", {
    totalRevenue,
    totalEnrollments,
    conversionRate,
    totalCourses: (await db.get("SELECT COUNT(*) AS c FROM courses")).c,
    totalBatches: (await db.get("SELECT COUNT(*) AS c FROM batches")).c,
    chartLabelsJson: JSON.stringify(stageStats.map((s) => s.stage)),
    chartValuesJson: JSON.stringify(stageStats.map((s) => s.cnt)),
    referralStats,
    couponStats,
    pendingRoleRequests,
  });
});

router.get("/courses/create", adminRequired, async (req, res) => {
  const courses = await db.all("SELECT * FROM courses ORDER BY id DESC");
  res.render("manage/courses", { courses });
});

router.post("/courses/create", adminRequired, upload.single("poster"), verifyMultipartCsrf, async (req, res) => {
  const action = (req.body.action || "create_course").trim();
  if (action === "delete_course") {
    const cid = Number(req.body.course_id);
    if (cid) {
      const existing = await db.get("SELECT poster FROM courses WHERE id = ?", cid);
      const sessFiles = await db.all(
        "SELECT s.notes_file, r.video_file FROM class_sessions s JOIN batches b ON b.id = s.batch_id LEFT JOIN recordings r ON r.session_id = s.id WHERE b.course_id = ?",
        cid
      );
      await db.transaction(async () => {
        await db.run("DELETE FROM tests WHERE course_id = ?", cid);
        await db.run("DELETE FROM courses WHERE id = ?", cid);
      });
      if (existing?.poster) removeMediaFile(existing.poster);
      for (const sf of sessFiles) {
        if (sf.notes_file) removeMediaFile(sf.notes_file);
        if (sf.video_file) removeMediaFile(sf.video_file);
      }
      logAudit(req, "COURSE_DELETED", "Course", cid);
      setFlash(req, "success", "Course deleted.");
    }
    return res.redirect("/manage/courses/create");
  }
  if (action === "edit_course") {
    const cid = Number(req.body.course_id);
    const course = await db.get("SELECT * FROM courses WHERE id = ?", cid);
    if (course) {
      let posterRel = course.poster || "";
      let oldPosterToRemove = "";
      let newPosterSaved = false;
      if (req.file) {
        const up = await validateAndSaveUpload(req.file, "courses/posters", ALLOWED_IMAGE_EXT, 20);
        if (!up.ok) {
          setFlash(req, "error", up.error);
          return res.redirect("/manage/courses/create");
        }
        oldPosterToRemove = course.poster || "";
        posterRel = up.relPath;
        newPosterSaved = true;
      }
      const feeParsed = parseCourseFee(req.body.fee);
      if (!feeParsed.ok) {
        if (newPosterSaved) removeMediaFile(posterRel);
        setFlash(req, "error", "Please enter a valid non-negative course fee.");
        return res.redirect("/manage/courses/create");
      }
      const nextFee = feeParsed.empty ? course.fee : feeParsed.fee;
      await db.run(
        "UPDATE courses SET title = ?, fee = ?, duration = ?, stage = ?, mode = ?, medium = ?, description = ?, is_featured = ?, poster = ? WHERE id = ?",
        (req.body.title || course.title).trim(),
        nextFee,
        (req.body.duration || course.duration).trim(),
        req.body.stage || course.stage,
        req.body.mode || course.mode,
        (req.body.medium || course.medium).trim(),
        (req.body.description !== undefined ? String(req.body.description) : course.description).trim(),
        req.body.is_featured === "on" ? 1 : 0,
        posterRel,
        cid
      );
      if (oldPosterToRemove) removeMediaFile(oldPosterToRemove);
      logAudit(req, "COURSE_UPDATED", "Course", cid);
      setFlash(req, "success", "Course updated!");
    }
    return res.redirect("/manage/courses/create");
  }

  const title = (req.body.title || "").trim();
  if (title) {
    let posterRel = "";
    if (req.file) {
      const up = await validateAndSaveUpload(req.file, "courses/posters", ALLOWED_IMAGE_EXT, 20);
      if (!up.ok) {
        setFlash(req, "error", up.error);
        return res.redirect("/manage/courses/create");
      }
      posterRel = up.relPath;
    }
    const slug = `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 50)}-${crypto.randomBytes(2).toString("hex")}`;
    const feeParsed = parseCourseFee(req.body.fee);
    if (!feeParsed.ok) {
      if (posterRel) removeMediaFile(posterRel);
      setFlash(req, "error", "Please enter a valid non-negative course fee.");
      return res.redirect("/manage/courses/create");
    }
    const fee = feeParsed.empty ? 15000 : feeParsed.fee;
    const mode = req.body.mode || "Online";
    const nextWeek = istDateString(new Date(Date.now() + 7 * 86400000));
    const createdCourseId = await db.transaction(async () => {
      const cRes = await db.run(
        "INSERT INTO courses (slug, title, stage, mode, medium, duration, fee, description, poster, is_featured) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        slug,
        title,
        req.body.stage || "Foundation",
        mode,
        req.body.medium || "English",
        req.body.duration || "6 Months",
        fee,
        (req.body.description || "Structured UPSC CSE batch.").trim(),
        posterRel,
        req.body.is_featured === "on" ? 1 : 0
      );
      await db.run(
        "INSERT INTO batches (course_id, name, start_date, timing, mode, seats_total, seats_filled) VALUES (?, 'Batch 01', ?, '08:00 AM - 10:30 AM IST', ?, 120, 0)",
        cRes.lastInsertRowid,
        nextWeek,
        mode
      );
      return cRes.lastInsertRowid;
    });
    logAudit(req, "COURSE_CREATED", "Course", createdCourseId);
    setFlash(req, "success", `Course '${title}' created!`);
  }
  return res.redirect("/manage/courses/create");
});

router.get("/batches/create", adminRequired, async (req, res) => {
  const courses = await db.all("SELECT id, title FROM courses ORDER BY id");
  const batches = await db.all("SELECT b.*, c.title AS course_title FROM batches b JOIN courses c ON c.id = b.course_id ORDER BY b.id DESC");
  res.render("manage/batches", { courses, batches });
});

router.post("/batches/create", adminRequired, async (req, res) => {
  const action = (req.body.action || "create_batch").trim();
  if (action === "edit_batch") {
    const bid = Number(req.body.batch_id);
    const batch = await db.get("SELECT * FROM batches WHERE id = ?", bid);
    if (batch) {
      const seats = Math.max(1, Number(batch.seats_filled || 0), Math.min(5000, Number(req.body.seats_total || batch.seats_total) || batch.seats_total));
      await db.run(
        "UPDATE batches SET name = ?, start_date = ?, timing = ?, mode = ?, seats_total = ? WHERE id = ?",
        (req.body.name || batch.name).trim(),
        req.body.start_date || batch.start_date,
        (req.body.timing || batch.timing).trim(),
        req.body.mode || batch.mode,
        seats,
        bid
      );
      logAudit(req, "BATCH_UPDATED", "Batch", bid);
      setFlash(req, "success", "Batch updated!");
    }
    return res.redirect("/manage/batches/create");
  }
  const courseId = Number(req.body?.course_id);
  const name = cleanStr(req.body?.name);
  if (courseId && name) {
    if (!(await db.get("SELECT 1 FROM courses WHERE id = ?", courseId))) {
      setFlash(req, "error", "Selected course does not exist.");
      return res.redirect("/manage/batches/create");
    }
    const seats = Math.max(1, Math.min(5000, Number(req.body.seats_total || 120) || 120));
    const bRes = await db.run(
      "INSERT INTO batches (course_id, name, start_date, timing, mode, seats_total, seats_filled) VALUES (?, ?, ?, ?, ?, ?, 0)",
      courseId,
      name,
      req.body.start_date || istDateString(),
      req.body.timing || "08:00 AM - 10:30 AM IST",
      req.body.mode || "Online",
      seats
    );
    logAudit(req, "BATCH_CREATED", "Batch", bRes.lastInsertRowid);
    setFlash(req, "success", `Batch '${name}' created!`);
  }
  return res.redirect("/manage/batches/create");
});

router.get("/sessions/create", adminRequired, async (req, res) => {
  const batches = await db.all("SELECT b.id, b.name, c.title AS course_title FROM batches b JOIN courses c ON c.id = b.course_id");
  const facultyList = await db.all("SELECT id, name FROM faculty");
  const sessions = await db.all("SELECT s.*, b.name AS batch_name FROM class_sessions s JOIN batches b ON b.id = s.batch_id ORDER BY s.id DESC LIMIT 20");
  res.render("manage/sessions", { batches, facultyList, sessions });
});

router.post("/sessions/create", adminRequired, async (req, res) => {
  const title = cleanStr(req.body?.title);
  const batchId = Number(req.body?.batch_id);
  const rawFacId = cleanStr(req.body?.faculty_id);
  const facultyId = /^\d+$/.test(rawFacId) ? Number(rawFacId) : null;
  if (title && batchId) {
    if (!(await db.get("SELECT 1 FROM batches WHERE id = ?", batchId))) {
      setFlash(req, "error", "Selected batch does not exist.");
      return res.redirect("/manage/sessions/create");
    }
    if (facultyId && !(await db.get("SELECT 1 FROM faculty WHERE id = ?", facultyId))) {
      setFlash(req, "error", "Selected faculty mentor does not exist.");
      return res.redirect("/manage/sessions/create");
    }
    await db.run(
      "INSERT INTO class_sessions (batch_id, faculty_id, title, subject, session_date, start_time, end_time, mode) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      batchId,
      facultyId,
      title,
      req.body.subject || "General Studies",
      req.body.session_date || istDateString(),
      req.body.start_time || "09:00:00",
      req.body.end_time || "11:00:00",
      req.body.mode || "Live"
    );
    setFlash(req, "success", `Session '${title}' scheduled!`);
  }
  return res.redirect("/manage/sessions/create");
});

router.get("/coupons/create", adminRequired, async (req, res) => {
  const coupons = await db.all("SELECT * FROM coupons ORDER BY id DESC");
  res.render("manage/coupons", { coupons });
});

router.post("/coupons/create", adminRequired, async (req, res) => {
  const code = cleanStr(req.body?.code).toUpperCase();
  if (code) {
    const rawPct = cleanStr(req.body?.discount_percent);
    const pctNum = rawPct === "" ? 15 : Number(rawPct);
    const pct = Number.isFinite(pctNum) ? Math.max(1, Math.min(100, pctNum)) : 15;
    const rawMax = cleanStr(req.body?.max_discount);
    const maxNum = rawMax === "" ? 5000 : Number(rawMax);
    const maxD = Number.isFinite(maxNum) ? Math.max(0, maxNum) : 5000;
    await db.run(
      "INSERT INTO coupons (code, discount_percent, max_discount, is_active) VALUES (?, ?, ?, 1) ON CONFLICT(code) DO UPDATE SET discount_percent = excluded.discount_percent, max_discount = excluded.max_discount, is_active = 1, times_used = 0, expires_at = NULL",
      code,
      pct,
      maxD
    );
    cacheDel("active_promo_coupon");
    logAudit(req, "COUPON_SAVED", "Coupon", code);
    setFlash(req, "success", `Coupon '${code}' saved!`);
  }
  return res.redirect("/manage/coupons/create");
});

router.get("/refunds/process", adminRequired, async (req, res) => {
  const recentPayments = await db.all(
    "SELECT p.*, u.username, c.title AS course_title FROM payments p JOIN enrollments e ON e.id = p.enrollment_id JOIN users u ON u.id = e.user_id JOIN courses c ON c.id = e.course_id ORDER BY p.id DESC LIMIT 25"
  );
  res.render("manage/refunds", { recentPayments });
});

router.post("/refunds/process", adminRequired, async (req, res) => {
  const pid = Number(req.body.payment_id);
  const pay = await db.get("SELECT * FROM payments WHERE id = ?", pid);
  if (!pay || pay.status !== "Paid") {
    setFlash(req, "error", "Payment not eligible for refund.");
    return res.redirect("/manage/refunds/process");
  }
  const processed = await db.transaction(async () => {
    const claimed = await db.run("UPDATE payments SET status = 'Refunded' WHERE id = ? AND status = 'Paid'", pay.id);
    if (!claimed.changes) return false;
    const enr = await db.get("SELECT * FROM enrollments WHERE id = ?", pay.enrollment_id);
    await db.run(
      "INSERT INTO refunds (payment_id, reason, amount, status, processed_by) VALUES (?, ?, ?, 'Processed', ?)",
      pay.id,
      (req.body.reason || "Admin approved refund").trim(),
      pay.amount,
      req.user.id
    );
    await db.run("UPDATE enrollments SET status = 'Cancelled' WHERE id = ?", enr.id);
    if (enr.status === "Active") {
      await db.run("UPDATE batches SET seats_filled = MAX(0, seats_filled - 1) WHERE id = ?", enr.batch_id);
    }
    return true;
  });
  if (!processed) {
    setFlash(req, "error", "Payment has already been refunded.");
    return res.redirect("/manage/refunds/process");
  }
  logAudit(req, "REFUND_PROCESSED", "Payment", pay.id, { amount: pay.amount });
  setFlash(req, "success", `Refund processed for ${pay.invoice_number}.`);
  return res.redirect("/manage/refunds/process");
});

router.get("/articles/publish", adminRequired, async (req, res) => {
  const articles = await db.all("SELECT * FROM current_affairs_articles ORDER BY published_date DESC, id DESC LIMIT 20");
  res.render("manage/current_affairs", { articles });
});

router.post("/articles/publish", adminRequired, async (req, res) => {
  if (await publishCurrentAffairsArticle(req.body || {})) {
    setFlash(req, "success", "Article published!");
  }
  return res.redirect("/manage/articles/publish");
});

router.get("/roles/update", adminRequired, async (req, res) => {
  const usersList = await db.all(
    "SELECT id, username, email, role, requested_role, approval_status FROM users ORDER BY CASE WHEN approval_status = 'Pending' THEN 0 ELSE 1 END, id DESC"
  );
  res.render("manage/roles", { usersList });
});

router.post("/roles/update", adminRequired, async (req, res) => {
  const uid = Number(req.body?.user_id);
  const target = await db.get("SELECT id, username, full_name, requested_role, approval_status FROM users WHERE id = ?", uid);
  if (!target) return res.status(404).send("User not found");
  const action = cleanStr(req.body?.action) || "update_role";
  if (action === "revoke_sessions") {
    await revokeAllUserSessions(uid);
    logAudit(req, "USER_SESSIONS_REVOKED", "User", uid);
    setFlash(req, "success", `Revoked all active sessions for ${target.username}.`);
    return res.redirect("/manage/roles/update");
  }
  let newRole = (cleanStr(req.body?.role) || "student").toLowerCase();
  if (action === "approve_request") {
    if (target.approval_status !== "Pending") {
      setFlash(req, "error", "Only pending role requests can be approved.");
      return res.redirect("/manage/roles/update");
    }
    newRole = ["faculty", "admin"].includes(target.requested_role) ? target.requested_role : "faculty";
  }
  if (uid === req.user.id && (action === "reject_request" || newRole !== "admin")) {
    setFlash(req, "error", "You cannot demote your own admin account.");
    return res.redirect("/manage/roles/update");
  }
  if (action === "reject_request") {
    await db.transaction(async () => {
      await db.run("UPDATE users SET approval_status = 'Rejected', role = 'student', is_staff = 0 WHERE id = ?", uid);
      await db.run("UPDATE faculty SET user_id = NULL WHERE user_id = ?", uid);
      await revokeAllUserSessions(uid);
    });
    logAudit(req, "ROLE_REQUEST_REJECTED", "User", uid);
    setFlash(req, "info", "Role request rejected.");
    return res.redirect("/manage/roles/update");
  }
  if (!["student", "faculty", "admin"].includes(newRole)) return res.redirect("/manage/roles/update");
  await db.transaction(async () => {
    await db.run(
      "UPDATE users SET role = ?, is_staff = ?, approval_status = 'Approved' WHERE id = ?",
      newRole,
      newRole === "admin" ? 1 : 0,
      uid
    );
    await revokeAllUserSessions(uid);
    if (newRole === "faculty" && !(await db.get("SELECT 1 FROM faculty WHERE user_id = ?", uid))) {
      await db.run(
        "INSERT INTO faculty (user_id, name, designation, subjects) VALUES (?, ?, 'Faculty Mentor', 'General Studies')",
        uid,
        target.full_name || target.username
      );
    } else {
      await db.run("UPDATE faculty SET user_id = NULL WHERE user_id = ?", uid);
    }
  });
  logAudit(req, "USER_ROLE_UPDATED", "User", uid, { role: newRole });
  setFlash(req, "success", `Updated role for ${target.username} -> ${newRole}.`);
  return res.redirect("/manage/roles/update");
});

router.get("/demo-bookings", adminRequired, async (req, res) => {
  const statusFilter = (req.query.status || "").trim();
  let sql = "SELECT d.*, c.title AS course_title FROM demo_bookings d LEFT JOIN courses c ON c.id = d.course_id";
  const params = [];
  if (["New", "Called", "Enrolled"].includes(statusFilter)) {
    sql += " WHERE d.status = ?";
    params.push(statusFilter);
  }
  sql += " ORDER BY d.id DESC LIMIT 100";
  const bookings = await db.all(sql, ...params);
  for (const b of bookings) {
    const digits = (b.phone || "").replace(/\D/g, "");
    const waPhone = digits.length === 10 ? `91${digits}` : digits;
    if (waPhone.length >= 10) {
      const msg = `Namaste ${b.full_name}, thank you for booking a UPSC CSE ${b.preferred_mode} demo (${b.course_title || "General Counselling"}) with NXT IAS.`;
      b.whatsapp_url = `https://wa.me/${waPhone}?text=${encodeURIComponent(msg)}`;
    } else b.whatsapp_url = "";
  }
  res.render("manage/demo_bookings", { bookings, statusFilter });
});

router.post("/demo-bookings", adminRequired, async (req, res) => {
  const bid = Number(req.body.booking_id);
  const newStatus = (req.body.status || "").trim();
  const booking = await db.get("SELECT * FROM demo_bookings WHERE id = ?", bid);
  if (booking && ["New", "Called", "Enrolled"].includes(newStatus)) {
    const oldStatus = booking.status;
    await db.run("UPDATE demo_bookings SET status = ? WHERE id = ?", newStatus, bid);
    logAudit(req, "DEMO_BOOKING_STATUS_UPDATED", "DemoBooking", bid, { transition: `${oldStatus} -> ${newStatus}` });
    setFlash(req, "success", `Updated ${booking.full_name} to ${newStatus}.`);
  }
  return res.redirect("/manage/demo-bookings");
});

router.get("/testimonials", adminRequired, async (req, res) => {
  const testimonials = await db.all("SELECT * FROM testimonials ORDER BY id DESC");
  res.render("manage/testimonials", { testimonials });
});

router.post("/testimonials", adminRequired, upload.single("photo"), verifyMultipartCsrf, async (req, res) => {
  const action = (req.body.action || "create_testimonial").trim();
  if (action === "toggle_consent") {
    const tid = Number(req.body?.testimonial_id);
    const t = await db.get("SELECT consent_confirmed FROM testimonials WHERE id = ?", tid);
    if (t) {
      await db.run("UPDATE testimonials SET consent_confirmed = ? WHERE id = ?", t.consent_confirmed ? 0 : 1, tid);
      logAudit(req, "TESTIMONIAL_CONSENT_TOGGLED", "Testimonial", tid);
    }
    return res.redirect("/manage/testimonials");
  }
  if (action === "delete_testimonial") {
    const tid = Number(req.body?.testimonial_id);
    if (tid) {
      const existing = await db.get("SELECT photo FROM testimonials WHERE id = ?", tid);
      await db.run("DELETE FROM testimonials WHERE id = ?", tid);
      if (existing?.photo) removeMediaFile(existing.photo);
      logAudit(req, "TESTIMONIAL_DELETED", "Testimonial", tid);
    }
    return res.redirect("/manage/testimonials");
  }
  const name = (req.body.name || "").trim();
  const course = (req.body.course || "").trim();
  const quote = (req.body.quote || "").trim();
  if (name && course && quote) {
    let photoRel = "";
    if (req.file) {
      const up = await validateAndSaveUpload(req.file, "testimonials", ALLOWED_IMAGE_EXT, 20);
      if (!up.ok) {
        setFlash(req, "error", up.error);
        return res.redirect("/manage/testimonials");
      }
      photoRel = up.relPath;
    }
    await db.run(
      "INSERT INTO testimonials (name, course, quote, photo, consent_confirmed) VALUES (?, ?, ?, ?, ?)",
      name.slice(0, 120),
      course.slice(0, 160),
      quote,
      photoRel,
      req.body.consent_confirmed === "on" ? 1 : 0
    );
    setFlash(req, "success", `Testimonial for '${name}' saved!`);
  }
  return res.redirect("/manage/testimonials");
});

router.get("/change-password", adminRequired, (_req, res) => {
  res.render("manage/change_password");
});

router.post("/change-password", adminRequired, async (req, res) => {
  if (isRateLimited(`rl:admin_pw:${req.user.id}`, 5, 60)) {
    setFlash(req, "error", "Too many password change attempts. Please wait a minute.");
    return res.redirect("/manage/change-password");
  }
  const currentPass = typeof req.body.current_password === "string" ? req.body.current_password : "";
  const newPass = typeof req.body.new_password === "string" ? req.body.new_password : "";
  const confirmPass = typeof req.body.confirm_password === "string" ? req.body.confirm_password : "";
  const row = await db.get("SELECT id, username, email, full_name, role, is_staff, password_hash FROM users WHERE id = ?", req.user.id);
  if (!row || !(await verifyPasswordAsync(currentPass, row.password_hash))) {
    setFlash(req, "error", "Current password is incorrect.");
    return res.redirect("/manage/change-password");
  }
  const pwCheck = validatePasswordStrength(newPass, 12);
  if (!pwCheck.ok || newPass !== confirmPass || (await isPasswordCompromised(newPass))) {
    setFlash(req, "error", newPass !== confirmPass ? "New Admin password and confirmation must match." : (pwCheck.error || "This password has appeared in a known data breach."));
    return res.redirect("/manage/change-password");
  }
  const nextHash = await hashPasswordArgon2(newPass);
  await db.transaction(async () => {
    await db.run("UPDATE users SET password_hash = ? WHERE id = ?", nextHash, row.id);
    await revokeAllUserSessions(row.id);
  });
  await issueAuthSession(req, res, row, "password_change");
  logAudit(req, "ADMIN_PASSWORD_CHANGED", "User", row.id);
  setFlash(req, "success", "Admin password updated and all other sessions revoked.");
  return res.redirect("/manage/dashboard");
});

async function buildTwoFactorViewModel(req) {
  const row = await db.get("SELECT id, username, email, totp_secret, totp_enabled FROM users WHERE id = ?", req.user.id);
  let pendingSecret = req.session?.pendingTotpSecret || "";
  if (!row?.totp_enabled && !pendingSecret) {
    pendingSecret = generateTotpSecret();
    if (req.session) req.session.pendingTotpSecret = pendingSecret;
  }
  const otpauthUri = pendingSecret ? generateTotpUri(row?.email || row?.username || "admin", pendingSecret) : "";
  return {
    totpEnabled: Boolean(row?.totp_enabled),
    pendingSecret,
    otpauthUri,
  };
}

router.get("/2fa", adminRequired, async (req, res) => {
  res.render("manage/two_factor", await buildTwoFactorViewModel(req));
});

router.post("/2fa", adminRequired, async (req, res) => {
  if (isRateLimited(`rl:manage_2fa:${req.user.id}`, 5, 60)) {
    res.locals.flashes = [{ type: "error", text: "Too many 2FA attempts. Please wait a minute." }];
    return res.status(429).render("manage/two_factor", await buildTwoFactorViewModel(req));
  }
  const action = String(req.body.action || "").trim();
  const code = String(req.body.totp_code || "").trim();
  const row = await db.get("SELECT id, totp_secret, totp_enabled FROM users WHERE id = ?", req.user.id);
  if (!row) return res.redirect("/manage/dashboard");

  if (action === "enable") {
    const secret = String(req.session?.pendingTotpSecret || "").trim();
    if (!secret || !verifyTotpCode(code, secret)) {
      setFlash(req, "error", "Invalid 6-digit authenticator code.");
      return res.redirect("/manage/2fa");
    }
    await db.run("UPDATE users SET totp_secret = ?, totp_enabled = 1 WHERE id = ?", secret, row.id);
    if (req.session) delete req.session.pendingTotpSecret;
    logAudit(req, "ADMIN_2FA_ENABLED", "User", row.id);
    setFlash(req, "success", "Admin 2FA enabled successfully!");
    return res.redirect("/manage/2fa");
  }

  if (action === "disable") {
    if (!row.totp_enabled || !verifyTotpCode(code, row.totp_secret)) {
      setFlash(req, "error", "Invalid 6-digit authenticator code.");
      return res.redirect("/manage/2fa");
    }
    await db.run("UPDATE users SET totp_secret = '', totp_enabled = 0 WHERE id = ?", row.id);
    logAudit(req, "ADMIN_2FA_DISABLED", "User", row.id);
    setFlash(req, "info", "Admin 2FA disabled.");
    return res.redirect("/manage/2fa");
  }
  return res.redirect("/manage/2fa");
});

router.get("/audit-logs", adminRequired, async (req, res) => {
  const logs = await db.all(
    "SELECT a.*, u.username AS actor_username FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_id ORDER BY a.id DESC LIMIT 100"
  );
  res.render("manage/audit_logs", { logs });
});

router.get("/sentry-test", adminRequired, (_req, _res, next) => {
  next(new Error("NXT IAS Sentry verification test error"));
});

module.exports = router;
