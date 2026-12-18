"use strict";

const fs = require("fs");
const path = require("path");
const express = require("express");
const { db } = require("../db");
const { getTeacherFaculty, teacherRequired } = require("../auth");
const { ALLOWED_DOC_EXT, ALLOWED_VIDEO_EXT, createDiskUpload, removeMediaFile, safeJsonParse, serveProtectedMedia, setFlash, validateAndSaveUpload, verifyMultipartCsrf } = require("../security");
const { publishCurrentAffairsArticle, sendEmail } = require("../services");

const router = express.Router();
const videoUpload = createDiskUpload(100);
const docUpload = createDiskUpload(20);
const bulkUpload = createDiskUpload(2);

router.get("/dashboard", teacherRequired, async (req, res) => {
  const fac = await getTeacherFaculty(req.user);
  const sessions = fac
    ? await db.all(
        "SELECT s.*, b.name AS batch_name FROM class_sessions s JOIN batches b ON b.id = s.batch_id WHERE s.faculty_id = ? ORDER BY s.session_date DESC LIMIT 20",
        fac.id
      )
    : [];
  const pendingEssays = fac
    ? (
        await db.get(
          "SELECT COUNT(*) AS c FROM essay_submissions WHERE status != 'Review Completed' AND (mentor_faculty_id = ? OR (mentor_faculty_id IS NULL AND user_id IN (SELECT e.user_id FROM enrollments e JOIN course_faculty cf ON cf.course_id = e.course_id WHERE e.status = 'Active' AND cf.faculty_id = ?)))",
          fac.id,
          fac.id
        )
      ).c
    : 0;
  const openDoubts = fac
    ? (
        await db.get(
          "SELECT COUNT(*) AS c FROM doubts d JOIN course_faculty cf ON cf.course_id = d.course_id WHERE cf.faculty_id = ? AND d.status = 'Open'",
          fac.id
        )
      ).c
    : 0;
  res.render("teacher/dashboard", { fac, sessions, pendingEssays, openDoubts });
});

router.get("/go-live", teacherRequired, async (req, res) => {
  const fac = await getTeacherFaculty(req.user);
  const sessions = fac
    ? await db.all("SELECT s.*, b.name AS batch_name FROM class_sessions s JOIN batches b ON b.id = s.batch_id WHERE s.faculty_id = ? ORDER BY s.session_date DESC LIMIT 25", fac.id)
    : [];
  res.render("teacher/go_live", { sessions });
});

router.post("/go-live", teacherRequired, async (req, res) => {
  const fac = await getTeacherFaculty(req.user);
  const session = await db.get("SELECT * FROM class_sessions WHERE id = ?", Number(req.body.session_id));
  if (!session) return res.status(404).send("Not found");
  if (!fac || session.faculty_id !== fac.id) return res.status(403).send("You can only manage your own class sessions.");
  const liveUrl = (req.body.live_url || "").trim();
  if (!/^https?:\/\/.+/.test(liveUrl)) {
    setFlash(req, "error", "Live URL must be a valid https:// or http:// link.");
    return res.redirect("/teacher/go-live");
  }
  await db.run("UPDATE class_sessions SET mode = 'Live', is_live_now = 1, live_url = ? WHERE id = ?", liveUrl, session.id);

  const enrolled = await db.all(
    "SELECT u.id, u.email FROM enrollments e JOIN users u ON u.id = e.user_id WHERE e.batch_id = ? AND e.status = 'Active'",
    session.batch_id
  );
  const emails = [];
  if (enrolled.length) {
    const notifTitle = `Live Class Started: ${session.title}`;
    const notifMsg = "Join now from your Student Dashboard.";
    for (let i = 0; i < enrolled.length; i += 200) {
      const chunk = enrolled.slice(i, i + 200);
      const placeholders = chunk.map(() => "(?, ?, ?)").join(", ");
      const params = [];
      for (const stu of chunk) {
        params.push(stu.id, notifTitle, notifMsg);
        if (stu.email) emails.push(stu.email);
      }
      await db.run(`INSERT INTO notifications (user_id, title, message) VALUES ${placeholders}`, ...params);
    }
  }
  if (emails.length) {
    for (let i = 0; i < emails.length; i += 45) {
      sendEmail({
        to: process.env.DEFAULT_FROM_EMAIL || "NXT IAS <noreply@nxtias.in>",
        bcc: emails.slice(i, i + 45),
        subject: `Live Now: ${session.title} — NXT IAS`,
        text: `Your live class '${session.title}' has started. Log in to your Student Dashboard to join.`,
      });
    }
  }
  setFlash(req, "success", `LIVE STARTED: '${session.title}'!`);
  return res.redirect("/teacher/go-live");
});

