"use strict";

const express = require("express");
const { db } = require("../db");
const {
  canResendEmailOtp,
  clearAuthCookies,
  revokeAllUserSessions,
  studentRequired,
  validateRegistrationEmail,
} = require("../auth");
const {
  cleanStr,
  createDiskUpload,
  isRateLimited,
  logAudit,
  safeJsonParse,
  serveProtectedMedia,
  setFlash,
  verifyMultipartCsrf,
} = require("../security");
const { buildLiveEmbedUrl, generateInvoicePdfBuffer, issueAndSendVerificationOtp, istDateString } = require("../services");
const { handleEssaySubmit } = require("./public");

const router = express.Router();
const upload = createDiskUpload(10);

router.get("/dashboard", studentRequired, async (req, res) => {
  const enrollments = await db.all(
    "SELECT e.*, c.title AS course_title, b.name AS batch_name, b.timing AS batch_timing FROM enrollments e JOIN courses c ON c.id = e.course_id JOIN batches b ON b.id = e.batch_id WHERE e.user_id = ? AND e.status = 'Active'",
    req.user.id
  );
  const batchIds = enrollments.map((e) => e.batch_id);
  const today = istDateString();
  let upcomingSessions = [];
  let recordings = [];
  if (batchIds.length) {
    const ph = batchIds.map(() => "?").join(",");
    upcomingSessions = await db.all(
      `SELECT s.*, b.name AS batch_name, f.name AS faculty_name FROM class_sessions s JOIN batches b ON b.id = s.batch_id LEFT JOIN faculty f ON f.id = s.faculty_id WHERE s.batch_id IN (${ph}) AND s.session_date >= ? ORDER BY s.session_date ASC LIMIT 10`,
      ...batchIds,
      today
    );
    recordings = await db.all(
      `SELECT r.*, s.title AS session_title, s.session_date FROM recordings r JOIN class_sessions s ON s.id = r.session_id WHERE s.batch_id IN (${ph}) ORDER BY r.id DESC LIMIT 10`,
      ...batchIds
    );
  }

  const progMap = new Map();
  for (const rp of await db.all("SELECT * FROM recording_progress WHERE user_id = ?", req.user.id)) {
    progMap.set(rp.recording_id, rp);
  }
  for (const r of recordings) {
    const rp = progMap.get(r.id);
    const maxSecs = Math.max(60, (r.duration_minutes || 60) * 60);
    r.my_progress_percent = rp ? Math.min(100, Math.round((rp.watched_seconds / maxSecs) * 100)) : 0;
    r.my_completed = rp ? Boolean(rp.completed) : false;
  }

  const attStats = await db.get(
    "SELECT COUNT(*) AS total, SUM(CASE WHEN status = 'Present' THEN 1 ELSE 0 END) AS present FROM attendance WHERE user_id = ?",
    req.user.id
  );
  const attendancePct = attStats.total ? Math.round(((attStats.present || 0) / attStats.total) * 100) : 100;
  const recordingsWatchedPct = recordings.length
    ? Math.round(recordings.reduce((s, r) => s + r.my_progress_percent, 0) / recordings.length)
    : 0;

  const testAttempts = await db.all(
    "SELECT a.*, t.title AS test_title FROM test_attempts a JOIN tests t ON t.id = a.test_id WHERE a.user_id = ? ORDER BY a.id DESC LIMIT 6",
    req.user.id
  );

  res.render("student/dashboard", {
    enrollments,
    upcomingSessions,
    recordings,
    attendancePct,
    recordingsWatchedPct,
    testAttempts,
    chartLabelsJson: JSON.stringify([...testAttempts].reverse().map((a) => a.test_title.slice(0, 16))),
    chartValuesJson: JSON.stringify([...testAttempts].reverse().map((a) => Number(a.score))),
  });
});

router.get("/profile", studentRequired, (req, res) => res.render("student/profile"));

