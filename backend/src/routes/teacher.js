"use strict";

const express = require("express");
const multer = require("multer");
const { db } = require("../db");
const { getTeacherFaculty, teacherRequired } = require("../auth");
const { ALLOWED_DOC_EXT, ALLOWED_VIDEO_EXT, serveProtectedMedia, validateAndSaveUpload, verifyMultipartCsrf } = require("../security");
const { istDateString, sendMailSafe } = require("../services");

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 100 * 1024 * 1024 } });

function setFlash(req, type, text) {
  req.session.flashes = req.session.flashes || [];
  req.session.flashes.push({ type, text });
}

router.get("/dashboard", teacherRequired, (req, res) => {
  const fac = getTeacherFaculty(req.user);
  const sessions = fac
    ? db
        .prepare("SELECT s.*, b.name AS batch_name FROM class_sessions s JOIN batches b ON b.id = s.batch_id WHERE s.faculty_id = ? ORDER BY s.session_date DESC LIMIT 20")
        .all(fac.id)
    : [];
  const pendingEssays = fac
    ? db
        .prepare("SELECT COUNT(*) AS c FROM essay_submissions WHERE (mentor_name = ? OR mentor_name = '') AND status != 'Review Completed'")
        .get(fac.name).c
    : 0;
  const openDoubts = fac
    ? db
        .prepare("SELECT COUNT(*) AS c FROM doubts d JOIN course_faculty cf ON cf.course_id = d.course_id WHERE cf.faculty_id = ? AND d.status = 'Open'")
        .get(fac.id).c
    : 0;
  res.render("teacher/dashboard", { fac, sessions, pendingEssays, openDoubts });
});

router.get("/go-live", teacherRequired, (req, res) => {
  const fac = getTeacherFaculty(req.user);
  const sessions = fac
    ? db.prepare("SELECT s.*, b.name AS batch_name FROM class_sessions s JOIN batches b ON b.id = s.batch_id WHERE s.faculty_id = ? ORDER BY s.session_date DESC LIMIT 25").all(fac.id)
    : [];
  res.render("teacher/go_live", { sessions });
});

router.post("/go-live", teacherRequired, (req, res) => {
  const fac = getTeacherFaculty(req.user);
  const session = db.prepare("SELECT * FROM class_sessions WHERE id = ?").get(Number(req.body.session_id));
  if (!session) return res.status(404).send("Not found");
  if (!fac || session.faculty_id !== fac.id) return res.status(403).send("You can only manage your own class sessions.");
  const liveUrl = (req.body.live_url || "").trim();
  if (!/^https?:\/\/.+/.test(liveUrl)) {
    setFlash(req, "error", "Live URL must be a valid https:// or http:// link.");
    return res.redirect("/teacher/go-live");
  }
  db.prepare("UPDATE class_sessions SET mode = 'Live', is_live_now = 1, live_url = ? WHERE id = ?").run(liveUrl, session.id);

  const enrolled = db
    .prepare("SELECT u.id, u.email FROM enrollments e JOIN users u ON u.id = e.user_id WHERE e.batch_id = ? AND e.status = 'Active'")
    .all(session.batch_id);
  const ins = db.prepare("INSERT INTO notifications (user_id, title, message) VALUES (?, ?, ?)");
  const emails = [];
  for (const stu of enrolled) {
    ins.run(stu.id, `Live Class Started: ${session.title}`, "Join now from your Student Dashboard.");
    if (stu.email) emails.push(stu.email);
  }
  if (emails.length) {
    sendMailSafe({
      to: process.env.DEFAULT_FROM_EMAIL || "NXT IAS <noreply@nxtias.in>",
      bcc: emails,
      subject: `Live Now: ${session.title} — NXT IAS`,
      text: `Your live class '${session.title}' has started. Log in to your Student Dashboard to join.`,
    });
  }
  setFlash(req, "success", `LIVE STARTED: '${session.title}'!`);
  return res.redirect("/teacher/go-live");
});