router.post("/end-live", teacherRequired, async (req, res) => {
  const fac = await getTeacherFaculty(req.user);
  const session = await db.get("SELECT * FROM class_sessions WHERE id = ?", Number(req.body.session_id));
  if (!session) return res.status(404).send("Not found");
  if (!fac || session.faculty_id !== fac.id) return res.status(403).send("Forbidden");
  await db.run("UPDATE class_sessions SET is_live_now = 0 WHERE id = ?", session.id);
  setFlash(req, "success", `Live session '${session.title}' ended.`);
  return res.redirect("/teacher/go-live");
});

router.get("/recordings", teacherRequired, async (req, res) => {
  const fac = await getTeacherFaculty(req.user);
  const sessions = fac
    ? await db.all("SELECT s.*, b.name AS batch_name FROM class_sessions s JOIN batches b ON b.id = s.batch_id WHERE s.faculty_id = ? ORDER BY s.session_date DESC LIMIT 25", fac.id)
    : [];
  res.render("teacher/recordings", { sessions });
});

router.post("/recordings", teacherRequired, videoUpload.single("video_file"), verifyMultipartCsrf, async (req, res) => {
  const fac = await getTeacherFaculty(req.user);
  const session = await db.get("SELECT * FROM class_sessions WHERE id = ?", Number(req.body.session_id));
  if (!session) return res.status(404).send("Not found");
  if (!fac || session.faculty_id !== fac.id) return res.status(403).send("Forbidden");
  const videoUrl = (req.body.video_url || "").trim();
  if (videoUrl && !/^https?:\/\/.+/i.test(videoUrl)) {
    setFlash(req, "error", "Recording URL must start with https:// or http://.");
    return res.redirect("/teacher/recordings");
  }
  const duration = Math.max(1, Number(req.body.duration_minutes || 120) || 120);
  const existingRec = await db.get("SELECT video_file FROM recordings WHERE session_id = ?", session.id);
  let videoRel = "";
  if (req.file) {
    const up = await validateAndSaveUpload(req.file, "sessions/recordings", ALLOWED_VIDEO_EXT, 100);
    if (!up.ok) {
      setFlash(req, "error", up.error);
      return res.redirect("/teacher/recordings");
    }
    videoRel = up.relPath;
  }
  await db.run(
    "INSERT INTO recordings (session_id, video_url, video_file, duration_minutes) VALUES (?, ?, ?, ?) ON CONFLICT(session_id) DO UPDATE SET video_url = excluded.video_url, video_file = CASE WHEN excluded.video_file != '' THEN excluded.video_file ELSE recordings.video_file END, duration_minutes = excluded.duration_minutes",
    session.id,
    videoUrl,
    videoRel,
    duration
  );
  if (videoRel && existingRec?.video_file && existingRec.video_file !== videoRel) {
    removeMediaFile(existingRec.video_file);
  }
  setFlash(req, "success", `Recording saved for '${session.title}'.`);
  return res.redirect("/teacher/recordings");
});

router.get("/notes", teacherRequired, async (req, res) => {
  const fac = await getTeacherFaculty(req.user);
  const sessions = fac
    ? await db.all("SELECT s.*, b.name AS batch_name FROM class_sessions s JOIN batches b ON b.id = s.batch_id WHERE s.faculty_id = ? ORDER BY s.session_date DESC LIMIT 25", fac.id)
    : [];
  res.render("teacher/notes", { sessions });
});

