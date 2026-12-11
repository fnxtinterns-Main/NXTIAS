"use strict";

const express = require("express");
const multer = require("multer");
const { db } = require("../db");
const { createEmailVerifyToken, studentRequired } = require("../auth");
const { logAudit, serveProtectedMedia, verifyMultipartCsrf } = require("../security");
const { buildLiveEmbedUrl, generateInvoicePdfBuffer, hasPaidBatchAccess, istDateString, sendMailSafe } = require("../services");
const { handleEssaySubmit } = require("./public");

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

function setFlash(req, type, text) {
  req.session.flashes = req.session.flashes || [];
  req.session.flashes.push({ type, text });
}

router.get("/dashboard", studentRequired, (req, res) => {
  const enrollments = db
    .prepare(
      "SELECT e.*, c.title AS course_title, b.name AS batch_name, b.timing AS batch_timing FROM enrollments e JOIN courses c ON c.id = e.course_id JOIN batches b ON b.id = e.batch_id WHERE e.user_id = ? AND e.status = 'Active'"
    )
    .all(req.user.id);
  const batchIds = enrollments.map((e) => e.batch_id);
  const today = istDateString();
  let upcomingSessions = [];
  let recordings = [];
  if (batchIds.length) {
    const ph = batchIds.map(() => "?").join(",");
    upcomingSessions = db
      .prepare(
        `SELECT s.*, b.name AS batch_name, f.name AS faculty_name FROM class_sessions s JOIN batches b ON b.id = s.batch_id LEFT JOIN faculty f ON f.id = s.faculty_id WHERE s.batch_id IN (${ph}) AND s.session_date >= ? ORDER BY s.session_date ASC LIMIT 10`
      )
      .all(...batchIds, today);
    recordings = db
      .prepare(
        `SELECT r.*, s.title AS session_title, s.session_date FROM recordings r JOIN class_sessions s ON s.id = r.session_id WHERE s.batch_id IN (${ph}) ORDER BY r.id DESC LIMIT 10`
      )
      .all(...batchIds);
  }

  const progMap = new Map();
  for (const rp of db.prepare("SELECT * FROM recording_progress WHERE user_id = ?").all(req.user.id)) {
    progMap.set(rp.recording_id, rp);
  }
  for (const r of recordings) {
    const rp = progMap.get(r.id);
    const maxSecs = Math.max(60, (r.duration_minutes || 60) * 60);
    r.my_progress_percent = rp ? Math.min(100, Math.round((rp.watched_seconds / maxSecs) * 100)) : 0;
    r.my_completed = rp ? Boolean(rp.completed) : false;
  }

  const attStats = db
    .prepare("SELECT COUNT(*) AS total, SUM(CASE WHEN status = 'Present' THEN 1 ELSE 0 END) AS present FROM attendance WHERE user_id = ?")
    .get(req.user.id);
  const attendancePct = attStats.total ? Math.round(((attStats.present || 0) / attStats.total) * 100) : 100;
  const recordingsWatchedPct = recordings.length
    ? Math.round(recordings.reduce((s, r) => s + r.my_progress_percent, 0) / recordings.length)
    : 0;

  const payments = db
    .prepare(
      "SELECT p.*, c.title AS course_title FROM payments p JOIN enrollments e ON e.id = p.enrollment_id JOIN courses c ON c.id = e.course_id WHERE e.user_id = ? ORDER BY p.id DESC LIMIT 6"
    )
    .all(req.user.id);
  const testAttempts = db
    .prepare(
      "SELECT a.*, t.title AS test_title FROM test_attempts a JOIN tests t ON t.id = a.test_id WHERE a.user_id = ? ORDER BY a.id DESC LIMIT 6"
    )
    .all(req.user.id);
  const notifications = db.prepare("SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 5").all(req.user.id);
  const doubts = db
    .prepare(
      "SELECT d.*, c.title AS course_title FROM doubts d JOIN courses c ON c.id = d.course_id WHERE d.user_id = ? ORDER BY d.id DESC LIMIT 5"
    )
    .all(req.user.id);

  res.render("student/dashboard", {
    enrollments,
    upcomingSessions,
    recordings,
    attendancePct,
    recordingsWatchedPct,
    payments,
    testAttempts,
    chartLabelsJson: JSON.stringify([...testAttempts].reverse().map((a) => a.test_title.slice(0, 16))),
    chartValuesJson: JSON.stringify([...testAttempts].reverse().map((a) => Number(a.score))),
    notifications,
    doubts,
  });
});

