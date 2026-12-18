"use strict";

const crypto = require("crypto");
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });

const { db } = require("./db");
const { hashPasswordArgon2 } = require("./auth");

async function seedIfEmpty() {
  const row = await db.get("SELECT COUNT(*) AS cnt FROM users");
  const userCount = Number(row?.cnt || 0);
  if (userCount > 0) return;

  const stuHash = await hashPasswordArgon2(crypto.randomBytes(32).toString("hex"));
  const facHash = await hashPasswordArgon2(crypto.randomBytes(32).toString("hex"));

  let stuRes;
  let facRes;
  try {
    stuRes = await db.run(
      "INSERT INTO users (username, email, password_hash, full_name, role, is_staff, email_verified, dpdpa_consent) VALUES (?, ?, ?, ?, 'student', 0, 1, 1)",
      "aarav_ias",
      "aarav@nxtias.in",
      stuHash,
      "Aarav Sharma"
    );
    facRes = await db.run(
      "INSERT INTO users (username, email, password_hash, full_name, role, is_staff, email_verified, dpdpa_consent) VALUES (?, ?, ?, ?, 'faculty', 0, 1, 1)",
      "faculty_ramanathan",
      "ramanathan@nxtias.in",
      facHash,
      "Dr. V. K. Ramanathan (Faculty)"
    );
  } catch (err) {
    if (/UNIQUE|Duplicate entry|ER_DUP_ENTRY/i.test(err?.message || "")) return;
    throw err;
  }
  const f1 = (
    await db.run(
      "INSERT INTO faculty (user_id, name, designation, subjects, experience, bio) VALUES (?, ?, ?, ?, ?, ?)",
      facRes.lastInsertRowid,
      "Dr. V. K. Ramanathan, IAS (Retd.)",
      "Chief Mentor & Ethics Chair",
      "GS-4 Ethics, Essay, Polity",
      "28+ Years",
      "Former Additional Secretary, Govt. of India; mentored 140+ top-100 rankers."
    )
  ).lastInsertRowid;
  const f2 = (
    await db.run(
      "INSERT INTO faculty (name, designation, subjects, experience, bio) VALUES (?, ?, ?, ?, ?)",
      "Prof. Meenakshi Iyer",
      "Senior Economy & Budget Faculty",
      "GS-3 Economy, Prelims Current Affairs",
      "14+ Years",
      "Specializes in RBI Monetary Policy, Fiscal Federalism, and Economic Survey."
    )
  ).lastInsertRowid;

  const coursesData = [
    ["gs-foundation-2026-27", "GS Foundation Integrated 2026–27", "Foundation", "Hybrid", "English", "14 Months", 115000, "Complete Prelims + Mains + Interview mentorship with daily answer evaluation.", 1],
    ["aiming-ias-challenger", "AIMING IAS – Civil Services Challenger Program", "Foundation", "Online", "English", "12 Months", 150000, "High-intensity challenger program with 200+ workshops, 300+ mock tests, and 90,000+ MCQs.", 1],
    ["csat-complete-batch", "CSAT Complete Preparation Batch", "Prelims", "Online", "Bilingual", "4 Months", 12000, "Quantitative aptitude, comprehension, and reasoning mastery for UPSC CSAT.", 1],
    ["mains-answer-mastery", "Mains Answer Writing & Mentorship", "Mains", "Hybrid", "English", "6 Months", 28000, "Daily GS 1–4 + Essay answer evaluation by Ex-Bureaucrats.", 0],
  ];

  const today = new Date();
  const fmtIst = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(d);
  const nextWeek = fmtIst(new Date(today.getTime() + 7 * 86400000));
  const todayStr = fmtIst(today);

  let firstCourseId = null;
  let firstBatchId = null;

  for (const [slug, title, stage, mode, medium, duration, fee, desc, featured] of coursesData) {
    const cid = (
      await db.run(
        "INSERT INTO courses (slug, title, stage, mode, medium, duration, fee, description, is_featured) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        slug,
        title,
        stage,
        mode,
        medium,
        duration,
        fee,
        desc,
        featured
      )
    ).lastInsertRowid;
    await db.run("INSERT OR IGNORE INTO course_faculty (course_id, faculty_id) VALUES (?, ?)", cid, f1);
    await db.run("INSERT OR IGNORE INTO course_faculty (course_id, faculty_id) VALUES (?, ?)", cid, f2);
    const bid = (
      await db.run(
        "INSERT INTO batches (course_id, name, start_date, timing, mode, seats_total, seats_filled) VALUES (?, ?, ?, ?, ?, ?, ?)",
        cid,
        "Batch 01",
        nextWeek,
        "08:00 AM - 10:30 AM IST",
        mode,
        120,
        18
      )
    ).lastInsertRowid;
    if (!firstCourseId) {
      firstCourseId = cid;
      firstBatchId = bid;
    }
  }

  await db.run(
    "INSERT INTO enrollments (user_id, course_id, batch_id, status, dpdpa_consent) VALUES (?, ?, ?, 'Active', 1)",
    stuRes.lastInsertRowid,
    firstCourseId,
    firstBatchId
  );

  const sessId = (
    await db.run(
      "INSERT INTO class_sessions (batch_id, faculty_id, title, subject, session_date, start_time, end_time, mode) VALUES (?, ?, ?, ?, ?, ?, ?, 'Live')",
      firstBatchId,
      f1,
      "Constitutional Morality & Article 368",
      "Indian Polity",
      todayStr,
      "09:00:00",
      "11:30:00"
    )
  ).lastInsertRowid;
  await db.run("INSERT INTO recordings (session_id, video_url, duration_minutes) VALUES (?, ?, ?)", sessId, "https://vimeo.com/11223344", 90);

  await db.run("INSERT INTO coupons (code, discount_percent, max_discount, is_active) VALUES ('IAS2026', 20, 15000, 1)");

  const q1 = (
    await db.run(
      "INSERT INTO prelims_questions (subject, topic, question, options_json, correct_answer, ai_analysis_json, is_public) VALUES (?, ?, ?, ?, ?, ?, 1)",
      "Indian Polity",
      "Basic Structure",
      "Which Supreme Court judgment propounded the Basic Structure Doctrine of the Indian Constitution?",
      JSON.stringify([
        { key: "A", text: "Golaknath Case (1967)" },
        { key: "B", text: "Kesavananda Bharati Case (1973)" },
        { key: "C", text: "Minerva Mills Case (1980)" },
        { key: "D", text: "Maneka Gandhi Case (1978)" },
      ]),
      "B",
      JSON.stringify({
        coreConcept: "Kesavananda Bharati (1973) held that Parliament cannot alter the Basic Structure under Article 368.",
        standardReference: "M. Laxmikanth — Indian Polity, Ch. 11",
      })
    )
  ).lastInsertRowid;
  const q2 = (
    await db.run(
      "INSERT INTO prelims_questions (subject, topic, question, options_json, correct_answer, ai_analysis_json, is_public) VALUES (?, ?, ?, ?, ?, ?, 1)",
      "Economy",
      "Monetary Policy",
      "Which instrument anchors the overnight Weighted Average Call Rate (WACR) at the floor of the LAF corridor?",
      JSON.stringify([
        { key: "A", text: "Standing Deposit Facility (SDF)" },
        { key: "B", text: "Cash Reserve Ratio (CRR)" },
        { key: "C", text: "Statutory Liquidity Ratio (SLR)" },
        { key: "D", text: "Bank Rate" },
      ]),
      "A",
      JSON.stringify({
        coreConcept: "SDF introduced in April 2022 absorbs liquidity without collateral and forms the LAF floor.",
        standardReference: "RBI Monetary Policy Report",
      })
    )
  ).lastInsertRowid;

  const tid = (
    await db.run("INSERT INTO tests (course_id, title, subject, duration_minutes, is_published) VALUES (?, ?, ?, 30, 1)", firstCourseId, "UPSC Prelims GS Mock Test 01", "General Studies")
  ).lastInsertRowid;
  await db.run("INSERT INTO test_questions (test_id, question_id, q_order) VALUES (?, ?, 1), (?, ?, 2)", tid, q1, tid, q2);

  await db.run(
    "INSERT INTO current_affairs_articles (slug, title, category, summary, content, published_date, is_published) VALUES (?, ?, ?, ?, ?, ?, 1)",
    "digital-public-infrastructure-g20",
    "Digital Public Infrastructure (DPI) & Global South",
    "Economy & Governance",
    "India Stack (Aadhaar, UPI, DigiLocker) recognized as a global benchmark for inclusive service delivery.",
    "UPSC Prelims & Mains Relevance: Focus on statutory frameworks, ONDC, Account Aggregator, and financial inclusion.",
    todayStr
  );
  await db.run(
    "INSERT INTO current_affairs_articles (slug, title, category, summary, content, published_date, is_published) VALUES (?, ?, ?, ?, ?, ?, 1)",
    "basic-structure-doctrine-review",
    "Constitutional Morality & Basic Structure Doctrine",
    "Indian Polity",
    "Key takeaways from landmark Supreme Court constitutional bench rulings on Article 368.",
    "UPSC Mains GS-2 Relevance: Judicial review, separation of powers, and constitutionalism.",
    todayStr
  );

  await db.run(
    "INSERT INTO testimonials (name, course, quote, consent_confirmed) VALUES (?, ?, ?, 1)",
    "Ananya Sharma (AIR 42)",
    "GS Foundation Integrated",
    "The daily Mains rubric and Ex-Bureaucrat feedback transformed my GS-4 and Essay scores."
  );
}