router.post("/notes", teacherRequired, docUpload.single("notes_file"), verifyMultipartCsrf, async (req, res) => {
  const fac = await getTeacherFaculty(req.user);
  const session = await db.get("SELECT * FROM class_sessions WHERE id = ?", Number(req.body.session_id));
  if (!session) return res.status(404).send("Not found");
  if (!fac || session.faculty_id !== fac.id) return res.status(403).send("Forbidden");
  let notesRel = session.notes_file || "";
  let oldNotesToRemove = "";
  if (req.file) {
    const up = await validateAndSaveUpload(req.file, "sessions/notes", ALLOWED_DOC_EXT, 20);
    if (!up.ok) {
      setFlash(req, "error", up.error);
      return res.redirect("/teacher/notes");
    }
    oldNotesToRemove = session.notes_file || "";
    notesRel = up.relPath;
  }
  const notesUrl = req.body.notes_url !== undefined ? String(req.body.notes_url).trim() : String(session.notes_url || "").trim();
  if (notesUrl && !/^https?:\/\/.+/i.test(notesUrl)) {
    if (notesRel && notesRel !== session.notes_file) removeMediaFile(notesRel);
    setFlash(req, "error", "Notes URL must start with https:// or http://.");
    return res.redirect("/teacher/notes");
  }
  await db.run("UPDATE class_sessions SET notes_file = ?, notes_url = ? WHERE id = ?", notesRel, notesUrl, session.id);
  if (oldNotesToRemove && oldNotesToRemove !== notesRel) removeMediaFile(oldNotesToRemove);
  setFlash(req, "success", `Notes updated for '${session.title}'.`);
  return res.redirect("/teacher/notes");
});

router.get("/attendance", teacherRequired, async (req, res) => {
  const fac = await getTeacherFaculty(req.user);
  const sessions = fac
    ? await db.all("SELECT s.*, b.name AS batch_name FROM class_sessions s JOIN batches b ON b.id = s.batch_id WHERE s.faculty_id = ? ORDER BY s.session_date DESC LIMIT 25", fac.id)
    : [];
  const rawSid = (req.query.session_id || "").trim();
  const selectedSession = (/^\d+$/.test(rawSid) ? sessions.find((s) => String(s.id) === rawSid) : sessions[0]) || null;
  const sessionStudents = selectedSession
    ? await db.all(
        "SELECT DISTINCT u.id, u.username, u.full_name, COALESCE(a.status, 'Present') AS current_attendance FROM enrollments e JOIN users u ON u.id = e.user_id LEFT JOIN attendance a ON a.user_id = u.id AND a.session_id = ? WHERE e.batch_id = ? AND e.status = 'Active' ORDER BY u.full_name, u.username",
        selectedSession.id,
        selectedSession.batch_id
      )
    : [];
  const batchIds = [...new Set(sessions.map((s) => s.batch_id))];
  const students = batchIds.length
    ? await db.all(
        `SELECT DISTINCT u.id, u.username, u.full_name FROM enrollments e JOIN users u ON u.id = e.user_id WHERE e.batch_id IN (${batchIds.map(() => "?").join(",")}) AND e.status = 'Active' ORDER BY u.full_name, u.username LIMIT 50`,
        ...batchIds
      )
    : [];
  res.render("teacher/attendance", { sessions, selectedSession, sessionStudents, students });
});