router.post("/end-live", teacherRequired, (req, res) => {
  const fac = getTeacherFaculty(req.user);
  const session = db.prepare("SELECT * FROM class_sessions WHERE id = ?").get(Number(req.body.session_id));
  if (!session) return res.status(404).send("Not found");
  if (!fac || session.faculty_id !== fac.id) return res.status(403).send("Forbidden");
  db.prepare("UPDATE class_sessions SET is_live_now = 0 WHERE id = ?").run(session.id);
  setFlash(req, "success", `Live session '${session.title}' ended.`);
  return res.redirect("/teacher/go-live");
});

router.get("/recordings", teacherRequired, (req, res) => {
  const fac = getTeacherFaculty(req.user);
  const sessions = fac
    ? db.prepare("SELECT s.*, b.name AS batch_name FROM class_sessions s JOIN batches b ON b.id = s.batch_id WHERE s.faculty_id = ? ORDER BY s.session_date DESC LIMIT 25").all(fac.id)
    : [];
  res.render("teacher/recordings", { sessions });
});

router.post("/recordings", teacherRequired, upload.single("video_file"), verifyMultipartCsrf, (req, res) => {
  const fac = getTeacherFaculty(req.user);
  const session = db.prepare("SELECT * FROM class_sessions WHERE id = ?").get(Number(req.body.session_id));
  if (!session) return res.status(404).send("Not found");
  if (!fac || session.faculty_id !== fac.id) return res.status(403).send("Forbidden");
  const videoUrl = (req.body.video_url || "").trim();
  const duration = Math.max(1, Number(req.body.duration_minutes || 120) || 120);
  let videoRel = "";
  if (req.file) {
    const up = validateAndSaveUpload(req.file, "sessions/recordings", ALLOWED_VIDEO_EXT, 100);
    if (!up.ok) {
      setFlash(req, "error", up.error);
      return res.redirect("/teacher/recordings");
    }
    videoRel = up.relPath;
  }
  db.prepare(
    "INSERT INTO recordings (session_id, video_url, video_file, duration_minutes) VALUES (?, ?, ?, ?) ON CONFLICT(session_id) DO UPDATE SET video_url = excluded.video_url, video_file = CASE WHEN excluded.video_file != '' THEN excluded.video_file ELSE recordings.video_file END, duration_minutes = excluded.duration_minutes"
  ).run(session.id, videoUrl, videoRel, duration);
  setFlash(req, "success", `Recording saved for '${session.title}'.`);
  return res.redirect("/teacher/recordings");
});

router.get("/notes", teacherRequired, (req, res) => {
  const fac = getTeacherFaculty(req.user);
  const sessions = fac
    ? db.prepare("SELECT s.*, b.name AS batch_name FROM class_sessions s JOIN batches b ON b.id = s.batch_id WHERE s.faculty_id = ? ORDER BY s.session_date DESC LIMIT 25").all(fac.id)
    : [];
  res.render("teacher/notes", { sessions });
});

router.post("/notes", teacherRequired, upload.single("notes_file"), verifyMultipartCsrf, (req, res) => {
  const fac = getTeacherFaculty(req.user);
  const session = db.prepare("SELECT * FROM class_sessions WHERE id = ?").get(Number(req.body.session_id));
  if (!session) return res.status(404).send("Not found");
  if (!fac || session.faculty_id !== fac.id) return res.status(403).send("Forbidden");
  let notesRel = session.notes_file || "";
  if (req.file) {
    const up = validateAndSaveUpload(req.file, "sessions/notes", ALLOWED_DOC_EXT, 20);
    if (!up.ok) {
      setFlash(req, "error", up.error);
      return res.redirect("/teacher/notes");
    }
    notesRel = up.relPath;
  }
  const notesUrl = (req.body.notes_url || session.notes_url || "").trim();
  db.prepare("UPDATE class_sessions SET notes_file = ?, notes_url = ? WHERE id = ?").run(notesRel, notesUrl, session.id);
  setFlash(req, "success", `Notes updated for '${session.title}'.`);
  return res.redirect("/teacher/notes");
});