router.post("/profile", studentRequired, async (req, res) => {
  const action = cleanStr(req.body?.action);
  if (action === "send_verification") {
    if (!req.user.email) {
      setFlash(req, "error", "Please add a valid email address first.");
      return res.redirect("/student/profile");
    }
    if (req.user.email_verified) {
      setFlash(req, "info", "Your email address is already verified.");
      return res.redirect("/student/profile");
    }
    if (isRateLimited(`rl:stu_verify:${req.user.id}`, 3, 60)) {
      setFlash(req, "error", "Too many verification email requests. Please wait a minute.");
      return res.redirect("/student/profile");
    }
    const cd = await canResendEmailOtp(req.user.email);
    if (!cd.ok) {
      setFlash(req, "error", `Please wait ${cd.waitSeconds}s before requesting a new verification OTP.`);
      return res.redirect("/student/profile");
    }
    const { sent } = await issueAndSendVerificationOtp(req.user, req, res);
    setFlash(
      req,
      sent ? "info" : "warning",
      sent
        ? "Verification OTP & link sent to your email address."
        : "Could not deliver the verification email right now. Please try again later."
    );
    return res.redirect(`/verify-otp?email=${encodeURIComponent(req.user.email)}`);
  }
  if (action === "request_erasure") {
    await db.run("UPDATE users SET erasure_requested_at = ? WHERE id = ?", new Date().toISOString(), req.user.id);
    logAudit(req, "DPDPA_ERASURE_REQUESTED", "User", req.user.id);
    setFlash(req, "success", "DPDPA Section 12 data erasure request logged (72-hour SLA).");
    return res.redirect("/student/profile");
  }
  const emailCheck = validateRegistrationEmail(req.body?.email !== undefined ? cleanStr(req.body.email) : req.user.email || "");
  if (!emailCheck.ok) {
    setFlash(req, "error", emailCheck.error);
    return res.redirect("/student/profile");
  }
  const newEmail = emailCheck.email;
  if (await db.get("SELECT 1 FROM users WHERE lower(email) = lower(?) AND id != ?", newEmail, req.user.id)) {
    setFlash(req, "error", "This email address is already registered to another account.");
    return res.redirect("/student/profile");
  }
  const emailChanged = newEmail !== String(req.user.email || "").trim().toLowerCase();
  const fullName = cleanStr(req.body?.full_name) || req.user.full_name || "";
  const phone = cleanStr(req.body?.phone);
  const medium = cleanStr(req.body?.medium) || "English";
  const targetYear = Number(cleanStr(req.body?.target_year) || 2026) || 2026;
  const opt = req.body?.optional_subject !== undefined ? cleanStr(req.body.optional_subject) : (req.user.optional_subject || "");

  try {
    await db.run(
      "UPDATE users SET full_name = ?, email = ?, phone = ?, medium = ?, target_year = ?, optional_subject = ?, email_verified = ? WHERE id = ?",
      fullName,
      newEmail,
      phone,
      medium,
      targetYear,
      opt,
      emailChanged ? 0 : req.user.email_verified,
      req.user.id
    );
  } catch (_) {
    setFlash(req, "error", "This email address is already registered to another account.");
    return res.redirect("/student/profile");
  }

  if (emailChanged) {
    await revokeAllUserSessions(req.user.id);
    clearAuthCookies(res);
    const updatedUser = await db.get("SELECT id, username, full_name, email FROM users WHERE id = ?", req.user.id);
    await issueAndSendVerificationOtp(updatedUser, req, res);
    logAudit(req, "STUDENT_EMAIL_CHANGED_UNVERIFIED", "User", req.user.id);
    setFlash(req, "info", "Profile updated and active sessions signed out. Please verify your new email with the 6-digit OTP sent to it.");
    return res.redirect(`/verify-otp?email=${encodeURIComponent(newEmail)}`);
  }

  setFlash(req, "success", "Profile updated successfully.");
  return res.redirect("/student/profile");
});

router.get("/doubts", studentRequired, async (req, res) => {
  const courses = await db.all(
    "SELECT DISTINCT c.id, c.title FROM courses c JOIN enrollments e ON e.course_id = c.id WHERE e.user_id = ? AND e.status = 'Active'",
    req.user.id
  );
  const doubts = await db.all(
    "SELECT d.*, c.title AS course_title FROM doubts d JOIN courses c ON c.id = d.course_id WHERE d.user_id = ? ORDER BY d.id DESC",
    req.user.id
  );
  res.render("student/doubts", { courses, doubts });
});

router.post("/doubts", studentRequired, async (req, res) => {
  const courseId = Number(req.body?.course_id);
  const q = cleanStr(req.body?.question_text);
  const enrolled = await db.get("SELECT 1 FROM enrollments WHERE user_id = ? AND course_id = ? AND status = 'Active'", req.user.id, courseId);
  if (!enrolled) return res.status(403).send("Active enrollment required to ask course doubts.");
  if (!q) {
    setFlash(req, "error", "Please enter your doubt question.");
    return res.redirect("/student/doubts");
  }
  await db.run("INSERT INTO doubts (user_id, course_id, question_text, status) VALUES (?, ?, ?, 'Open')", req.user.id, courseId, q);
  setFlash(req, "success", "Doubt submitted to faculty!");
  return res.redirect("/student/doubts");
});

