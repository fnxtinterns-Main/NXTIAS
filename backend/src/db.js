"use strict";

const path = require("path");
const fs = require("fs");
const { DatabaseSync } = require("node:sqlite");

const DATA_DIR = path.join(__dirname, "..", "data");
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

const DB_PATH = process.env.SQLITE_PATH || path.join(DATA_DIR, "nxtias.sqlite3");
const db = new DatabaseSync(DB_PATH);
db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");

function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      email TEXT DEFAULT '',
      password_hash TEXT NOT NULL,
      full_name TEXT DEFAULT '',
      role TEXT DEFAULT 'student', -- student | faculty | admin
      requested_role TEXT DEFAULT 'student',
      approval_status TEXT DEFAULT 'Approved',
      is_staff INTEGER DEFAULT 0,
      is_active INTEGER DEFAULT 1,
      email_verified INTEGER DEFAULT 0,
      dpdpa_consent INTEGER DEFAULT 0,
      dpdpa_consent_at TEXT,
      phone TEXT DEFAULT '',
      medium TEXT DEFAULT 'English',
      target_year INTEGER DEFAULT 2026,
      optional_subject TEXT DEFAULT '',
      erasure_requested_at TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS faculty (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      name TEXT NOT NULL,
      designation TEXT DEFAULT 'Senior Faculty',
      subjects TEXT DEFAULT 'General Studies',
      experience TEXT DEFAULT '10+ Years',
      bio TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS courses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      title_hi TEXT DEFAULT '',
      stage TEXT DEFAULT 'Foundation',
      mode TEXT DEFAULT 'Online',
      medium TEXT DEFAULT 'English',
      duration TEXT DEFAULT '12 Months',
      fee INTEGER NOT NULL DEFAULT 15000,
      emi_info TEXT DEFAULT '',
      description TEXT DEFAULT '',
      poster TEXT DEFAULT '',
      is_featured INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS course_faculty (
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      faculty_id INTEGER NOT NULL REFERENCES faculty(id) ON DELETE CASCADE,
      PRIMARY KEY (course_id, faculty_id)
    );

    CREATE TABLE IF NOT EXISTS batches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      start_date TEXT NOT NULL,
      timing TEXT DEFAULT '08:00 AM - 10:30 AM IST',
      mode TEXT DEFAULT 'Online',
      seats_total INTEGER DEFAULT 120,
      seats_filled INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS enrollments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      batch_id INTEGER NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
      status TEXT DEFAULT 'Pending', -- Pending | Active | Waitlist | Cancelled
      dpdpa_consent INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      enrollment_id INTEGER NOT NULL REFERENCES enrollments(id) ON DELETE CASCADE,
      razorpay_order_id TEXT UNIQUE NOT NULL,
      razorpay_payment_id TEXT DEFAULT '',
      amount INTEGER NOT NULL,
      discount_amount INTEGER DEFAULT 0,
      coupon_code TEXT DEFAULT '',
      referral_code TEXT DEFAULT '',
      status TEXT DEFAULT 'Created', -- Created | Paid | Failed | Refunded
      invoice_number TEXT UNIQUE NOT NULL,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS refunds (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      payment_id INTEGER UNIQUE NOT NULL REFERENCES payments(id) ON DELETE CASCADE,
      reason TEXT DEFAULT '',
      amount INTEGER NOT NULL,
      status TEXT DEFAULT 'Processed',
      processed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS coupons (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT UNIQUE NOT NULL,
      discount_percent INTEGER NOT NULL DEFAULT 15,
      max_discount INTEGER NOT NULL DEFAULT 5000,
      is_active INTEGER DEFAULT 1,
      expires_at TEXT,
      usage_limit INTEGER DEFAULT 100,
      times_used INTEGER DEFAULT 0,
      per_user_limit INTEGER DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS class_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      batch_id INTEGER NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
      faculty_id INTEGER REFERENCES faculty(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      subject TEXT DEFAULT 'General Studies',
      session_date TEXT NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      mode TEXT DEFAULT 'Live',
      is_live_now INTEGER DEFAULT 0,
      live_url TEXT DEFAULT '',
      notes_url TEXT DEFAULT '',
      notes_file TEXT DEFAULT '',
      reminder_sent INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS recordings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id INTEGER UNIQUE NOT NULL REFERENCES class_sessions(id) ON DELETE CASCADE,
      video_url TEXT DEFAULT '',
      video_file TEXT DEFAULT '',
      duration_minutes INTEGER DEFAULT 120,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS recording_progress (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      recording_id INTEGER NOT NULL REFERENCES recordings(id) ON DELETE CASCADE,
      watched_seconds INTEGER DEFAULT 0,
      completed INTEGER DEFAULT 0,
      updated_at TEXT DEFAULT (datetime('now')),
      UNIQUE (user_id, recording_id)
    );

    CREATE TABLE IF NOT EXISTS attendance (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      session_id INTEGER NOT NULL REFERENCES class_sessions(id) ON DELETE CASCADE,
      status TEXT DEFAULT 'Present',
      marked_at TEXT DEFAULT (datetime('now')),
      UNIQUE (user_id, session_id)
    );

    CREATE TABLE IF NOT EXISTS prelims_questions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      subject TEXT DEFAULT 'General Studies',
      topic TEXT DEFAULT 'Core',
      question TEXT NOT NULL,
      options_json TEXT NOT NULL,
      correct_answer TEXT NOT NULL,
      ai_analysis_json TEXT DEFAULT '{}',
      is_public INTEGER DEFAULT 1,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS tests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER REFERENCES courses(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      subject TEXT DEFAULT 'General Studies',
      duration_minutes INTEGER DEFAULT 30,
      positive_marks REAL DEFAULT 2.0,
      negative_marks REAL DEFAULT 0.66,
      is_published INTEGER DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS test_questions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      test_id INTEGER NOT NULL REFERENCES tests(id) ON DELETE CASCADE,
      question_id INTEGER NOT NULL REFERENCES prelims_questions(id) ON DELETE CASCADE,
      q_order INTEGER DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS test_attempts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      test_id INTEGER NOT NULL REFERENCES tests(id) ON DELETE CASCADE,
      score REAL DEFAULT 0,
      correct_count INTEGER DEFAULT 0,
      wrong_count INTEGER DEFAULT 0,
      unattempted_count INTEGER DEFAULT 0,
      started_at TEXT DEFAULT (datetime('now')),
      submitted_at TEXT
    );

    CREATE TABLE IF NOT EXISTS test_answers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      attempt_id INTEGER NOT NULL REFERENCES test_attempts(id) ON DELETE CASCADE,
      question_id INTEGER NOT NULL REFERENCES prelims_questions(id) ON DELETE CASCADE,
      selected_option TEXT DEFAULT '',
      is_correct INTEGER DEFAULT 0,
      revised INTEGER DEFAULT 0,
      UNIQUE (attempt_id, question_id)
    );

    CREATE TABLE IF NOT EXISTS essay_submissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      topic TEXT NOT NULL,
      paper_type TEXT DEFAULT 'GS-2',
      student_name TEXT DEFAULT 'Civil Services Aspirant',
      word_count INTEGER DEFAULT 0,
      transcription TEXT NOT NULL,
      ai_report_json TEXT DEFAULT '{}',
      mentor_name TEXT DEFAULT '',
      mentor_notes TEXT DEFAULT '',
      answer_file TEXT DEFAULT '',
      checked_pdf TEXT DEFAULT '',
      status TEXT DEFAULT 'Pending',
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS mentor_feedback (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      submission_id INTEGER NOT NULL REFERENCES essay_submissions(id) ON DELETE CASCADE,
      mentor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      comments TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS current_affairs_articles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      category TEXT DEFAULT 'Polity',
      summary TEXT NOT NULL,
      content TEXT NOT NULL,
      published_date TEXT NOT NULL,
      is_published INTEGER DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS article_bookmarks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      article_id INTEGER NOT NULL REFERENCES current_affairs_articles(id) ON DELETE CASCADE,
      created_at TEXT DEFAULT (datetime('now')),
      UNIQUE (user_id, article_id)
    );

    CREATE TABLE IF NOT EXISTS testimonials (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      course TEXT NOT NULL,
      quote TEXT NOT NULL,
      photo TEXT DEFAULT '',
      consent_confirmed INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS demo_bookings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      email TEXT DEFAULT '',
      phone TEXT NOT NULL,
      course_id INTEGER REFERENCES courses(id) ON DELETE SET NULL,
      preferred_mode TEXT DEFAULT 'Online',
      status TEXT DEFAULT 'New',
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS doubts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      question_text TEXT NOT NULL,
      answer_text TEXT DEFAULT '',
      answered_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      status TEXT DEFAULT 'Open',
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      is_read INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      action TEXT NOT NULL,
      target_model TEXT DEFAULT '',
      target_id TEXT DEFAULT '',
      ip_address TEXT DEFAULT '',
      metadata_json TEXT DEFAULT '{}',
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS auth_sessions (
      session_key TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL,
      auth_method TEXT NOT NULL DEFAULT 'password',
      access_jti TEXT NOT NULL,
      refresh_jti TEXT NOT NULL,
      ip_address TEXT DEFAULT '',
      user_agent TEXT DEFAULT '',
      expires_at TEXT NOT NULL,
      revoked INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_auth_sessions_user ON auth_sessions(user_id);

    CREATE TABLE IF NOT EXISTS http_sessions (
      sid TEXT PRIMARY KEY,
      sess_json TEXT NOT NULL,
      expires_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_http_sessions_exp ON http_sessions(expires_at);

    CREATE TABLE IF NOT EXISTS password_resets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT UNIQUE NOT NULL,
      expires_at TEXT NOT NULL,
      used INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_password_resets_user ON password_resets(user_id);
  `);

  for (const colDef of [
    "oauth_provider TEXT DEFAULT ''",
    "oauth_sub TEXT DEFAULT ''",
  ]) {
    try {
      db.exec(`ALTER TABLE users ADD COLUMN ${colDef};`);
    } catch (_) {}
  }

  try {
    db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_unique ON users(lower(email)) WHERE email <> '';");
  } catch (_) {}
}

initSchema();

module.exports = { db, initSchema };