router.post("/attendance", teacherRequired, async (req, res) => {
  const fac = await getTeacherFaculty(req.user);
  const action = (req.body.action || "single").trim();
  const session = await db.get("SELECT * FROM class_sessions WHERE id = ?", Number(req.body.session_id));
  if (!session) return res.status(404).send("Not found");
  if (!fac || session.faculty_id !== fac.id) return res.status(403).send("You can only mark attendance for your own sessions.");

  const upsertSql =
    "INSERT INTO attendance (user_id, session_id, status) VALUES (?, ?, ?) ON CONFLICT(user_id, session_id) DO UPDATE SET status = excluded.status";
  async function batchUpsertAttendance(entries) {
    await db.transaction(async () => {
      for (let i = 0; i < entries.length; i += 200) {
        const chunk = entries.slice(i, i + 200);
        const placeholders = chunk.map(() => "(?, ?, ?)").join(", ");
        const params = [];
        for (const [uid, stVal] of chunk) {
          params.push(uid, session.id, stVal);
        }
        await db.run(
          `INSERT INTO attendance (user_id, session_id, status) VALUES ${placeholders} ON CONFLICT(user_id, session_id) DO UPDATE SET status = excluded.status`,
          ...params
        );
      }
    });
  }
  if (action === "mark_all_present") {
    const uids = await db.all("SELECT DISTINCT user_id FROM enrollments WHERE batch_id = ? AND status = 'Active'", session.batch_id);
    await batchUpsertAttendance(uids.map((r) => [r.user_id, "Present"]));
    setFlash(req, "success", `Marked Present for ${uids.length} active student(s).`);
    return res.redirect(`/teacher/attendance?session_id=${session.id}`);
  }
  if (action === "bulk_save") {
    const uids = await db.all("SELECT DISTINCT user_id FROM enrollments WHERE batch_id = ? AND status = 'Active'", session.batch_id);
    const toSave = [];
    for (const row of uids) {
      const st = (req.body[`status_${row.user_id}`] || "").trim();
      if (st === "Present" || st === "Absent") {
        toSave.push([row.user_id, st]);
      }
    }
    await batchUpsertAttendance(toSave);
    setFlash(req, "success", `Saved bulk attendance for ${toSave.length} student(s).`);
    return res.redirect(`/teacher/attendance?session_id=${session.id}`);
  }

  const studentId = Number(req.body.user_id);
  if (!(await db.get("SELECT 1 FROM enrollments WHERE user_id = ? AND batch_id = ? AND status = 'Active'", studentId, session.batch_id))) {
    return res.status(403).send("Student is not actively enrolled in this batch.");
  }
  const st = (req.body.status || "Present").trim();
  if (!["Present", "Absent"].includes(st)) return res.status(400).send("Invalid status.");
  await db.run(upsertSql, studentId, session.id, st);
  setFlash(req, "success", `Attendance marked ${st}.`);
  return res.redirect(`/teacher/attendance?session_id=${session.id}`);
});

async function canTeacherAccessSubmission(fac, userId, sub) {
  if (!fac || !sub) return false;
  if (sub.mentor_faculty_id) {
    if (Number(sub.mentor_faculty_id) === Number(fac.id)) return true;
    return Boolean(await db.get("SELECT 1 FROM mentor_feedback WHERE submission_id = ? AND mentor_id = ?", sub.id, userId));
  }
  if (await db.get("SELECT 1 FROM mentor_feedback WHERE submission_id = ? AND mentor_id = ?", sub.id, userId)) return true;
  if (!sub.user_id) return false;
  return Boolean(
    await db.get(
      "SELECT 1 FROM enrollments e JOIN course_faculty cf ON cf.course_id = e.course_id WHERE e.user_id = ? AND e.status = 'Active' AND cf.faculty_id = ?",
      sub.user_id,
      fac.id
    )
  );
}

router.get("/mains-review", teacherRequired, async (req, res) => {
  const fac = await getTeacherFaculty(req.user);
  const essays = fac
    ? (
        await db.all(
          "SELECT * FROM essay_submissions WHERE mentor_faculty_id = ? OR (mentor_faculty_id IS NULL AND user_id IN (SELECT e.user_id FROM enrollments e JOIN course_faculty cf ON cf.course_id = e.course_id WHERE e.status = 'Active' AND cf.faculty_id = ?)) OR id IN (SELECT submission_id FROM mentor_feedback WHERE mentor_id = ?) ORDER BY id DESC LIMIT 15",
          fac.id,
          fac.id,
          req.user.id
        )
      ).map((e) => ({ ...e, ai: safeJsonParse(e.ai_report_json, {}) }))
    : [];
  res.render("teacher/mains_review", { essays });
});