router.get("/attendance", teacherRequired, (req, res) => {
  const fac = getTeacherFaculty(req.user);
  const sessions = fac
    ? db.prepare("SELECT s.*, b.name AS batch_name FROM class_sessions s JOIN batches b ON b.id = s.batch_id WHERE s.faculty_id = ? ORDER BY s.session_date DESC LIMIT 25").all(fac.id)
    : [];
  const rawSid = (req.query.session_id || "").trim();
  const selectedSession = (/^\d+$/.test(rawSid) ? sessions.find((s) => String(s.id) === rawSid) : sessions[0]) || null;
  const sessionStudents = selectedSession
    ? db
        .prepare(
          "SELECT DISTINCT u.id, u.username, u.full_name, COALESCE(a.status, 'Present') AS current_attendance FROM enrollments e JOIN users u ON u.id = e.user_id LEFT JOIN attendance a ON a.user_id = u.id AND a.session_id = ? WHERE e.batch_id = ? AND e.status = 'Active' ORDER BY u.full_name, u.username"
        )
        .all(selectedSession.id, selectedSession.batch_id)
    : [];
  const batchIds = [...new Set(sessions.map((s) => s.batch_id))];
  const students = batchIds.length
    ? db
        .prepare(
          `SELECT DISTINCT u.id, u.username, u.full_name FROM enrollments e JOIN users u ON u.id = e.user_id WHERE e.batch_id IN (${batchIds.map(() => "?").join(",")}) AND e.status = 'Active' ORDER BY u.full_name, u.username LIMIT 50`
        )
        .all(...batchIds)
    : [];
  res.render("teacher/attendance", { sessions, selectedSession, sessionStudents, students });
});

router.post("/attendance", teacherRequired, (req, res) => {
  const fac = getTeacherFaculty(req.user);
  const action = (req.body.action || "single").trim();
  const session = db.prepare("SELECT * FROM class_sessions WHERE id = ?").get(Number(req.body.session_id));
  if (!session) return res.status(404).send("Not found");
  if (!fac || session.faculty_id !== fac.id) return res.status(403).send("You can only mark attendance for your own sessions.");

  const upsert = db.prepare(
    "INSERT INTO attendance (user_id, session_id, status) VALUES (?, ?, ?) ON CONFLICT(user_id, session_id) DO UPDATE SET status = excluded.status"
  );
  if (action === "mark_all_present") {
    const uids = db.prepare("SELECT DISTINCT user_id FROM enrollments WHERE batch_id = ? AND status = 'Active'").all(session.batch_id);
    for (const row of uids) upsert.run(row.user_id, session.id, "Present");
    setFlash(req, "success", `Marked Present for ${uids.length} active student(s).`);
    return res.redirect(`/teacher/attendance?session_id=${session.id}`);
  }
  if (action === "bulk_save") {
    const uids = db.prepare("SELECT DISTINCT user_id FROM enrollments WHERE batch_id = ? AND status = 'Active'").all(session.batch_id);
    let saved = 0;
    for (const row of uids) {
      const st = (req.body[`status_${row.user_id}`] || "").trim();
      if (st === "Present" || st === "Absent") {
        upsert.run(row.user_id, session.id, st);
        saved++;
      }
    }
    setFlash(req, "success", `Saved bulk attendance for ${saved} student(s).`);
    return res.redirect(`/teacher/attendance?session_id=${session.id}`);
  }

  const studentId = Number(req.body.user_id);
  if (!db.prepare("SELECT 1 FROM enrollments WHERE user_id = ? AND batch_id = ? AND status = 'Active'").get(studentId, session.batch_id)) {
    return res.status(403).send("Student is not actively enrolled in this batch.");
  }
  const st = (req.body.status || "Present").trim();
  if (!["Present", "Absent"].includes(st)) return res.status(400).send("Invalid status.");
  upsert.run(studentId, session.id, st);
  setFlash(req, "success", `Attendance marked ${st}.`);
  return res.redirect("/teacher/attendance");
});