router.get("/mains", studentRequired, async (req, res) => {
  const submissions = await db.all("SELECT * FROM essay_submissions WHERE user_id = ? ORDER BY id DESC LIMIT 10", req.user.id);
  res.render("student/mains", { submissions });
});
router.post("/mains", studentRequired, upload.single("answer_file"), verifyMultipartCsrf, (req, res) =>
  handleEssaySubmit(req, res, "/student/mains")
);

router.get("/mains/:id/checked-pdf", studentRequired, async (req, res) => {
  const sub = await db.get("SELECT * FROM essay_submissions WHERE id = ?", Number(req.params.id));
  if (!sub) return res.status(404).send("Not found");
  if (sub.user_id !== req.user.id) return res.status(403).send("Access denied.");
  return serveProtectedMedia(res, sub.checked_pdf, true);
});

router.get("/mains/:id/answer-file", studentRequired, async (req, res) => {
  const sub = await db.get("SELECT * FROM essay_submissions WHERE id = ?", Number(req.params.id));
  if (!sub) return res.status(404).send("Not found");
  if (sub.user_id !== req.user.id) return res.status(403).send("Access denied.");
  return serveProtectedMedia(res, sub.answer_file, true);
});

async function getStudentTestAccess(userId) {
  const freeRows = await db.all("SELECT id FROM tests WHERE is_published = 1 ORDER BY id DESC LIMIT 2");
  const freeIds = new Set(freeRows.map((r) => Number(r.id)));
  const enrRows = await db.all("SELECT DISTINCT course_id FROM enrollments WHERE user_id = ? AND status = 'Active'", userId);
  const activeCourseIds = new Set(enrRows.map((r) => Number(r.course_id)));
  return {
    hasAnyActiveCourse: activeCourseIds.size > 0,
    canTake(testObj) {
      if (!testObj) return false;
      if (freeIds.has(Number(testObj.id))) return true;
      return testObj.course_id ? activeCourseIds.has(Number(testObj.course_id)) : activeCourseIds.size > 0;
    },
  };
}

router.get("/tests", studentRequired, async (req, res) => {
  const access = await getStudentTestAccess(req.user.id);
  const tests = (
    await db.all("SELECT t.*, c.title AS course_title FROM tests t LEFT JOIN courses c ON c.id = t.course_id WHERE t.is_published = 1 ORDER BY t.id DESC")
  ).map((t) => ({ ...t, isLocked: !access.canTake(t) }));
  const attempts = await db.all(
    "SELECT a.*, t.title AS test_title FROM test_attempts a JOIN tests t ON t.id = a.test_id WHERE a.user_id = ? ORDER BY a.id DESC LIMIT 10",
    req.user.id
  );
  res.render("student/tests_list", { tests, attempts, hasAccess: access.hasAnyActiveCourse });
});

router.get("/tests/:id/take", studentRequired, async (req, res) => {
  const testObj = await db.get("SELECT * FROM tests WHERE id = ? AND is_published = 1", Number(req.params.id));
  if (!testObj) return res.status(404).render("errors/404");
  const access = await getStudentTestAccess(req.user.id);
  if (!access.canTake(testObj)) {
    return res.status(403).send("Active course enrollment is required to take this CBT test.");
  }
  const questions = (
    await db.all(
      "SELECT q.* FROM test_questions tq JOIN prelims_questions q ON q.id = tq.question_id WHERE tq.test_id = ? ORDER BY tq.q_order",
      testObj.id
    )
  ).map((q) => ({ ...q, options: safeJsonParse(q.options_json, []) }));
  res.render("student/take_test", { testObj, questions });
});