router.get("/profile", studentRequired, (req, res) => res.render("student/profile"));

router.post("/profile", studentRequired, (req, res) => {
  if (req.body.action === "send_verification") {
    if ((process.env.SMTP_HOST || "").trim() && req.user.email) {
      const verifyUrl = `${req.protocol}://${req.get("host")}/verify-email?token=${encodeURIComponent(createEmailVerifyToken(req.user))}`;
      sendMailSafe({
        to: req.user.email,
        subject: "Verify your NXT IAS account email",
        text: `Dear ${req.user.full_name || req.user.username},\n\nVerify your email address by opening:\n${verifyUrl}\n`,
      });
      setFlash(req, "info", "Verification link sent to your email address.");
    } else {
      db.prepare("UPDATE users SET email_verified = 1 WHERE id = ?").run(req.user.id);
      setFlash(req, "success", "Email address verified!");
    }
    return res.redirect("/student/profile");
  }
  if (req.body.action === "request_erasure") {
    db.prepare("UPDATE users SET erasure_requested_at = datetime('now') WHERE id = ?").run(req.user.id);
    logAudit(req, "DPDPA_ERASURE_REQUESTED", "User", req.user.id);
    setFlash(req, "success", "DPDPA Section 12 data erasure request logged (72-hour SLA).");
    return res.redirect("/student/profile");
  }
  const newEmail = (req.body.email || req.user.email || "").trim();
  if (newEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) {
    setFlash(req, "error", "Please enter a valid email address.");
    return res.redirect("/student/profile");
  }
  if (newEmail && db.prepare("SELECT 1 FROM users WHERE lower(email) = lower(?) AND id != ?").get(newEmail, req.user.id)) {
    setFlash(req, "error", "This email address is already registered to another account.");
    return res.redirect("/student/profile");
  }
  const emailChanged = Boolean(newEmail) && newEmail.toLowerCase() !== (req.user.email || "").toLowerCase();
  const fullName = (req.body.full_name || req.user.full_name || "").trim();
  const phone = (req.body.phone || "").trim();
  const medium = (req.body.medium || "English").trim();
  const targetYear = Number(req.body.target_year || 2026) || 2026;
  const opt = (req.body.optional_subject || "").trim();

  const smtpConfigured = Boolean((process.env.SMTP_HOST || "").trim());
  db.prepare(
    "UPDATE users SET full_name = ?, email = ?, phone = ?, medium = ?, target_year = ?, optional_subject = ?, email_verified = ? WHERE id = ?"
  ).run(fullName, newEmail, phone, medium, targetYear, opt, emailChanged ? (smtpConfigured ? 0 : 1) : req.user.email_verified, req.user.id);

  if (emailChanged && smtpConfigured) {
    const updatedUser = db.prepare("SELECT id, email FROM users WHERE id = ?").get(req.user.id);
    const verifyUrl = `${req.protocol}://${req.get("host")}/verify-email?token=${encodeURIComponent(createEmailVerifyToken(updatedUser))}`;
    sendMailSafe({
      to: newEmail,
      subject: "Verify your updated NXT IAS email",
      text: `Verify your updated email address by opening:\n${verifyUrl}\n`,
    });
  }

  setFlash(req, emailChanged && smtpConfigured ? "info" : "success", emailChanged && smtpConfigured ? "Profile updated. Please verify your new email." : "Profile updated successfully.");
  return res.redirect("/student/profile");
});

router.get("/doubts", studentRequired, (req, res) => {
  const courses = db
    .prepare("SELECT DISTINCT c.id, c.title FROM courses c JOIN enrollments e ON e.course_id = c.id WHERE e.user_id = ? AND e.status = 'Active'")
    .all(req.user.id);
  const doubts = db
    .prepare("SELECT d.*, c.title AS course_title FROM doubts d JOIN courses c ON c.id = d.course_id WHERE d.user_id = ? ORDER BY d.id DESC")
    .all(req.user.id);
  res.render("student/doubts", { courses, doubts });
});