function canTeacherAccessSubmission(fac, userId, sub) {
  if (!fac || !sub) return false;
  if (!sub.mentor_name || sub.mentor_name === fac.name) return true;
  return Boolean(db.prepare("SELECT 1 FROM mentor_feedback WHERE submission_id = ? AND mentor_id = ?").get(sub.id, userId));
}

router.get("/mains-review", teacherRequired, (req, res) => {
  const fac = getTeacherFaculty(req.user);
  const essays = fac
    ? db
        .prepare(
          "SELECT * FROM essay_submissions WHERE mentor_name = ? OR mentor_name = '' OR id IN (SELECT submission_id FROM mentor_feedback WHERE mentor_id = ?) ORDER BY id DESC LIMIT 15"
        )
        .all(fac.name, req.user.id)
        .map((e) => ({ ...e, ai: JSON.parse(e.ai_report_json || "{}") }))
    : [];
  res.render("teacher/mains_review", { essays });
});

router.post("/mains-review", teacherRequired, upload.single("checked_pdf"), verifyMultipartCsrf, (req, res) => {
  const fac = getTeacherFaculty(req.user);
  const sub = db.prepare("SELECT * FROM essay_submissions WHERE id = ?").get(Number(req.body.submission_id));
  if (!sub) return res.status(404).send("Not found");
  if (!canTeacherAccessSubmission(fac, req.user.id, sub)) {
    return res.status(403).send("You can only review Mains submissions assigned to you.");
  }

  let checkedRel = sub.checked_pdf || "";
  if (req.file) {
    const up = validateAndSaveUpload(req.file, "essays/checked", new Set([".pdf"]), 15);
    if (!up.ok) {
      setFlash(req, "error", up.error);
      return res.redirect("/teacher/mains-review");
    }
    checkedRel = up.relPath;
  }
  const notes = (req.body.mentor_notes || sub.mentor_notes || "").trim();
  const report = JSON.parse(sub.ai_report_json || "{}");
  if ((req.body.mentor_score || "").trim()) report.mentorScore = req.body.mentor_score.trim();

  db.prepare(
    "UPDATE essay_submissions SET mentor_name = ?, mentor_notes = ?, ai_report_json = ?, checked_pdf = ?, status = 'Review Completed' WHERE id = ?"
  ).run(sub.mentor_name || fac.name, notes, JSON.stringify(report), checkedRel, sub.id);
  db.prepare("INSERT INTO mentor_feedback (submission_id, mentor_id, comments) VALUES (?, ?, ?)").run(sub.id, req.user.id, notes);
  setFlash(req, "success", `Mains review completed for '${sub.topic.slice(0, 35)}'.`);
  return res.redirect("/teacher/mains-review");
});

router.get("/mains-review/:id/answer-file", teacherRequired, (req, res) => {
  const fac = getTeacherFaculty(req.user);
  const sub = db.prepare("SELECT * FROM essay_submissions WHERE id = ?").get(Number(req.params.id));
  if (!sub) return res.status(404).send("Not found");
  if (!canTeacherAccessSubmission(fac, req.user.id, sub)) return res.status(403).send("Access denied.");
  return serveProtectedMedia(res, sub.answer_file, true);
});

router.get("/mains-review/:id/checked-pdf", teacherRequired, (req, res) => {
  const fac = getTeacherFaculty(req.user);
  const sub = db.prepare("SELECT * FROM essay_submissions WHERE id = ?").get(Number(req.params.id));
  if (!sub) return res.status(404).send("Not found");
  if (!canTeacherAccessSubmission(fac, req.user.id, sub)) return res.status(403).send("Access denied.");
  return serveProtectedMedia(res, sub.checked_pdf, true);
});

