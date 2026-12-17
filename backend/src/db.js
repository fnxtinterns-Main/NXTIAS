"use strict";

const path = require("path");
const fs = require("fs");
const { AsyncLocalStorage } = require("async_hooks");
const mysql = require("mysql2/promise");

const MYSQL_URL =
  process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith("mysql")
    ? process.env.DATABASE_URL
    : "";
const USE_MYSQL = Boolean(MYSQL_URL || process.env.MYSQL_HOST);

function normalizeParams(args) {
  if (args.length === 1 && Array.isArray(args[0])) return args[0];
  return args;
}

function translateSqlForMySQL(sql) {
  return String(sql)
    .replace(/\bINSERT\s+OR\s+IGNORE\s+INTO\b/gi, "INSERT IGNORE INTO")
    .replace(/datetime\('now'\)/gi, "UTC_TIMESTAMP()")
    .replace(/ON\s+CONFLICT\s*\([^)]+\)\s*DO\s+UPDATE\s+SET/gi, "ON DUPLICATE KEY UPDATE")
    .replace(/excluded\.([a-zA-Z0-9_]+)/g, "VALUES($1)")
    .replace(/\bMAX\s*\(\s*([^,()]+)\s*,\s*([^)]+)\s*\)/gi, "GREATEST($1, $2)");
}

let sqliteDb = null;
let mysqlPool = null;

if (USE_MYSQL) {
  const mysqlSsl =
    process.env.MYSQL_SSL === "true"
      ? {
          rejectUnauthorized: process.env.MYSQL_SSL_REJECT_UNAUTHORIZED !== "false",
          ...(process.env.MYSQL_SSL_CA ? { ca: process.env.MYSQL_SSL_CA } : {}),
        }
      : undefined;
  if (MYSQL_URL) {
    mysqlPool = mysql.createPool({ uri: MYSQL_URL, multipleStatements: false, ...(mysqlSsl ? { ssl: mysqlSsl } : {}) });
  } else {
    mysqlPool = mysql.createPool({
      host: process.env.MYSQL_HOST,
      port: Number(process.env.MYSQL_PORT || 3306),
      user: process.env.MYSQL_USER,
      password: process.env.MYSQL_PASSWORD || "",
      database: process.env.MYSQL_DATABASE,
      waitForConnections: true,
      connectionLimit: 10,
      ssl: mysqlSsl,
      multipleStatements: false,
    });
  }
} else {
  const { DatabaseSync } = require("node:sqlite");
  const DATA_DIR = path.join(__dirname, "..", "data");
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  const DB_PATH = process.env.SQLITE_PATH || path.join(DATA_DIR, "nxtias.sqlite3");
  sqliteDb = new DatabaseSync(DB_PATH);
  sqliteDb.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
}

const _txStore = new AsyncLocalStorage();
let _sqliteTxQueue = Promise.resolve();
let _sqliteTxActive = false;

