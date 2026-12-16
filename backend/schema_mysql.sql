-- NXT IAS MySQL / MariaDB Schema
-- Auto-applied on startup when MYSQL_HOST or DATABASE_URL is set.

CREATE TABLE IF NOT EXISTS users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(191) UNIQUE NOT NULL,
    email VARCHAR(255) DEFAULT '',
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
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS faculty (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NULL,
    name VARCHAR(255) NOT NULL,
    designation VARCHAR(255) DEFAULT 'Senior Faculty',
    subjects VARCHAR(255) DEFAULT 'General Studies',
    experience VARCHAR(128) DEFAULT '10+ Years',
    bio TEXT,
    CONSTRAINT fk_faculty_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS courses (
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
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS course_faculty (
    course_id INT NOT NULL,
    faculty_id INT NOT NULL,
    PRIMARY KEY (course_id, faculty_id),
    CONSTRAINT fk_cf_course FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE,
    CONSTRAINT fk_cf_faculty FOREIGN KEY (faculty_id) REFERENCES faculty(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS batches (
    id INT AUTO_INCREMENT PRIMARY KEY,
    course_id INT NOT NULL,
    name VARCHAR(255) NOT NULL,
    start_date VARCHAR(64) NOT NULL,
    timing VARCHAR(128) DEFAULT '08:00 AM - 10:30 AM IST',
    mode VARCHAR(64) DEFAULT 'Online',
    seats_total INT DEFAULT 120,
    seats_filled INT DEFAULT 0,
    CONSTRAINT fk_batches_course FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS enrollments (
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
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS payments (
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
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS refunds (
    id INT AUTO_INCREMENT PRIMARY KEY,
    payment_id INT UNIQUE NOT NULL,
    reason TEXT,
    amount INT NOT NULL,
    status VARCHAR(32) DEFAULT 'Processed',
    processed_by INT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_ref_pay FOREIGN KEY (payment_id) REFERENCES payments(id) ON DELETE CASCADE,
    CONSTRAINT fk_ref_user FOREIGN KEY (processed_by) REFERENCES users(id) ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS coupons (
    id INT AUTO_INCREMENT PRIMARY KEY,
    code VARCHAR(64) UNIQUE NOT NULL,
    discount_percent INT NOT NULL DEFAULT 15,
    max_discount INT NOT NULL DEFAULT 5000,
    is_active TINYINT DEFAULT 1,
    expires_at VARCHAR(64) NULL,
    usage_limit INT DEFAULT 100,
    times_used INT DEFAULT 0,
    per_user_limit INT DEFAULT 1
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS class_sessions (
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
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS recordings (
    id INT AUTO_INCREMENT PRIMARY KEY,
    session_id INT UNIQUE NOT NULL,
    video_url VARCHAR(512) DEFAULT '',
    video_file VARCHAR(512) DEFAULT '',
    duration_minutes INT DEFAULT 120,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_rec_cs FOREIGN KEY (session_id) REFERENCES class_sessions(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS recording_progress (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    recording_id INT NOT NULL,
    watched_seconds INT DEFAULT 0,
    completed TINYINT DEFAULT 0,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_rp_user_rec (user_id, recording_id),
    CONSTRAINT fk_rp_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_rp_rec FOREIGN KEY (recording_id) REFERENCES recordings(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS attendance (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    session_id INT NOT NULL,
    status VARCHAR(32) DEFAULT 'Present',
    marked_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_att_user_sess (user_id, session_id),
    CONSTRAINT fk_att_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_att_sess FOREIGN KEY (session_id) REFERENCES class_sessions(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS prelims_questions (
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
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tests (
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
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS test_questions (
    id INT AUTO_INCREMENT PRIMARY KEY,
    test_id INT NOT NULL,
    question_id INT NOT NULL,
    q_order INT DEFAULT 1,
    CONSTRAINT fk_tq_test FOREIGN KEY (test_id) REFERENCES tests(id) ON DELETE CASCADE,
    CONSTRAINT fk_tq_q FOREIGN KEY (question_id) REFERENCES prelims_questions(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS test_attempts (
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
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS test_answers (
    id INT AUTO_INCREMENT PRIMARY KEY,
    attempt_id INT NOT NULL,
    question_id INT NOT NULL,
    selected_option VARCHAR(64) DEFAULT '',
    is_correct TINYINT DEFAULT 0,
    revised TINYINT DEFAULT 0,
    UNIQUE KEY uq_tans_att_q (attempt_id, question_id),
    CONSTRAINT fk_tans_att FOREIGN KEY (attempt_id) REFERENCES test_attempts(id) ON DELETE CASCADE,
    CONSTRAINT fk_tans_q FOREIGN KEY (question_id) REFERENCES prelims_questions(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS essay_submissions (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NULL,
    topic VARCHAR(255) NOT NULL,
    paper_type VARCHAR(64) DEFAULT 'GS-2',
    student_name VARCHAR(255) DEFAULT 'Civil Services Aspirant',
    word_count INT DEFAULT 0,
    transcription LONGTEXT NOT NULL,
    ai_report_json LONGTEXT,
    mentor_name VARCHAR(255) DEFAULT '',
    mentor_notes TEXT,
    answer_file VARCHAR(512) DEFAULT '',
    checked_pdf VARCHAR(512) DEFAULT '',
    status VARCHAR(32) DEFAULT 'Pending',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_es_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS mentor_feedback (
    id INT AUTO_INCREMENT PRIMARY KEY,
    submission_id INT NOT NULL,
    mentor_id INT NULL,
    comments TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_mf_sub FOREIGN KEY (submission_id) REFERENCES essay_submissions(id) ON DELETE CASCADE,
    CONSTRAINT fk_mf_mentor FOREIGN KEY (mentor_id) REFERENCES users(id) ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS current_affairs_articles (
    id INT AUTO_INCREMENT PRIMARY KEY,
    slug VARCHAR(191) UNIQUE NOT NULL,
    title VARCHAR(255) NOT NULL,
    category VARCHAR(128) DEFAULT 'Polity',
    summary TEXT NOT NULL,
    content LONGTEXT NOT NULL,
    published_date VARCHAR(64) NOT NULL,
    is_published TINYINT DEFAULT 1
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS article_bookmarks (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    article_id INT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_ab_user_art (user_id, article_id),
    CONSTRAINT fk_ab_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_ab_art FOREIGN KEY (article_id) REFERENCES current_affairs_articles(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS testimonials (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    course VARCHAR(255) NOT NULL,
    quote TEXT NOT NULL,
    photo VARCHAR(512) DEFAULT '',
    consent_confirmed TINYINT DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS demo_bookings (
    id INT AUTO_INCREMENT PRIMARY KEY,
    full_name VARCHAR(255) NOT NULL,
    email VARCHAR(255) DEFAULT '',
    phone VARCHAR(64) NOT NULL,
    course_id INT NULL,
    preferred_mode VARCHAR(64) DEFAULT 'Online',
    status VARCHAR(32) DEFAULT 'New',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_db_course FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS doubts (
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
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS notifications (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    title VARCHAR(255) NOT NULL,
    message TEXT NOT NULL,
    is_read TINYINT DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_notif_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS audit_logs (
    id INT AUTO_INCREMENT PRIMARY KEY,
    actor_id INT NULL,
    action VARCHAR(128) NOT NULL,
    target_model VARCHAR(128) DEFAULT '',
    target_id VARCHAR(64) DEFAULT '',
    ip_address VARCHAR(64) DEFAULT '',
    metadata_json TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_audit_actor FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS auth_sessions (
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
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS http_sessions (
    sid VARCHAR(191) PRIMARY KEY,
    sess_json LONGTEXT NOT NULL,
    expires_at BIGINT NOT NULL,
    INDEX idx_http_sessions_exp (expires_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS password_resets (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    token_hash VARCHAR(191) UNIQUE NOT NULL,
    expires_at VARCHAR(64) NOT NULL,
    used TINYINT DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_password_resets_user (user_id),
    CONSTRAINT fk_pr_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS email_otps (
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
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE UNIQUE INDEX idx_users_email_unique ON users(email);