router.post("/mains-review", teacherRequired, docUpload.single("checked_pdf"), verifyMultipartCsrf, async (req, res) => {
  const fac = await getTeacherFaculty(req.user);
  const sub = await db.get("SELECT * FROM essay_submissions WHERE id = ?", Number(req.body.submission_id));
  if (!sub) return res.status(404).send("Not found");
  if (!(await canTeacherAccessSubmission(fac, req.user.id, sub))) {
    return res.status(403).send("You can only review Mains submissions assigned to you.");
  }

  let checkedRel = sub.checked_pdf || "";
  let oldCheckedToRemove = "";
  if (req.file) {
    const up = await validateAndSaveUpload(req.file, "essays/checked", new Set([".pdf"]), 15);
    if (!up.ok) {
      setFlash(req, "error", up.error);
      return res.redirect("/teacher/mains-review");
    }
    oldCheckedToRemove = sub.checked_pdf || "";
    checkedRel = up.relPath;
  }
  const notes = (req.body.mentor_notes || sub.mentor_notes || "").trim();
  const report = safeJsonParse(sub.ai_report_json, {});
  if ((req.body.mentor_score || "").trim()) report.mentorScore = req.body.mentor_score.trim();

  await db.transaction(async () => {
    await db.run(
      "UPDATE essay_submissions SET mentor_faculty_id = ?, mentor_name = ?, mentor_notes = ?, ai_report_json = ?, checked_pdf = ?, status = 'Review Completed' WHERE id = ?",
      sub.mentor_faculty_id || fac.id,
      sub.mentor_name || fac.name,
      notes,
      JSON.stringify(report),
      checkedRel,
      sub.id
    );
    await db.run("INSERT INTO mentor_feedback (submission_id, mentor_id, comments) VALUES (?, ?, ?)", sub.id, req.user.id, notes);
  });
  if (oldCheckedToRemove && oldCheckedToRemove !== checkedRel) removeMediaFile(oldCheckedToRemove);
  setFlash(req, "success", `Mains review completed for '${sub.topic.slice(0, 35)}'.`);
  return res.redirect("/teacher/mains-review");
});

router.get("/mains-review/:id/answer-file", teacherRequired, async (req, res) => {
  const fac = await getTeacherFaculty(req.user);
  const sub = await db.get("SELECT * FROM essay_submissions WHERE id = ?", Number(req.params.id));
  if (!sub) return res.status(404).send("Not found");
  if (!(await canTeacherAccessSubmission(fac, req.user.id, sub))) return res.status(403).send("Access denied.");
  return serveProtectedMedia(res, sub.answer_file, true);
});

router.get("/mains-review/:id/checked-pdf", teacherRequired, async (req, res) => {
  const fac = await getTeacherFaculty(req.user);
  const sub = await db.get("SELECT * FROM essay_submissions WHERE id = ?", Number(req.params.id));
  if (!sub) return res.status(404).send("Not found");
  if (!(await canTeacherAccessSubmission(fac, req.user.id, sub))) return res.status(403).send("Access denied.");
  return serveProtectedMedia(res, sub.checked_pdf, true);
});

router.get("/doubts", teacherRequired, async (req, res) => {
  const fac = await getTeacherFaculty(req.user);
  const doubts = fac
    ? await db.all(
        "SELECT d.*, c.title AS course_title, u.username AS student_username FROM doubts d JOIN courses c ON c.id = d.course_id JOIN course_faculty cf ON cf.course_id = c.id JOIN users u ON u.id = d.user_id WHERE cf.faculty_id = ? ORDER BY d.status ASC, d.id DESC LIMIT 20",
        fac.id
      )
    : [];
  res.render("teacher/doubts", { doubts });
});

router.post("/doubts", teacherRequired, async (req, res) => {
  const fac = await getTeacherFaculty(req.user);
  const doubt = await db.get("SELECT * FROM doubts WHERE id = ?", Number(req.body.doubt_id));
  if (!doubt) return res.status(404).send("Not found");
  if (!fac || !(await db.get("SELECT 1 FROM course_faculty WHERE course_id = ? AND faculty_id = ?", doubt.course_id, fac.id))) {
    return res.status(403).send("You can only resolve doubts for your assigned courses.");
  }
  const ans = (req.body.answer_text || "").trim();
  if (!ans) {
    setFlash(req, "error", "Please enter an answer before resolving the doubt.");
    return res.redirect("/teacher/doubts");
  }
  await db.transaction(async () => {
    await db.run("UPDATE doubts SET answer_text = ?, answered_by = ?, status = 'Resolved' WHERE id = ?", ans, req.user.id, doubt.id);
    await db.run("INSERT INTO notifications (user_id, title, message) VALUES (?, ?, ?)", doubt.user_id, "Doubt Answered", ans.slice(0, 180));
  });
  setFlash(req, "success", "Doubt resolved and student notified!");
  return res.redirect("/teacher/doubts");
});