async function bootstrapAdmin() {
  let initialPassword = process.env.ADMIN_INITIAL_PASSWORD || "";
  delete process.env.ADMIN_INITIAL_PASSWORD;

  try {
    const adminExists = await db.get("SELECT 1 FROM users WHERE lower(role) = 'admin' OR is_staff = 1 LIMIT 1");
    if (adminExists) return false;

    const adminId = (process.env.ADMIN_ID || "").trim();
    const adminEmail = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
    const username = adminId || adminEmail;
    const email = adminEmail || (adminId.includes("@") ? adminId.toLowerCase() : "");
    if (!username || !initialPassword) {
      throw new Error("ADMIN_EMAIL or ADMIN_ID and ADMIN_INITIAL_PASSWORD are required to initialize the first Admin.");
    }
    if (initialPassword.length < 12) {
      throw new Error("ADMIN_INITIAL_PASSWORD must contain at least 12 characters.");
    }

    const identifierExists = await db.get(
      "SELECT 1 FROM users WHERE lower(username) = lower(?) OR (? <> '' AND lower(email) = lower(?))",
      username,
      email,
      email
    );
    if (identifierExists) {
      throw new Error("The configured Admin identifier already belongs to a non-Admin account.");
    }

    const passwordHash = await hashPasswordArgon2(initialPassword);
    initialPassword = "";
    try {
      await db.run(
        "INSERT INTO users (username, email, password_hash, full_name, role, is_staff, email_verified, dpdpa_consent) VALUES (?, ?, ?, 'NXT IAS Admin', 'admin', 1, 1, 1)",
        username,
        email || (db.isMySQL ? null : ""),
        passwordHash
      );
      return true;
    } catch (err) {
      if (/UNIQUE|Duplicate entry|ER_DUP_ENTRY/i.test(err?.message || "")) return false;
      throw err;
    }
  } finally {
    initialPassword = "";
    delete process.env.ADMIN_INITIAL_PASSWORD;
  }
}

if (require.main === module) {
  const { initSchema } = require("./db");
  initSchema()
    .then(() => seedIfEmpty())
    .then(() => bootstrapAdmin())
    .then(() => {
      console.log("NXT IAS Node database seeded.");
      process.exit(0);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}

module.exports = { seedIfEmpty, bootstrapAdmin };