router.post("/doubts", studentRequired, (req, res) => {
  const courseId = Number(req.body.course_id);
  const q = (req.body.question_text || "").trim();
  const enrolled = db.prepare("SELECT 1 FROM enrollments WHERE user_id = ? AND course_id = ? AND status = 'Active'").get(req.user.id, courseId);
  if (!enrolled) return res.status(403).send("Active enrollment required to ask course doubts.");
  if (q) db.prepare("INSERT INTO doubts (user_id, course_id, question_text, status) VALUES (?, ?, ?, 'Open')").run(req.user.id, courseId, q);
  setFlash(req, "success", "Doubt submitted to faculty!");
  return res.redirect("/student/doubts");
});

router.get("/mains", studentRequired, (req, res) => {
  const submissions = db.prepare("SELECT * FROM essay_submissions WHERE user_id = ? ORDER BY id DESC LIMIT 10").all(req.user.id);
  res.render("student/mains", { submissions });
});
router.post("/mains", studentRequired, upload.single("answer_file"), verifyMultipartCsrf, (req, res) =>
  handleEssaySubmit(req, res, "/student/mains")
);

router.get("/mains/:id/checked-pdf", studentRequired, (req, res) => {
  const sub = db.prepare("SELECT * FROM essay_submissions WHERE id = ?").get(Number(req.params.id));
  if (!sub) return res.status(404).send("Not found");
  if (sub.user_id !== req.user.id) return res.status(403).send("Access denied.");
  return serveProtectedMedia(res, sub.checked_pdf, true);
});

router.get("/mains/:id/answer-file", studentRequired, (req, res) => {
  const sub = db.prepare("SELECT * FROM essay_submissions WHERE id = ?").get(Number(req.params.id));
  if (!sub) return res.status(404).send("Not found");
  if (sub.user_id !== req.user.id) return res.status(403).send("Access denied.");
  return serveProtectedMedia(res, sub.answer_file, true);
});

function isFreePreviewTest(testId) {
  const topIds = db.prepare("SELECT id FROM tests WHERE is_published = 1 ORDER BY id DESC LIMIT 2").all().map((r) => r.id);
  return topIds.includes(Number(testId));
}

router.get("/tests", studentRequired, (req, res) => {
  const hasAccess = hasPaidBatchAccess(req.user);
  const tests = db
    .prepare("SELECT t.*, c.title AS course_title FROM tests t LEFT JOIN courses c ON c.id = t.course_id WHERE t.is_published = 1 ORDER BY t.id DESC")
    .all()
    .map((t, idx) => ({ ...t, isLocked: !hasAccess && idx >= 2 }));
  const attempts = db
    .prepare("SELECT a.*, t.title AS test_title FROM test_attempts a JOIN tests t ON t.id = a.test_id WHERE a.user_id = ? ORDER BY a.id DESC LIMIT 10")
    .all(req.user.id);
  res.render("student/tests_list", { tests, attempts, hasAccess });
});

router.get("/tests/:id/take", studentRequired, (req, res) => {
  const testObj = db.prepare("SELECT * FROM tests WHERE id = ? AND is_published = 1").get(Number(req.params.id));
  if (!testObj) return res.status(404).render("errors/404");
  const enrolled = testObj.course_id
    ? db.prepare("SELECT 1 FROM enrollments WHERE user_id = ? AND course_id = ? AND status = 'Active'").get(req.user.id, testObj.course_id)
    : db.prepare("SELECT 1 FROM enrollments WHERE user_id = ? AND status = 'Active'").get(req.user.id);
  if (!enrolled && !isFreePreviewTest(testObj.id)) {
    return res.status(403).send("Active course enrollment is required to take this CBT test.");
  }
  const questions = db
    .prepare("SELECT q.* FROM test_questions tq JOIN prelims_questions q ON q.id = tq.question_id WHERE tq.test_id = ? ORDER BY tq.q_order")
    .all(testObj.id)
    .map((q) => ({ ...q, options: JSON.parse(q.options_json || "[]") }));
  res.render("student/take_test", { testObj, questions });
});