const SAMPLE_PIPE_TABLE_FORMAT = `| Question | Which Article of the Indian Constitution deals with the Amendment procedure? | |
| Type | multiple_choice | |
| Option | Article 352 | incorrect |
| Option | Article 368 | correct |
| Option | Article 356 | incorrect |
| Option | Article 360 | incorrect |
| Solution | Article 368 in Part XX deals with the powers of Parliament to amend the Constitution. | |
| Marks | 2 | |

| Question | With reference to the Monetary Policy Committee (MPC), who chairs the committee ex-officio? | |
| Type | multiple_choice | |
| Option | Union Finance Minister | incorrect |
| Option | Governor of the Reserve Bank of India | correct |
| Option | Chief Economic Adviser | incorrect |
| Option | NITI Aayog Vice-Chairman | incorrect |
| Solution | Under Section 45ZB of the RBI Act, 1934, the RBI Governor is the ex-officio Chairperson of the MPC. | |
| Marks | 2 | |
`;

function parsePipeTableQuestions(rawText) {
  const lines = String(rawText || "").replace(/\r\n/g, "\n").split("\n");
  const questions = [];
  let cur = null;

  const flush = () => {
    if (cur && cur.question && cur.options.length >= 2) {
      if (!cur.correctAnswer) cur.correctAnswer = "A";
      questions.push(cur);
    }
    cur = null;
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line.startsWith("|")) continue;
    const inner = line.endsWith("|") ? line.slice(1, -1) : line.slice(1);
    const cells = inner.split("|").map((c) => c.trim());
    if (cells.length < 2) continue;
    const key = cells[0].toLowerCase();
    const val = cells[1] || "";
    const flag = (cells[2] || "").toLowerCase();

    if (key === "question") {
      flush();
      cur = { question: val, options: [], correctAnswer: "", explanation: "" };
    } else if (!cur) {
      continue;
    } else if (key === "option" && val && cur.options.length < 4) {
      const letters = ["A", "B", "C", "D"];
      const letter = letters[cur.options.length];
      cur.options.push({ key: letter, text: val });
      if (flag === "correct" || flag === "true" || flag === "1") {
        cur.correctAnswer = letter;
      }
    } else if (key === "solution" || key === "explanation") {
      cur.explanation = val;
    }
  }
  flush();
  return questions;
}

async function canTeacherManageCourse(fac, courseId) {
  if (!fac) return false;
  if (!courseId) return true;
  return Boolean(await db.get("SELECT 1 FROM course_faculty WHERE course_id = ? AND faculty_id = ?", Number(courseId), fac.id));
}

router.get("/test-builder", teacherRequired, async (req, res) => {
  const fac = await getTeacherFaculty(req.user);
  const courses = fac
    ? await db.all(
        "SELECT c.id, c.title FROM courses c JOIN course_faculty cf ON cf.course_id = c.id WHERE cf.faculty_id = ? ORDER BY c.id",
        fac.id
      )
    : [];
  const tests = fac
    ? await db.all(
        "SELECT t.*, (SELECT COUNT(*) FROM test_questions tq WHERE tq.test_id = t.id) AS question_count FROM tests t WHERE t.course_id IS NULL OR t.course_id IN (SELECT course_id FROM course_faculty WHERE faculty_id = ?) ORDER BY t.id DESC LIMIT 20",
        fac.id
      )
    : [];
  res.render("teacher/test_builder", { courses, tests, sampleFormat: SAMPLE_PIPE_TABLE_FORMAT });
});

router.get("/test-builder/sample-format", teacherRequired, (_req, res) => {
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="nxtias_cbt_sample_format.txt"');
  return res.send(SAMPLE_PIPE_TABLE_FORMAT);
});