router.post("/tests/:id/take", studentRequired, async (req, res) => {
  const testObj = await db.get("SELECT * FROM tests WHERE id = ? AND is_published = 1", Number(req.params.id));
  if (!testObj) return res.status(404).render("errors/404");
  const access = await getStudentTestAccess(req.user.id);
  if (!access.canTake(testObj)) {
    return res.status(403).send("Active course enrollment is required.");
  }

  const questions = await db.all(
    "SELECT q.* FROM test_questions tq JOIN prelims_questions q ON q.id = tq.question_id WHERE tq.test_id = ? ORDER BY tq.q_order",
    testObj.id
  );
  let correct = 0;
  let wrong = 0;
  let unattempted = 0;
  const rows = [];
  const seenQ = new Set();
  for (const q of questions) {
    if (seenQ.has(q.id)) continue;
    seenQ.add(q.id);
    const sel = String(req.body[`q_${q.id}`] || "").trim().toUpperCase();
    if (!sel) {
      unattempted++;
      rows.push([q.id, "", 0]);
    } else if (sel === String(q.correct_answer).toUpperCase()) {
      correct++;
      rows.push([q.id, sel, 1]);
    } else {
      wrong++;
      rows.push([q.id, sel, 0]);
    }
  }
  const score = Number((correct * testObj.positive_marks - wrong * testObj.negative_marks).toFixed(2));
  const submittedIso = new Date().toISOString();
  const attemptId = await db.transaction(async () => {
    const attRes = await db.run(
      "INSERT INTO test_attempts (user_id, test_id, score, correct_count, wrong_count, unattempted_count, submitted_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      req.user.id,
      testObj.id,
      score,
      correct,
      wrong,
      unattempted,
      submittedIso
    );
    const aid = attRes.lastInsertRowid;
    if (rows.length > 0) {
      const placeholders = rows.map(() => "(?, ?, ?, ?)").join(", ");
      const flatParams = [];
      for (const [qid, sel, isCorr] of rows) {
        flatParams.push(aid, qid, sel, isCorr);
      }
      await db.run(
        `INSERT INTO test_answers (attempt_id, question_id, selected_option, is_correct) VALUES ${placeholders}`,
        ...flatParams
      );
    }
    return aid;
  });
  logAudit(req, "CBT_TEST_SUBMITTED", "TestAttempt", attemptId, { score });
  return res.redirect(`/student/tests/attempt/${attemptId}`);
});

router.get("/tests/attempt/:id", studentRequired, async (req, res) => {
  const attempt = await db.get(
    "SELECT a.*, t.title AS test_title FROM test_attempts a JOIN tests t ON t.id = a.test_id WHERE a.id = ? AND a.user_id = ?",
    Number(req.params.id),
    req.user.id
  );
  if (!attempt) return res.status(404).render("errors/404");
  const answers = (
    await db.all(
      "SELECT ta.*, q.subject, q.question, q.correct_answer, q.ai_analysis_json FROM test_answers ta JOIN prelims_questions q ON q.id = ta.question_id WHERE ta.attempt_id = ?",
      attempt.id
    )
  ).map((a) => ({ ...a, ai: safeJsonParse(a.ai_analysis_json, {}) }));
  const stats = await db.get(
    "SELECT COUNT(*) AS total, MAX(best_score) AS topper, AVG(best_score) AS avg, SUM(CASE WHEN user_id <> ? AND best_score > ? THEN 1 ELSE 0 END) AS higher FROM (SELECT user_id, MAX(score) AS best_score FROM test_attempts WHERE test_id = ? GROUP BY user_id) u_scores",
    attempt.user_id,
    attempt.score,
    attempt.test_id
  );
  const rankDisplay = `${(stats.higher || 0) + 1} / ${stats.total || 1}`;
  res.render("student/test_result", {
    attempt,
    answers,
    rankDisplay,
    topperScore: stats.topper ?? attempt.score,
    avgScore: Number((stats.avg || 0).toFixed(2)),
  });
});

router.get("/mistakes", studentRequired, async (req, res) => {
  const statusFilter = cleanStr(req.query.status) || "all";
  let extra = "";
  if (statusFilter === "pending") extra = " AND ta.revised = 0";
  else if (statusFilter === "revised") extra = " AND ta.revised = 1";
  const rows = await db.all(
    `SELECT ta.*, q.subject, q.question, q.correct_answer, q.ai_analysis_json, t.title AS test_title FROM test_answers ta JOIN test_attempts a ON a.id = ta.attempt_id JOIN tests t ON t.id = a.test_id JOIN prelims_questions q ON q.id = ta.question_id WHERE a.user_id = ? AND ta.is_correct = 0 AND ta.selected_option != ''${extra} ORDER BY ta.id DESC LIMIT 250`,
    req.user.id
  );
  const seen = new Set();
  const mistakes = [];
  for (const r of rows) {
    if (!seen.has(r.question_id)) {
      seen.add(r.question_id);
      mistakes.push({ ...r, ai: safeJsonParse(r.ai_analysis_json, {}) });
    }
    if (mistakes.length >= 50) break;
  }
  res.render("student/mistakes", { mistakes, statusFilter });
});