const db = {
  isMySQL: USE_MYSQL,

  async get(sql, ...args) {
    const params = normalizeParams(args);
    if (USE_MYSQL) {
      const target = _txStore.getStore()?.conn || mysqlPool;
      const [rows] = await target.query(translateSqlForMySQL(sql), params);
      return rows[0];
    }
    while (!_txStore.getStore() && _sqliteTxActive) {
      await _sqliteTxQueue;
    }
    return sqliteDb.prepare(sql).get(...params);
  },

  async all(sql, ...args) {
    const params = normalizeParams(args);
    if (USE_MYSQL) {
      const target = _txStore.getStore()?.conn || mysqlPool;
      const [rows] = await target.query(translateSqlForMySQL(sql), params);
      return rows;
    }
    while (!_txStore.getStore() && _sqliteTxActive) {
      await _sqliteTxQueue;
    }
    return sqliteDb.prepare(sql).all(...params);
  },

  async run(sql, ...args) {
    const params = normalizeParams(args);
    if (USE_MYSQL) {
      const target = _txStore.getStore()?.conn || mysqlPool;
      const [res] = await target.query(translateSqlForMySQL(sql), params);
      return {
        lastInsertRowid: Number(res.insertId || 0),
        changes: Number(res.affectedRows || 0),
      };
    }
    while (!_txStore.getStore() && _sqliteTxActive) {
      await _sqliteTxQueue;
    }
    const res = sqliteDb.prepare(sql).run(...params);
    return {
      lastInsertRowid: Number(res.lastInsertRowid || 0),
      changes: Number(res.changes || 0),
    };
  },

  async transaction(fn) {
    if (_txStore.getStore()) return fn(db);
    if (USE_MYSQL) {
      const conn = await mysqlPool.getConnection();
      try {
        await conn.beginTransaction();
        const out = await _txStore.run({ conn }, () => fn(db));
        await conn.commit();
        return out;
      } catch (err) {
        try {
          await conn.rollback();
        } catch (_) {}
        throw err;
      } finally {
        conn.release();
      }
    }
    let release;
    const prev = _sqliteTxQueue;
    _sqliteTxQueue = new Promise((r) => {
      release = r;
    });
    await prev;
    _sqliteTxActive = true;
    sqliteDb.exec("BEGIN IMMEDIATE");
    try {
      const out = await _txStore.run({ sqliteTx: true }, () => fn(db));
      sqliteDb.exec("COMMIT");
      return out;
    } catch (err) {
      try {
        sqliteDb.exec("ROLLBACK");
      } catch (_) {}
      throw err;
    } finally {
      _sqliteTxActive = false;
      release();
    }
  },

  async exec(sql) {
    if (USE_MYSQL) {
      const target = _txStore.getStore()?.conn || mysqlPool;
      await target.query(sql);
      return;
    }
    while (!_txStore.getStore() && _sqliteTxActive) {
      await _sqliteTxQueue;
    }
    sqliteDb.exec(sql);
  },

  async close() {
    if (USE_MYSQL && mysqlPool) {
      await mysqlPool.end();
    } else if (sqliteDb && typeof sqliteDb.close === "function") {
      sqliteDb.close();
    }
  },
};