router.post("/test-builder", teacherRequired, bulkUpload.single("bulk_file"), verifyMultipartCsrf, async (req, res) => {
  const fac = await getTeacherFaculty(req.user);
  if (!fac) return res.status(403).send("Faculty profile required.");
  const action = (req.body.action || "create_test").trim();

  if (action === "add_question") {
    const testId = /^\d+$/.test(req.body.test_id || "") ? Number(req.body.test_id) : null;
    const testRow = testId ? await db.get("SELECT * FROM tests WHERE id = ?", testId) : null;
    if (testId && !testRow) return res.status(404).send("Target test not found.");
    if (testRow && !(await canTeacherManageCourse(fac, testRow.course_id))) {
      return res.status(403).send("You can only modify CBT tests for your assigned courses.");
    }
    const questionText = (req.body.question || "").trim();
    const optA = (req.body.option_a || "").trim();
    const optB = (req.body.option_b || "").trim();
    const optC = (req.body.option_c || "").trim();
    const optD = (req.body.option_d || "").trim();
    const correct = ["A", "B", "C", "D"].includes((req.body.correct_answer || "").trim().toUpperCase())
      ? req.body.correct_answer.trim().toUpperCase()
      : "A";
    const explanation = (req.body.explanation || "").trim();
    const isPublic = req.body.is_public === "on" ? 1 : 0;
    const subject = (req.body.q_subject || testRow?.subject || "General Studies").trim();

    if (!questionText || !optA || !optB) {
      setFlash(req, "error", "Question text and at least Options A & B are required.");
      return res.redirect("/teacher/test-builder");
    }
    const opts = [
      { key: "A", text: optA },
      { key: "B", text: optB },
      ...(optC ? [{ key: "C", text: optC }] : []),
      ...(optD ? [{ key: "D", text: optD }] : []),
    ];
    const aiJson = JSON.stringify(explanation ? { coreConcept: explanation, explanation } : {});
    await db.transaction(async () => {
      const qRes = await db.run(
        "INSERT INTO prelims_questions (subject, question, options_json, correct_answer, ai_analysis_json, is_public, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)",
        subject,
        questionText,
        JSON.stringify(opts),
        correct,
        aiJson,
        isPublic,
        req.user.id
      );
      if (testRow) {
        const nextOrder = (await db.get("SELECT COALESCE(MAX(q_order), 0) + 1 AS n FROM test_questions WHERE test_id = ?", testRow.id)).n;
        await db.run(
          "INSERT OR IGNORE INTO test_questions (test_id, question_id, q_order) VALUES (?, ?, ?)",
          testRow.id,
          qRes.lastInsertRowid,
          nextOrder
        );
      }
    });
    setFlash(req, "success", `Question added${testRow ? ` to '${testRow.title}'` : ""}${isPublic ? " (published to Prelims Practice)" : ""}.`);
    return res.redirect("/teacher/test-builder");
  }

  if (action === "bulk_upload") {
    let rawText = (req.body.bulk_text || "").trim();
    if (req.file) {
      try {
        const ext = path.extname(req.file.originalname || "").toLowerCase();
        if (![".txt", ".md"].includes(ext)) {
          setFlash(req, "error", "Unsupported bulk file type. Please upload .txt or .md (Pipe Table Format) or paste below.");
          return res.redirect("/teacher/test-builder");
        }
        rawText = req.file.buffer ? req.file.buffer.toString("utf8") : fs.readFileSync(req.file.path, "utf8");
      } finally {
        if (req.file.path) {
          try {
            if (fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
          } catch (_) {}
        }
      }
    }
    const parsed = parsePipeTableQuestions(rawText);
    if (!parsed.length) {
      setFlash(req, "error", "No valid Pipe Table questions found. Check the Sample Format below.");
      return res.redirect("/teacher/test-builder");
    }
    const subject = (req.body.q_subject || "General Studies").trim();
    const isPublic = req.body.is_public === "on" ? 1 : 0;
    let targetTestId = /^\d+$/.test(req.body.test_id || "") ? Number(req.body.test_id) : null;
    const courseId = /^\d+$/.test(req.body.course_id || "") ? Number(req.body.course_id) : null;

    if (targetTestId) {
      const targetRow = await db.get("SELECT id, course_id FROM tests WHERE id = ?", targetTestId);
      if (!targetRow) return res.status(404).send("Target test not found.");
      if (!(await canTeacherManageCourse(fac, targetRow.course_id))) {
        return res.status(403).send("You can only modify CBT tests for your assigned courses.");
      }
    } else if (courseId && !(await canTeacherManageCourse(fac, courseId))) {
      return res.status(403).send("You can only create CBT tests for your assigned courses.");
    }

    if (!targetTestId && !(req.body.new_test_title || "").trim() && !isPublic) {
      setFlash(req, "error", "Please select a Target CBT Test, enter a New Test Name, or enable 'publish to Student Prelims Practice'.");
      return res.redirect("/teacher/test-builder");
    }

    targetTestId = await db.transaction(async () => {
      let tid = targetTestId;
      if (!tid && (req.body.new_test_title || "").trim()) {
        const duration = Math.max(5, Number(req.body.duration_minutes || 30) || 30);
        const tRes = await db.run(
          "INSERT INTO tests (course_id, title, subject, duration_minutes, is_published) VALUES (?, ?, ?, ?, 1)",
          courseId,
          req.body.new_test_title.trim(),
          subject,
          duration
        );
        tid = tRes.lastInsertRowid;
      }
      let nextOrder = tid
        ? (await db.get("SELECT COALESCE(MAX(q_order), 0) + 1 AS n FROM test_questions WHERE test_id = ?", tid)).n
        : 1;
      const linkRows = [];
      for (const q of parsed) {
        const aiJson = JSON.stringify(q.explanation ? { coreConcept: q.explanation, explanation: q.explanation } : {});
        const qr = await db.run(
          "INSERT INTO prelims_questions (subject, question, options_json, correct_answer, ai_analysis_json, is_public, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)",
          subject,
          q.question,
          JSON.stringify(q.options),
          q.correctAnswer,
          aiJson,
          isPublic,
          req.user.id
        );
        if (tid) {
          linkRows.push([tid, qr.lastInsertRowid, nextOrder++]);
        }
      }
      for (let i = 0; i < linkRows.length; i += 200) {
        const chunk = linkRows.slice(i, i + 200);
        const placeholders = chunk.map(() => "(?, ?, ?)").join(", ");
        await db.run(
          `INSERT OR IGNORE INTO test_questions (test_id, question_id, q_order) VALUES ${placeholders}`,
          ...chunk.flat()
        );
      }
      return tid;
    });
    if (targetTestId) {
      setFlash(req, "success", `Uploaded & published ${parsed.length} question(s) to CBT Test!`);
    } else {
      setFlash(req, "info", `Uploaded ${parsed.length} question(s) to Prelims Practice (/ai-pilot). Enter a New Test Name to create a CBT Test.`);
    }
    return res.redirect("/teacher/test-builder");
  }

  const title = (req.body.title || req.body.test_title || "").trim();
  const subject = (req.body.subject || "General Studies").trim();
  const courseId = /^\d+$/.test(req.body.course_id || "") ? Number(req.body.course_id) : null;
  if (courseId && !(await canTeacherManageCourse(fac, courseId))) {
    return res.status(403).send("You can only create CBT tests for your assigned courses.");
  }
  const duration = Math.max(5, Number(req.body.duration_minutes || 30) || 30);
  if (title) {
    await db.transaction(async () => {
      const tRes = await db.run(
        "INSERT INTO tests (course_id, title, subject, duration_minutes, is_published) VALUES (?, ?, ?, ?, 1)",
        courseId,
        title,
        subject,
        duration
      );
      const qs = await db.all("SELECT id FROM prelims_questions WHERE subject LIKE ? LIMIT 10", `%${subject}%`);
      if (qs.length) {
        const placeholders = qs.map(() => "(?, ?, ?)").join(", ");
        const params = [];
        qs.forEach((q, idx) => params.push(tRes.lastInsertRowid, q.id, idx + 1));
        await db.run(`INSERT OR IGNORE INTO test_questions (test_id, question_id, q_order) VALUES ${placeholders}`, ...params);
      }
    });
    setFlash(req, "success", `CBT Test '${title}' published!`);
  }
  return res.redirect("/teacher/test-builder");
});

router.get("/current-affairs", teacherRequired, async (req, res) => {
  const articles = await db.all("SELECT * FROM current_affairs_articles ORDER BY published_date DESC, id DESC LIMIT 15");
  res.render("teacher/current_affairs", { articles });
});

router.post("/current-affairs", teacherRequired, async (req, res) => {
  if (await publishCurrentAffairsArticle(req.body || {})) {
    setFlash(req, "success", "Current Affairs article published!");
  }
  return res.redirect("/teacher/current-affairs");
});

module.exports = router;