router.post("/mistakes", studentRequired, async (req, res) => {
  const qid = Number(req.body?.question_id);
  const statusParam = cleanStr(req.body?.status_filter) || "all";
  if (qid) {
    const latest = await db.get(
      "SELECT ta.revised FROM test_answers ta JOIN test_attempts a ON a.id = ta.attempt_id WHERE a.user_id = ? AND ta.question_id = ? AND ta.is_correct = 0 AND ta.selected_option != '' ORDER BY ta.id DESC LIMIT 1",
      req.user.id,
      qid
    );
    const nextRevised = latest && latest.revised ? 0 : 1;
    await db.run(
      "UPDATE test_answers SET revised = ? WHERE question_id = ? AND is_correct = 0 AND attempt_id IN (SELECT id FROM test_attempts WHERE user_id = ?)",
      nextRevised,
      qid,
      req.user.id
    );
  }
  return res.redirect(`/student/mistakes?status=${encodeURIComponent(statusParam)}`);
});

router.get("/invoices", studentRequired, async (req, res) => {
  const payments = await db.all(
    "SELECT p.*, c.title AS course_title, b.name AS batch_name FROM payments p JOIN enrollments e ON e.id = p.enrollment_id JOIN courses c ON c.id = e.course_id JOIN batches b ON b.id = e.batch_id WHERE e.user_id = ? ORDER BY p.id DESC",
    req.user.id
  );
  res.render("student/invoices", { payments });
});