const MYSQL_TABLES = [
  `CREATE TABLE IF NOT EXISTS users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(191) UNIQUE NOT NULL,
    email VARCHAR(255) NULL DEFAULT NULL,
    password_hash TEXT NOT NULL,
    full_name VARCHAR(255) DEFAULT '',
    role VARCHAR(32) DEFAULT 'student',
    requested_role VARCHAR(32) DEFAULT 'student',
    approval_status VARCHAR(32) DEFAULT 'Approved',
    is_staff TINYINT DEFAULT 0,
    is_active TINYINT DEFAULT 1,
    email_verified TINYINT DEFAULT 0,
    dpdpa_consent TINYINT DEFAULT 0,
    dpdpa_consent_at VARCHAR(64) NULL,
    phone VARCHAR(64) DEFAULT '',
    medium VARCHAR(32) DEFAULT 'English',
    target_year INT DEFAULT 2026,
    optional_subject VARCHAR(191) DEFAULT '',
    erasure_requested_at VARCHAR(64) NULL,
    oauth_provider VARCHAR(64) DEFAULT '',
    oauth_sub VARCHAR(255) DEFAULT '',
    totp_secret VARCHAR(128) DEFAULT '',
    totp_enabled TINYINT DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS faculty (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NULL,
    name VARCHAR(255) NOT NULL,
    designation VARCHAR(255) DEFAULT 'Senior Faculty',
    subjects VARCHAR(255) DEFAULT 'General Studies',
    experience VARCHAR(128) DEFAULT '10+ Years',
    bio TEXT,
    CONSTRAINT fk_faculty_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS courses (
    id INT AUTO_INCREMENT PRIMARY KEY,
    slug VARCHAR(191) UNIQUE NOT NULL,
    title VARCHAR(255) NOT NULL,
    title_hi VARCHAR(255) DEFAULT '',
    stage VARCHAR(64) DEFAULT 'Foundation',
    mode VARCHAR(64) DEFAULT 'Online',
    medium VARCHAR(64) DEFAULT 'English',
    duration VARCHAR(64) DEFAULT '12 Months',
    fee INT NOT NULL DEFAULT 15000,
    emi_info VARCHAR(255) DEFAULT '',
    description TEXT,
    poster VARCHAR(512) DEFAULT '',
    is_featured TINYINT DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS course_faculty (
    course_id INT NOT NULL,
    faculty_id INT NOT NULL,
    PRIMARY KEY (course_id, faculty_id),
    CONSTRAINT fk_cf_course FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE,
    CONSTRAINT fk_cf_faculty FOREIGN KEY (faculty_id) REFERENCES faculty(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS batches (
    id INT AUTO_INCREMENT PRIMARY KEY,
    course_id INT NOT NULL,
    name VARCHAR(255) NOT NULL,
    start_date VARCHAR(64) NOT NULL,
    timing VARCHAR(128) DEFAULT '08:00 AM - 10:30 AM IST',
    mode VARCHAR(64) DEFAULT 'Online',
    seats_total INT DEFAULT 120,
    seats_filled INT DEFAULT 0,
    CONSTRAINT fk_batches_course FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS enrollments (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    course_id INT NOT NULL,
    batch_id INT NOT NULL,
    status VARCHAR(32) DEFAULT 'Pending',
    dpdpa_consent TINYINT DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_enr_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_enr_course FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE,
    CONSTRAINT fk_enr_batch FOREIGN KEY (batch_id) REFERENCES batches(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS payments (
    id INT AUTO_INCREMENT PRIMARY KEY,
    enrollment_id INT NOT NULL,
    razorpay_order_id VARCHAR(191) UNIQUE NOT NULL,
    razorpay_payment_id VARCHAR(191) DEFAULT '',
    amount INT NOT NULL,
    discount_amount INT DEFAULT 0,
    coupon_code VARCHAR(64) DEFAULT '',
    referral_code VARCHAR(64) DEFAULT '',
    status VARCHAR(32) DEFAULT 'Created',
    invoice_number VARCHAR(128) UNIQUE NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_pay_enr FOREIGN KEY (enrollment_id) REFERENCES enrollments(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS refunds (
    id INT AUTO_INCREMENT PRIMARY KEY,
    payment_id INT UNIQUE NOT NULL,
    reason TEXT,
    amount INT NOT NULL,
    status VARCHAR(32) DEFAULT 'Processed',
    processed_by INT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_ref_pay FOREIGN KEY (payment_id) REFERENCES payments(id) ON DELETE CASCADE,
    CONSTRAINT fk_ref_user FOREIGN KEY (processed_by) REFERENCES users(id) ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS coupons (
    id INT AUTO_INCREMENT PRIMARY KEY,
    code VARCHAR(64) UNIQUE NOT NULL,
    discount_percent INT NOT NULL DEFAULT 15,
    max_discount INT NOT NULL DEFAULT 5000,
    is_active TINYINT DEFAULT 1,
    expires_at VARCHAR(64) NULL,
    usage_limit INT DEFAULT 100,
    times_used INT DEFAULT 0,
    per_user_limit INT DEFAULT 1
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS class_sessions (
    id INT AUTO_INCREMENT PRIMARY KEY,
    batch_id INT NOT NULL,
    faculty_id INT NULL,
    title VARCHAR(255) NOT NULL,
    subject VARCHAR(128) DEFAULT 'General Studies',
    session_date VARCHAR(64) NOT NULL,
    start_time VARCHAR(64) NOT NULL,
    end_time VARCHAR(64) NOT NULL,
    mode VARCHAR(32) DEFAULT 'Live',
    is_live_now TINYINT DEFAULT 0,
    live_url VARCHAR(512) DEFAULT '',
    notes_url VARCHAR(512) DEFAULT '',
    notes_file VARCHAR(512) DEFAULT '',
    reminder_sent TINYINT DEFAULT 0,
    CONSTRAINT fk_cs_batch FOREIGN KEY (batch_id) REFERENCES batches(id) ON DELETE CASCADE,
    CONSTRAINT fk_cs_fac FOREIGN KEY (faculty_id) REFERENCES faculty(id) ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS recordings (
    id INT AUTO_INCREMENT PRIMARY KEY,
    session_id INT UNIQUE NOT NULL,
    video_url VARCHAR(512) DEFAULT '',
    video_file VARCHAR(512) DEFAULT '',
    duration_minutes INT DEFAULT 120,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_rec_cs FOREIGN KEY (session_id) REFERENCES class_sessions(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS recording_progress (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    recording_id INT NOT NULL,
    watched_seconds INT DEFAULT 0,
    completed TINYINT DEFAULT 0,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_rp_user_rec (user_id, recording_id),
    CONSTRAINT fk_rp_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_rp_rec FOREIGN KEY (recording_id) REFERENCES recordings(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS attendance (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    session_id INT NOT NULL,
    status VARCHAR(32) DEFAULT 'Present',
    marked_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_att_user_sess (user_id, session_id),
    CONSTRAINT fk_att_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_att_sess FOREIGN KEY (session_id) REFERENCES class_sessions(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS prelims_questions (
    id INT AUTO_INCREMENT PRIMARY KEY,
    subject VARCHAR(128) DEFAULT 'General Studies',
    topic VARCHAR(128) DEFAULT 'Core',
    question TEXT NOT NULL,
    options_json TEXT NOT NULL,
    correct_answer VARCHAR(64) NOT NULL,
    ai_analysis_json LONGTEXT,
    is_public TINYINT DEFAULT 1,
    created_by INT NULL,
    CONSTRAINT fk_pq_user FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS tests (
    id INT AUTO_INCREMENT PRIMARY KEY,
    course_id INT NULL,
    title VARCHAR(255) NOT NULL,
    subject VARCHAR(128) DEFAULT 'General Studies',
    duration_minutes INT DEFAULT 30,
    positive_marks DOUBLE DEFAULT 2.0,
    negative_marks DOUBLE DEFAULT 0.66,
    is_published TINYINT DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_tests_course FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS test_questions (
    id INT AUTO_INCREMENT PRIMARY KEY,
    test_id INT NOT NULL,
    question_id INT NOT NULL,
    q_order INT DEFAULT 1,
    UNIQUE KEY uq_tq_test_q (test_id, question_id),
    CONSTRAINT fk_tq_test FOREIGN KEY (test_id) REFERENCES tests(id) ON DELETE CASCADE,
    CONSTRAINT fk_tq_q FOREIGN KEY (question_id) REFERENCES prelims_questions(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS test_attempts (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    test_id INT NOT NULL,
    score DOUBLE DEFAULT 0,
    correct_count INT DEFAULT 0,
    wrong_count INT DEFAULT 0,
    unattempted_count INT DEFAULT 0,
    started_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    submitted_at VARCHAR(64) NULL,
    CONSTRAINT fk_ta_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_ta_test FOREIGN KEY (test_id) REFERENCES tests(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS test_answers (
    id INT AUTO_INCREMENT PRIMARY KEY,
    attempt_id INT NOT NULL,
    question_id INT NOT NULL,
    selected_option VARCHAR(64) DEFAULT '',
    is_correct TINYINT DEFAULT 0,
    revised TINYINT DEFAULT 0,
    UNIQUE KEY uq_tans_att_q (attempt_id, question_id),
    CONSTRAINT fk_tans_att FOREIGN KEY (attempt_id) REFERENCES test_attempts(id) ON DELETE CASCADE,
    CONSTRAINT fk_tans_q FOREIGN KEY (question_id) REFERENCES prelims_questions(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS essay_submissions (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NULL,
    topic VARCHAR(255) NOT NULL,
    paper_type VARCHAR(64) DEFAULT 'GS-2',
    student_name VARCHAR(255) DEFAULT 'Civil Services Aspirant',
    word_count INT DEFAULT 0,
    transcription LONGTEXT NOT NULL,
    ai_report_json LONGTEXT,
    mentor_faculty_id INT NULL,
    mentor_name VARCHAR(255) DEFAULT '',
    mentor_notes TEXT,
    answer_file VARCHAR(512) DEFAULT '',
    checked_pdf VARCHAR(512) DEFAULT '',
    status VARCHAR(32) DEFAULT 'Pending',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_es_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT fk_es_fac FOREIGN KEY (mentor_faculty_id) REFERENCES faculty(id) ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS mentor_feedback (
    id INT AUTO_INCREMENT PRIMARY KEY,
    submission_id INT NOT NULL,
    mentor_id INT NULL,
    comments TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_mf_sub FOREIGN KEY (submission_id) REFERENCES essay_submissions(id) ON DELETE CASCADE,
    CONSTRAINT fk_mf_mentor FOREIGN KEY (mentor_id) REFERENCES users(id) ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS current_affairs_articles (
    id INT AUTO_INCREMENT PRIMARY KEY,
    slug VARCHAR(191) UNIQUE NOT NULL,
    title VARCHAR(255) NOT NULL,
    category VARCHAR(128) DEFAULT 'Polity',
    summary TEXT NOT NULL,
    content LONGTEXT NOT NULL,
    published_date VARCHAR(64) NOT NULL,
    is_published TINYINT DEFAULT 1
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS article_bookmarks (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    article_id INT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_ab_user_art (user_id, article_id),
    CONSTRAINT fk_ab_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_ab_art FOREIGN KEY (article_id) REFERENCES current_affairs_articles(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS testimonials (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    course VARCHAR(255) NOT NULL,
    quote TEXT NOT NULL,
    photo VARCHAR(512) DEFAULT '',
    consent_confirmed TINYINT DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS demo_bookings (
    id INT AUTO_INCREMENT PRIMARY KEY,
    full_name VARCHAR(255) NOT NULL,
    email VARCHAR(255) DEFAULT '',
    phone VARCHAR(64) NOT NULL,
    course_id INT NULL,
    preferred_mode VARCHAR(64) DEFAULT 'Online',
    status VARCHAR(32) DEFAULT 'New',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_db_course FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS doubts (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    course_id INT NOT NULL,
    question_text TEXT NOT NULL,
    answer_text TEXT,
    answered_by INT NULL,
    status VARCHAR(32) DEFAULT 'Open',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_doubts_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_doubts_course FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE,
    CONSTRAINT fk_doubts_ans FOREIGN KEY (answered_by) REFERENCES users(id) ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS notifications (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    title VARCHAR(255) NOT NULL,
    message TEXT NOT NULL,
    is_read TINYINT DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_notif_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS audit_logs (
    id INT AUTO_INCREMENT PRIMARY KEY,
    actor_id INT NULL,
    action VARCHAR(128) NOT NULL,
    target_model VARCHAR(128) DEFAULT '',
    target_id VARCHAR(64) DEFAULT '',
    ip_address VARCHAR(64) DEFAULT '',
    metadata_json TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_audit_actor FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS auth_sessions (
    session_key VARCHAR(128) PRIMARY KEY,
    user_id INT NOT NULL,
    role VARCHAR(32) NOT NULL,
    auth_method VARCHAR(64) NOT NULL DEFAULT 'password',
    access_jti VARCHAR(128) NOT NULL,
    refresh_jti VARCHAR(128) NOT NULL,
    ip_address VARCHAR(64) DEFAULT '',
    user_agent VARCHAR(512) DEFAULT '',
    expires_at VARCHAR(64) NOT NULL,
    revoked TINYINT DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_auth_sessions_user (user_id),
    CONSTRAINT fk_as_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS http_sessions (
    sid VARCHAR(191) PRIMARY KEY,
    sess_json LONGTEXT NOT NULL,
    expires_at BIGINT NOT NULL,
    INDEX idx_http_sessions_exp (expires_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS password_resets (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    token_hash VARCHAR(191) UNIQUE NOT NULL,
    expires_at VARCHAR(64) NOT NULL,
    used TINYINT DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_password_resets_user (user_id),
    CONSTRAINT fk_pr_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS email_otps (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    email VARCHAR(255) NOT NULL,
    otp_hash VARCHAR(191) NOT NULL,
    expires_at VARCHAR(64) NOT NULL,
    last_sent_at VARCHAR(64) NOT NULL,
    attempts INT DEFAULT 0,
    consumed TINYINT DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_email_otps_email (email),
    INDEX idx_email_otps_user (user_id),
    CONSTRAINT fk_eo_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
];

async function initSchema() {
  if (USE_MYSQL) {
    for (const ddl of MYSQL_TABLES) {
      await mysqlPool.query(ddl);
    }
    for (const colDef of [
      "totp_secret VARCHAR(128) DEFAULT ''",
      "totp_enabled TINYINT DEFAULT 0",
    ]) {
      try {
        await mysqlPool.query(`ALTER TABLE users ADD COLUMN ${colDef}`);
      } catch (_) {}
    }
    try {
      await mysqlPool.query("ALTER TABLE users MODIFY COLUMN email VARCHAR(255) NULL DEFAULT NULL");
      await mysqlPool.query("UPDATE users SET email = NULL WHERE email = ''");
    } catch (_) {}
    try {
      await mysqlPool.query("CREATE UNIQUE INDEX idx_users_email_unique ON users(email)");
    } catch (_) {}
    try {
      await mysqlPool.query("ALTER TABLE essay_submissions ADD COLUMN mentor_faculty_id INT NULL");
    } catch (_) {}
    try {
      await mysqlPool.query("CREATE UNIQUE INDEX uq_tq_test_q ON test_questions(test_id, question_id)");
    } catch (_) {}
    return;
  }

  sqliteDb.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      email TEXT DEFAULT '',
      password_hash TEXT NOT NULL,
      full_name TEXT DEFAULT '',
      role TEXT DEFAULT 'student',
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
      status TEXT DEFAULT 'Pending',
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
      status TEXT DEFAULT 'Created',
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
      q_order INTEGER DEFAULT 1,
      UNIQUE (test_id, question_id)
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
      mentor_faculty_id INTEGER REFERENCES faculty(id) ON DELETE SET NULL,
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

    CREATE TABLE IF NOT EXISTS email_otps (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      email TEXT NOT NULL,
      otp_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      last_sent_at TEXT NOT NULL,
      attempts INTEGER DEFAULT 0,
      consumed INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_email_otps_email ON email_otps(lower(email));
    CREATE INDEX IF NOT EXISTS idx_email_otps_user ON email_otps(user_id);
  `);

  for (const colDef of [
    "oauth_provider TEXT DEFAULT ''",
    "oauth_sub TEXT DEFAULT ''",
    "totp_secret TEXT DEFAULT ''",
    "totp_enabled INTEGER DEFAULT 0",
  ]) {
    try {
      sqliteDb.exec(`ALTER TABLE users ADD COLUMN ${colDef};`);
    } catch (_) {}
  }

  try {
    sqliteDb.exec("ALTER TABLE essay_submissions ADD COLUMN mentor_faculty_id INTEGER REFERENCES faculty(id) ON DELETE SET NULL;");
  } catch (_) {}
  try {
    sqliteDb.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_tq_test_q ON test_questions(test_id, question_id);");
  } catch (_) {}
  try {
    sqliteDb.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_unique ON users(lower(email)) WHERE email <> '';");
  } catch (_) {}
}

module.exports = { db, initSchema, translateSqlForMySQL, MYSQL_TABLES };