router.get("/doubts", teacherRequired, (req, res) => {
  const fac = getTeacherFaculty(req.user);
  const doubts = fac
    ? db
        .prepare("SELECT d.*, c.title AS course_title, u.username AS student_username FROM doubts d JOIN courses c ON c.id = d.course_id JOIN course_faculty cf ON cf.course_id = c.id JOIN users u ON u.id = d.user_id WHERE cf.faculty_id = ? ORDER BY d.status ASC, d.id DESC LIMIT 20")
        .all(fac.id)
    : [];
  res.render("teacher/doubts", { doubts });
});

router.post("/doubts", teacherRequired, (req, res) => {
  const fac = getTeacherFaculty(req.user);
  const doubt = db.prepare("SELECT * FROM doubts WHERE id = ?").get(Number(req.body.doubt_id));
  if (!doubt) return res.status(404).send("Not found");
  if (!fac || !db.prepare("SELECT 1 FROM course_faculty WHERE course_id = ? AND faculty_id = ?").get(doubt.course_id, fac.id)) {
    return res.status(403).send("You can only resolve doubts for your assigned courses.");
  }
  const ans = (req.body.answer_text || "").trim();
  db.prepare("UPDATE doubts SET answer_text = ?, answered_by = ?, status = 'Resolved' WHERE id = ?").run(ans, req.user.id, doubt.id);
  db.prepare("INSERT INTO notifications (user_id, title, message) VALUES (?, ?, ?)").run(doubt.user_id, "Doubt Answered", ans.slice(0, 180));
  setFlash(req, "success", "Doubt resolved and student notified!");
  return res.redirect("/teacher/doubts");
});

router.get("/test-builder", teacherRequired, (req, res) => {
  const courses = db.prepare("SELECT id, title FROM courses ORDER BY id").all();
  const tests = db.prepare("SELECT * FROM tests ORDER BY id DESC LIMIT 15").all();
  res.render("teacher/test_builder", { courses, tests });
});

router.post("/test-builder", teacherRequired, (req, res) => {
  const title = (req.body.title || "").trim();
  const subject = (req.body.subject || "General Studies").trim();
  const courseId = /^\d+$/.test(req.body.course_id || "") ? Number(req.body.course_id) : null;
  const duration = Math.max(5, Number(req.body.duration_minutes || 30) || 30);
  if (title) {
    const tRes = db.prepare("INSERT INTO tests (course_id, title, subject, duration_minutes, is_published) VALUES (?, ?, ?, ?, 1)").run(
      courseId,
      title,
      subject,
      duration
    );
    const qs = db.prepare("SELECT id FROM prelims_questions WHERE subject LIKE ? LIMIT 10").all(`%${subject}%`);
    const ins = db.prepare("INSERT INTO test_questions (test_id, question_id, q_order) VALUES (?, ?, ?)");
    qs.forEach((q, idx) => ins.run(tRes.lastInsertRowid, q.id, idx + 1));
    setFlash(req, "success", `CBT Test '${title}' published!`);
  }
  return res.redirect("/teacher/test-builder");
});

router.get("/current-affairs", teacherRequired, (req, res) => {
  const articles = db.prepare("SELECT * FROM current_affairs_articles ORDER BY published_date DESC, id DESC LIMIT 15").all();
  res.render("teacher/current_affairs", { articles });
});

router.post("/current-affairs", teacherRequired, (req, res) => {
  const title = (req.body.title || "").trim();
  const category = (req.body.category || "Polity").trim();
  const summary = (req.body.summary || "").trim();
  const content = (req.body.content || summary).trim();
  if (title && summary) {
    const slug = `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 50)}-${Date.now().toString(36)}`;
    db.prepare(
      "INSERT INTO current_affairs_articles (slug, title, category, summary, content, published_date, is_published) VALUES (?, ?, ?, ?, ?, ?, 1)"
    ).run(slug, title, category, summary, content, istDateString());
    setFlash(req, "success", "Current Affairs article published!");
  }
  return res.redirect("/teacher/current-affairs");
});

module.exports = router;