router.get("/payments/:id/invoice", studentRequired, async (req, res) => {
  const row = await db.get(
    "SELECT p.*, e.user_id, u.username, u.full_name AS student_name, u.email, c.title AS course_title, c.fee AS course_fee, b.name AS batch_name, b.mode AS batch_mode FROM payments p JOIN enrollments e ON e.id = p.enrollment_id JOIN users u ON u.id = e.user_id JOIN courses c ON c.id = e.course_id JOIN batches b ON b.id = e.batch_id WHERE p.id = ?",
    Number(req.params.id)
  );
  if (!row) return res.status(404).send("Not found");
  if (row.user_id !== req.user.id) return res.status(403).send("Permission denied.");
  if (row.status !== "Paid") return res.status(400).send("GST tax invoice is only available for Paid orders.");
  const pdf = await generateInvoicePdfBuffer(row);
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="${row.invoice_number}.pdf"`);
  return res.send(pdf);
});

router.get("/classes/:id/join", studentRequired, async (req, res) => {
  const session = await db.get(
    "SELECT s.*, b.name AS batch_name, c.title AS course_title FROM class_sessions s JOIN batches b ON b.id = s.batch_id JOIN courses c ON c.id = b.course_id WHERE s.id = ?",
    Number(req.params.id)
  );
  if (!session) return res.status(404).send("Session not found");
  if (!(await db.get("SELECT 1 FROM enrollments WHERE user_id = ? AND batch_id = ? AND status = 'Active'", req.user.id, session.batch_id))) {
    return res.status(403).send("Active batch enrollment required.");
  }
  if (!session.is_live_now) {
    setFlash(req, "info", "This class is not live right now.");
    return res.redirect("/student/dashboard");
  }
  await db.run(
    "INSERT OR IGNORE INTO attendance (user_id, session_id, status) VALUES (?, ?, 'Present')",
    req.user.id,
    session.id
  );
  const { embedUrl, provider } = buildLiveEmbedUrl(session.live_url);
  if (embedUrl) return res.render("student/live_class", { session, embedUrl, provider });
  return res.redirect(session.live_url && /^https?:\/\/.+/i.test(session.live_url) ? session.live_url : "/student/dashboard");
});

router.get("/classes/:id/notes", studentRequired, async (req, res) => {
  const session = await db.get("SELECT * FROM class_sessions WHERE id = ?", Number(req.params.id));
  if (!session) return res.status(404).send("Not found");
  if (!(await db.get("SELECT 1 FROM enrollments WHERE user_id = ? AND batch_id = ? AND status = 'Active'", req.user.id, session.batch_id))) {
    return res.status(403).send("Active batch enrollment required.");
  }
  if (session.notes_file) return serveProtectedMedia(res, session.notes_file, true);
  if (session.notes_url && /^https?:\/\/.+/i.test(session.notes_url)) return res.redirect(session.notes_url);
  return res.redirect("/classes");
});

router.get("/recordings/:id/watch", studentRequired, async (req, res) => {
  const rec = await db.get(
    "SELECT r.*, s.title AS session_title, s.batch_id, c.title AS course_title, f.name AS faculty_name FROM recordings r JOIN class_sessions s ON s.id = r.session_id JOIN batches b ON b.id = s.batch_id JOIN courses c ON c.id = b.course_id LEFT JOIN faculty f ON f.id = s.faculty_id WHERE r.id = ?",
    Number(req.params.id)
  );
  if (!rec) return res.status(404).send("Not found");
  if (!(await db.get("SELECT 1 FROM enrollments WHERE user_id = ? AND batch_id = ? AND status = 'Active'", req.user.id, rec.batch_id))) {
    return res.status(403).send("Active batch enrollment required.");
  }
  const rp = await db.get("SELECT * FROM recording_progress WHERE user_id = ? AND recording_id = ?", req.user.id, rec.id);
  const maxSecs = Math.max(60, (rec.duration_minutes || 60) * 60);
  const watchedSeconds = rp ? rp.watched_seconds : 0;
  const progressPercent = Math.min(100, Math.round((watchedSeconds / maxSecs) * 100));
  const { embedUrl, provider } = rec.video_file ? { embedUrl: null, provider: "Local" } : buildLiveEmbedUrl(rec.video_url);
  res.render("student/watch_recording", { rec, watchedSeconds, progressPercent, embedUrl, provider });
});

router.get("/recordings/:id/stream", studentRequired, async (req, res) => {
  const rec = await db.get("SELECT r.*, s.batch_id FROM recordings r JOIN class_sessions s ON s.id = r.session_id WHERE r.id = ?", Number(req.params.id));
  if (!rec) return res.status(404).send("Not found");
  if (!(await db.get("SELECT 1 FROM enrollments WHERE user_id = ? AND batch_id = ? AND status = 'Active'", req.user.id, rec.batch_id))) {
    return res.status(403).send("Active batch enrollment required.");
  }
  if (rec.video_file) return serveProtectedMedia(res, rec.video_file, false);
  if (rec.video_url && /^https?:\/\/.+/i.test(rec.video_url)) return res.redirect(rec.video_url);
  return res.status(404).send("Media not found");
});

router.post("/recordings/:id/progress", studentRequired, async (req, res) => {
  const rec = await db.get("SELECT r.*, s.batch_id FROM recordings r JOIN class_sessions s ON s.id = r.session_id WHERE r.id = ?", Number(req.params.id));
  if (!rec) return res.status(404).send("Not found");
  if (!(await db.get("SELECT 1 FROM enrollments WHERE user_id = ? AND batch_id = ? AND status = 'Active'", req.user.id, rec.batch_id))) {
    return res.status(403).send("Active batch enrollment required.");
  }
  const maxSecs = Math.max(60, (rec.duration_minutes || 60) * 60);
  const cur = await db.get("SELECT * FROM recording_progress WHERE user_id = ? AND recording_id = ?", req.user.id, rec.id);
  let watched = cur ? cur.watched_seconds : 0;
  if (req.body.watched_seconds !== undefined) {
    const rawWs = req.body.watched_seconds;
    if ((typeof rawWs !== "number" && typeof rawWs !== "string") || String(rawWs).trim() === "") {
      return res.status(400).send("Invalid watched_seconds");
    }
    const parsed = Number(rawWs);
    if (!Number.isFinite(parsed) || parsed < 0) return res.status(400).send("Invalid watched_seconds");
    watched = Math.max(watched, Math.min(maxSecs, Math.floor(parsed)));
  } else {
    const mins = Math.max(1, Math.min(60, Number(req.body.minutes || 15) || 15));
    watched = Math.min(maxSecs, watched + mins * 60);
  }
  const pct = Math.min(100, Math.round((watched / maxSecs) * 100));
  const completed = pct >= 90 ? 1 : 0;
  await db.run(
    "INSERT INTO recording_progress (user_id, recording_id, watched_seconds, completed, updated_at) VALUES (?, ?, ?, ?, datetime('now')) ON CONFLICT(user_id, recording_id) DO UPDATE SET watched_seconds = MAX(recording_progress.watched_seconds, excluded.watched_seconds), completed = MAX(recording_progress.completed, excluded.completed), updated_at = datetime('now')",
    req.user.id,
    rec.id,
    watched,
    completed
  );
  return res.json({ success: true, progress: pct, progress_percent: pct, completed: Boolean(completed) });
});

module.exports = router;