router.post("/tests/:id/take", studentRequired, (req, res) => {
  const testObj = db.prepare("SELECT * FROM tests WHERE id = ? AND is_published = 1").get(Number(req.params.id));
  if (!testObj) return res.status(404).render("errors/404");
  const enrolled = testObj.course_id
    ? db.prepare("SELECT 1 FROM enrollments WHERE user_id = ? AND course_id = ? AND status = 'Active'").get(req.user.id, testObj.course_id)
    : db.prepare("SELECT 1 FROM enrollments WHERE user_id = ? AND status = 'Active'").get(req.user.id);
  if (!enrolled && !isFreePreviewTest(testObj.id)) {
    return res.status(403).send("Active course enrollment is required.");
  }

  const questions = db
    .prepare("SELECT q.* FROM test_questions tq JOIN prelims_questions q ON q.id = tq.question_id WHERE tq.test_id = ? ORDER BY tq.q_order")
    .all(testObj.id);
  let correct = 0;
  let wrong = 0;
  let unattempted = 0;
  const rows = [];
  for (const q of questions) {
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
  let attemptId;
  db.exec("BEGIN IMMEDIATE");
  try {
    const attRes = db
      .prepare(
        "INSERT INTO test_attempts (user_id, test_id, score, correct_count, wrong_count, unattempted_count, submitted_at) VALUES (?, ?, ?, ?, ?, ?, datetime('now'))"
      )
      .run(req.user.id, testObj.id, score, correct, wrong, unattempted);
    attemptId = attRes.lastInsertRowid;
    const ins = db.prepare("INSERT INTO test_answers (attempt_id, question_id, selected_option, is_correct) VALUES (?, ?, ?, ?)");
    for (const [qid, sel, isCorr] of rows) ins.run(attemptId, qid, sel, isCorr);
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
  logAudit(req, "CBT_TEST_SUBMITTED", "TestAttempt", attemptId, { score });
  return res.redirect(`/student/tests/attempt/${attemptId}`);
});

router.get("/tests/attempt/:id", studentRequired, (req, res) => {
  const attempt = db
    .prepare("SELECT a.*, t.title AS test_title FROM test_attempts a JOIN tests t ON t.id = a.test_id WHERE a.id = ? AND a.user_id = ?")
    .get(Number(req.params.id), req.user.id);
  if (!attempt) return res.status(404).render("errors/404");
  const answers = db
    .prepare("SELECT ta.*, q.subject, q.question, q.correct_answer, q.ai_analysis_json FROM test_answers ta JOIN prelims_questions q ON q.id = ta.question_id WHERE ta.attempt_id = ?")
    .all(attempt.id)
    .map((a) => ({ ...a, ai: JSON.parse(a.ai_analysis_json || "{}") }));
  const stats = db
    .prepare(
      "SELECT COUNT(*) AS total, MAX(score) AS topper, AVG(score) AS avg, SUM(CASE WHEN score > ? THEN 1 ELSE 0 END) AS higher FROM test_attempts WHERE test_id = ?"
    )
    .get(attempt.score, attempt.test_id);
  const rankDisplay = `${(stats.higher || 0) + 1} / ${stats.total || 1}`;
  res.render("student/test_result", {
    attempt,
    answers,
    rankDisplay,
    topperScore: stats.topper ?? attempt.score,
    avgScore: Number((stats.avg || 0).toFixed(2)),
  });
});

router.get("/mistakes", studentRequired, (req, res) => {
  const statusFilter = (req.query.status || "all").trim();
  let extra = "";
  if (statusFilter === "pending") extra = " AND ta.revised = 0";
  else if (statusFilter === "revised") extra = " AND ta.revised = 1";
  const rows = db
    .prepare(
      `SELECT ta.*, q.subject, q.question, q.correct_answer, q.ai_analysis_json, t.title AS test_title FROM test_answers ta JOIN test_attempts a ON a.id = ta.attempt_id JOIN tests t ON t.id = a.test_id JOIN prelims_questions q ON q.id = ta.question_id WHERE a.user_id = ? AND ta.is_correct = 0 AND ta.selected_option != ''${extra} ORDER BY ta.id DESC`
    )
    .all(req.user.id);
  const seen = new Set();
  const mistakes = [];
  for (const r of rows) {
    if (!seen.has(r.question_id)) {
      seen.add(r.question_id);
      mistakes.push({ ...r, ai: JSON.parse(r.ai_analysis_json || "{}") });
    }
    if (mistakes.length >= 50) break;
  }
  res.render("student/mistakes", { mistakes, statusFilter });
});

router.post("/mistakes", studentRequired, (req, res) => {
  const qid = Number(req.body.question_id);
  const statusParam = (req.body.status_filter || "all").trim();
  if (qid) {
    const cur = db
      .prepare("SELECT 1 FROM test_answers ta JOIN test_attempts a ON a.id = ta.attempt_id WHERE a.user_id = ? AND ta.question_id = ? AND ta.is_correct = 0 AND ta.revised = 1 LIMIT 1")
      .get(req.user.id, qid);
    db.prepare(
      "UPDATE test_answers SET revised = ? WHERE question_id = ? AND is_correct = 0 AND attempt_id IN (SELECT id FROM test_attempts WHERE user_id = ?)"
    ).run(cur ? 0 : 1, qid, req.user.id);
  }
  return res.redirect(`/student/mistakes?status=${encodeURIComponent(statusParam)}`);
});

router.get("/invoices", studentRequired, (req, res) => {
  const payments = db
    .prepare(
      "SELECT p.*, c.title AS course_title, b.name AS batch_name FROM payments p JOIN enrollments e ON e.id = p.enrollment_id JOIN courses c ON c.id = e.course_id JOIN batches b ON b.id = e.batch_id WHERE e.user_id = ? ORDER BY p.id DESC"
    )
    .all(req.user.id);
  res.render("student/invoices", { payments });
});

router.get("/payments/:id/invoice", studentRequired, async (req, res) => {
  const row = db
    .prepare(
      "SELECT p.*, e.user_id, u.username, u.full_name AS student_name, u.email, c.title AS course_title, c.fee AS course_fee, b.name AS batch_name, b.mode AS batch_mode FROM payments p JOIN enrollments e ON e.id = p.enrollment_id JOIN users u ON u.id = e.user_id JOIN courses c ON c.id = e.course_id JOIN batches b ON b.id = e.batch_id WHERE p.id = ?"
    )
    .get(Number(req.params.id));
  if (!row) return res.status(404).send("Not found");
  if (row.user_id !== req.user.id) return res.status(403).send("Permission denied.");
  if (row.status !== "Paid") return res.status(400).send("GST tax invoice is only available for Paid orders.");
  const pdf = await generateInvoicePdfBuffer(row);
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="${row.invoice_number}.pdf"`);
  return res.send(pdf);
});

router.get("/classes/:id/join", studentRequired, (req, res) => {
  const session = db
    .prepare("SELECT s.*, b.name AS batch_name, c.title AS course_title FROM class_sessions s JOIN batches b ON b.id = s.batch_id JOIN courses c ON c.id = b.course_id WHERE s.id = ?")
    .get(Number(req.params.id));
  if (!session) return res.status(404).send("Session not found");
  if (!db.prepare("SELECT 1 FROM enrollments WHERE user_id = ? AND batch_id = ? AND status = 'Active'").get(req.user.id, session.batch_id)) {
    return res.status(403).send("Active batch enrollment required.");
  }
  if (!session.is_live_now) {
    setFlash(req, "info", "This class is not live right now.");
    return res.redirect("/student/dashboard");
  }
  db.prepare("INSERT INTO attendance (user_id, session_id, status) VALUES (?, ?, 'Present') ON CONFLICT(user_id, session_id) DO UPDATE SET status = 'Present'").run(
    req.user.id,
    session.id
  );
  const { embedUrl, provider } = buildLiveEmbedUrl(session.live_url);
  if (embedUrl) return res.render("student/live_class", { session, embedUrl, provider });
  return res.redirect(session.live_url || "/student/dashboard");
});

router.get("/classes/:id/notes", studentRequired, (req, res) => {
  const session = db.prepare("SELECT * FROM class_sessions WHERE id = ?").get(Number(req.params.id));
  if (!session) return res.status(404).send("Not found");
  if (!db.prepare("SELECT 1 FROM enrollments WHERE user_id = ? AND batch_id = ? AND status = 'Active'").get(req.user.id, session.batch_id)) {
    return res.status(403).send("Active batch enrollment required.");
  }
  if (session.notes_file) return serveProtectedMedia(res, session.notes_file, true);
  if (session.notes_url) return res.redirect(session.notes_url);
  return res.redirect("/classes");
});

router.get("/recordings/:id/watch", studentRequired, (req, res) => {
  const rec = db
    .prepare("SELECT r.*, s.title AS session_title, s.batch_id, c.title AS course_title, f.name AS faculty_name FROM recordings r JOIN class_sessions s ON s.id = r.session_id JOIN batches b ON b.id = s.batch_id JOIN courses c ON c.id = b.course_id LEFT JOIN faculty f ON f.id = s.faculty_id WHERE r.id = ?")
    .get(Number(req.params.id));
  if (!rec) return res.status(404).send("Not found");
  if (!db.prepare("SELECT 1 FROM enrollments WHERE user_id = ? AND batch_id = ? AND status = 'Active'").get(req.user.id, rec.batch_id)) {
    return res.status(403).send("Active batch enrollment required.");
  }
  const rp = db.prepare("SELECT * FROM recording_progress WHERE user_id = ? AND recording_id = ?").get(req.user.id, rec.id);
  const maxSecs = Math.max(60, (rec.duration_minutes || 60) * 60);
  const watchedSeconds = rp ? rp.watched_seconds : 0;
  const progressPercent = Math.min(100, Math.round((watchedSeconds / maxSecs) * 100));
  const { embedUrl, provider } = rec.video_file ? { embedUrl: null, provider: "Local" } : buildLiveEmbedUrl(rec.video_url);
  res.render("student/watch_recording", { rec, watchedSeconds, progressPercent, embedUrl, provider });
});

router.get("/recordings/:id/stream", studentRequired, (req, res) => {
  const rec = db.prepare("SELECT r.*, s.batch_id FROM recordings r JOIN class_sessions s ON s.id = r.session_id WHERE r.id = ?").get(Number(req.params.id));
  if (!rec) return res.status(404).send("Not found");
  if (!db.prepare("SELECT 1 FROM enrollments WHERE user_id = ? AND batch_id = ? AND status = 'Active'").get(req.user.id, rec.batch_id)) {
    return res.status(403).send("Active batch enrollment required.");
  }
  if (rec.video_file) return serveProtectedMedia(res, rec.video_file, false);
  if (rec.video_url) return res.redirect(rec.video_url);
  return res.status(404).send("Media not found");
});

router.post("/recordings/:id/progress", studentRequired, (req, res) => {
  const rec = db.prepare("SELECT r.*, s.batch_id FROM recordings r JOIN class_sessions s ON s.id = r.session_id WHERE r.id = ?").get(Number(req.params.id));
  if (!rec) return res.status(404).send("Not found");
  if (!db.prepare("SELECT 1 FROM enrollments WHERE user_id = ? AND batch_id = ? AND status = 'Active'").get(req.user.id, rec.batch_id)) {
    return res.status(403).send("Active batch enrollment required.");
  }
  const maxSecs = Math.max(60, (rec.duration_minutes || 60) * 60);
  const cur = db.prepare("SELECT * FROM recording_progress WHERE user_id = ? AND recording_id = ?").get(req.user.id, rec.id);
  let watched = cur ? cur.watched_seconds : 0;
  if (req.body.watched_seconds !== undefined) {
    const parsed = Number(req.body.watched_seconds);
    if (Number.isNaN(parsed)) return res.status(400).send("Invalid watched_seconds");
    watched = Math.max(0, Math.min(maxSecs, Math.floor(parsed)));
  } else {
    const mins = Math.max(1, Math.min(60, Number(req.body.minutes || 15) || 15));
    watched = Math.min(maxSecs, watched + mins * 60);
  }
  const pct = Math.min(100, Math.round((watched / maxSecs) * 100));
  const completed = pct >= 90 ? 1 : 0;
  db.prepare(
    "INSERT INTO recording_progress (user_id, recording_id, watched_seconds, completed, updated_at) VALUES (?, ?, ?, ?, datetime('now')) ON CONFLICT(user_id, recording_id) DO UPDATE SET watched_seconds = excluded.watched_seconds, completed = excluded.completed, updated_at = datetime('now')"
  ).run(req.user.id, rec.id, watched, completed);
  return res.json({ success: true, progress: pct, progress_percent: pct, completed: Boolean(completed) });
});

module.exports = router;
