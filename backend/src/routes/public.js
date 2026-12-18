"use strict";

const crypto = require("crypto");
const express = require("express");
const { db } = require("../db");
const {
  ALLOWED_IMAGE_EXT,
  ALLOWED_DOC_EXT,
  cacheDel,
  cacheGet,
  cacheSet,
  cleanStr,
  createDiskUpload,
  getClientIp,
  getDeckUrl,
  isRateLimited,
  logAudit,
  safeJsonParse,
  safeRedirectTarget,
  serveProtectedMedia,
  setFlash,
  validateAndSaveUpload,
  verifyMultipartCsrf,
} = require("../security");
const { logger } = require("../logger");
const {
  authenticateIdentifierAsync,
  canResendEmailOtp,
  checkLoginEligibility,
  clearAuthLockout,
  createEmailOtp,
  createEmailVerifyToken,
  getUserRole,
  hashPasswordArgon2,
  isPasswordCompromised,
  issueAuthSession,
  isValidEmail,
  loginRequired,
  normalizeEmail,
  revokeAllUserSessions,
  revokeAuthSession,
  validatePasswordStrength,
  validateRegistrationEmail,
  verifyEmailOtp,
  verifyEmailToken,
  verifyPasswordAsync,
  verifyTotpCode,
} = require("../auth");
const { contactSchema, parseWithSchema, registerSchema, sanitizePlainText, verifyTurnstile } = require("../validation");
const {
  calculateCouponDiscount,
  computeCheckoutTotals,
  evaluateWithGemini,
  finalizePaidEnrollment,
  hasPaidBatchAccess,
  issueAndSendVerificationOtp,
  istDateString,
  sendEmail,
  sendOtpEmail,
  sendWelcomeEmail,
  verifyRazorpaySignature,
} = require("../services");

const router = express.Router();
const upload = createDiskUpload(20);
const _rawAdminLoginPath = (process.env.ADMIN_LOGIN_PATH || "").trim();
const ADMIN_LOGIN_PATH = _rawAdminLoginPath
  ? (_rawAdminLoginPath.startsWith("/") ? _rawAdminLoginPath : `/${_rawAdminLoginPath}`)
  : "";

if (ADMIN_LOGIN_PATH && (!/^\/[A-Za-z0-9][A-Za-z0-9_-]{0,100}$/.test(ADMIN_LOGIN_PATH) || ADMIN_LOGIN_PATH === "/login")) {
  throw new Error("ADMIN_LOGIN_PATH must be a single path segment distinct from /login.");
}

router.get("/lang/toggle", (req, res) => {
  const cur = req.cookies?.nxtias_lang === "hi" ? "hi" : "en";
  const nextLang = cur === "en" ? "hi" : "en";
  res.cookie("nxtias_lang", nextLang, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production" });
  const ref = req.get("Referer") || "/";
  try {
    const u = new URL(ref, `${req.protocol}://${req.get("host")}`);
    const target = u.pathname + u.search;
    if (u.host === req.get("host") && target.startsWith("/") && !target.startsWith("//")) return res.redirect(target);
  } catch {}
  return res.redirect("/");
});

async function attachNextBatches(courses) {
  if (!courses.length) return;
  const ids = courses.map((c) => c.id);
  const rows = await db.all(
    `SELECT * FROM batches WHERE course_id IN (${ids.map(() => "?").join(",")}) ORDER BY start_date ASC, id ASC`,
    ...ids
  );
  const firstByCourse = new Map();
  for (const b of rows) {
    if (!firstByCourse.has(b.course_id)) firstByCourse.set(b.course_id, b);
  }
  for (const c of courses) {
    c.next_batch = firstByCourse.get(c.id) || null;
  }
}

router.get("/", async (req, res) => {
  res.setHeader(
    "Link",
    [
      '</llms.txt>; rel="alternate"; type="text/plain"',
      '</?format=markdown>; rel="alternate"; type="text/markdown"',
      '</sitemap.xml>; rel="sitemap"; type="application/xml"',
    ].join(", ")
  );
  const featuredCourses = await db.all("SELECT * FROM courses WHERE is_featured = 1 ORDER BY id LIMIT 3");
  await attachNextBatches(featuredCourses);
  const testimonials = await db.all("SELECT * FROM testimonials WHERE consent_confirmed = 1 ORDER BY id DESC LIMIT 6");
  const counts = {
    courses: (await db.get("SELECT COUNT(*) AS c FROM courses")).c,
    mentors: (await db.get("SELECT COUNT(*) AS c FROM faculty")).c,
    attempts: 1500 + (await db.get("SELECT COUNT(*) AS c FROM test_attempts")).c,
  };

  const acceptHeader = String(req.headers.accept || "").toLowerCase();
  if (req.query.format === "markdown" || acceptHeader.includes("text/markdown")) {
    const baseUrl = res.locals.baseUrl || `${req.protocol}://${req.get("host")}`;
    const courseMd = featuredCourses
      .map((c) => {
        const feeNum = Number(c.fee || 0);
        const price = feeNum > 0 ? `₹${feeNum.toLocaleString("en-IN")} + 18% GST` : "Free";
        return `- **${c.title}** — ${price} ([Enroll](${baseUrl}/courses/${c.slug}))`;
      })
      .join("\n");
    res.setHeader("Content-Type", "text/markdown; charset=utf-8");
    return res.send(
      [
        "# NXT IAS — Crack IAS — AI Precision Meets Ex-Bureaucrat Mentorship",
        "",
        "India's Premier UPSC CSE Hybrid Academy blending deep AI Pilot intelligence with seasoned Ex-Bureaucrats (Patna & Ranchi + Online).",
        "",
        `- **CBT Attempts Recorded:** ${counts.attempts}`,
        `- **Active UPSC Programs:** ${counts.courses}`,
        `- **Faculty & Mentors:** ${counts.mentors}`,
        "",
        "## Featured UPSC CSE Courses",
        courseMd || "- Explore all batches at /courses",
        "",
        "## 3-Step Learning Method",
        "1. **Concept + Daily Current Affairs** — Structured NCERT + GS classes integrated with daily PIB & editorial briefs.",
        "2. **Prelims CBT & Mistake Bank** — Timed UPSC mocks with All-India Rank, Topper comparison, and Mistake Bank revision.",
        "3. **AI + Ex-IAS Mains Review** — 4-dimension rubric evaluation + checked answer-copy PDF from senior mentors.",
        "",
        "## Expert Guidance & Mentoring",
        "- CSAT | PRELIMS | ESSAYS | GK / GS / CURRENT AFFAIRS | INTERVIEWS",
        "",
        "## Contact",
        `- Email: ${res.locals.company?.email || "info@nxtias.in"}`,
        `- Phone: ${res.locals.company?.phone || "+91 9801506511"}`,
        `- [Courses](${baseUrl}/courses) | [Current Affairs](${baseUrl}/current-affairs) | [Prelims Practice](${baseUrl}/ai-pilot) | [Counselling](${baseUrl}/contact)`,
      ].join("\n")
    );
  }

  const HOME_FAQS = [
    {
      q: "Does NXT IAS offer both Offline (Patna & Ranchi) and Online Live classes?",
      a: "Yes. Batches run in hybrid mode from our Patna & Ranchi centres and live online with full recording playback.",
    },
    {
      q: "What unlocks immediately after I enroll in a batch?",
      a: "Batch enrollment unlocks all Live & Recorded Classes with auto-resume playback, full Daily Current Affairs briefs, complete Prelims CBT Mock Tests, Mistake Bank, and Mains Answer Evaluation.",
    },
    {
      q: "How do Prelims CBT Mock Tests and the Mistake Bank work?",
      a: "Every timed CBT mock test calculates your All-India Rank, Topper score, and Subject Accuracy %, while automatically saving incorrect MCQs to your Mistake Bank so you can revise and mark them revised before the exam.",
    },
    {
      q: "How are Mains answer copies evaluated?",
      a: "Submitted answer sheets receive a 4-dimension AI Pilot rubric breakdown along with personalized mentor remarks and an annotated checked PDF uploaded directly to your Student Portal.",
    },
    {
      q: "Are CSAT, Essay writing, and Interview guidance covered?",
      a: "Yes. Our Expert Guidance & Mentoring covers Prelims GS & CSAT, Essay structuring workshops, Daily Current Affairs, and DAF-based Mock Interviews with seasoned ex-bureaucrats.",
    },
    {
      q: "Do I get a GST invoice after payment, and where can I check the refund policy?",
      a: "Yes, a downloadable PDF GST invoice (+18% GST) is generated immediately in your Student Portal under Invoices. You can review full terms anytime on our Refund Policy page in the footer.",
    },
  ];

  const baseGraph = Array.isArray(res.locals.defaultJsonLd?.["@graph"]) ? res.locals.defaultJsonLd["@graph"] : [];
  const baseUrl = res.locals.baseUrl || `${req.protocol}://${req.get("host")}`;
  const pageJsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      ...baseGraph,
      ...featuredCourses.map((c) => ({
        "@type": "Course",
        name: c.title,
        description: c.description || "UPSC CSE Coaching Program at NXT IAS Academy",
        url: `${baseUrl}/courses/${c.slug}`,
        provider: { "@id": `${baseUrl}/#organization` },
      })),
      {
        "@type": "FAQPage",
        mainEntity: HOME_FAQS.map((f) => ({
          "@type": "Question",
          name: f.q,
          acceptedAnswer: { "@type": "Answer", text: f.a },
        })),
      },
    ],
  };

  res.render("public/home", { featuredCourses, testimonials, counts, faqs: HOME_FAQS, pageJsonLd });
});

router.get("/courses", async (req, res) => {
  const stage = cleanStr(req.query.stage);
  const mode = cleanStr(req.query.mode);
  const q = cleanStr(req.query.q);
  let sql = "SELECT * FROM courses WHERE 1=1";
  const params = [];
  if (stage) { sql += " AND stage = ?"; params.push(stage); }
  if (mode) { sql += " AND mode = ?"; params.push(mode); }
  if (q) { sql += " AND (title LIKE ? OR description LIKE ?)"; params.push(`%${q}%`, `%${q}%`); }
  sql += " ORDER BY is_featured DESC, id ASC";
  const courses = await db.all(sql, ...params);
  await attachNextBatches(courses);
  res.render("public/courses", { courses, stage, mode, q });
});

router.get("/courses/:slug", async (req, res) => {
  const course = await db.get("SELECT * FROM courses WHERE slug = ?", req.params.slug);
  if (!course) return res.status(404).render("errors/404");
  const batches = await db.all("SELECT * FROM batches WHERE course_id = ? ORDER BY start_date", course.id);
  const schemaJson = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "Course",
    name: course.title,
    description: course.description,
    provider: { "@type": "Organization", name: "NXT IAS Academy", sameAs: "https://nxtias.in" },
  }).replace(/<\//g, "<\\/");
  res.render("public/course_detail", { course, batches, schemaJson });
});

router.get("/courses/:slug/poster", async (req, res) => {
  const course = await db.get("SELECT poster FROM courses WHERE slug = ?", req.params.slug);
  if (!course || !course.poster) return res.status(404).send("Not found");
  res.setHeader("Cache-Control", "no-cache, must-revalidate");
  return serveProtectedMedia(res, course.poster, false);
});

router.get("/courses/:slug/enroll", loginRequired, async (req, res) => {
  const course = await db.get("SELECT * FROM courses WHERE slug = ?", req.params.slug);
  if (!course) return res.status(404).render("errors/404");
  const batches = await db.all("SELECT * FROM batches WHERE course_id = ? ORDER BY start_date", course.id);
  const couponCode = cleanStr(req.query.coupon);
  const rawBatchId = cleanStr(req.query.batch_id);
  const selectedBatchId = /^\d+$/.test(rawBatchId) ? Number(rawBatchId) : null;
  const { discount, code, msg } = await calculateCouponDiscount(course.fee, couponCode, req.user.id);
  const { gstAmount, finalAmount } = computeCheckoutTotals(course.fee, discount);
  const hasOpenBatch = batches.some((b) => b.seats_total - b.seats_filled > 0);
  res.render("public/enroll", {
    course,
    batches,
    hasOpenBatch,
    selectedBatchId,
    discountAmount: discount,
    appliedCoupon: code,
    couponMsg: msg,
    gstAmount,
    finalAmount,
    razorpayKeyId: (process.env.RAZORPAY_KEY_ID || "").trim(),
  });
});

// shortcut: per-user in-memory checkout mutex for 1 Node process; move to DB/Redis lock if multi-worker
const _userCheckoutLocks = new Set();

router.post("/courses/:slug/enroll/create-order", loginRequired, async (req, res) => {
  const course = await db.get("SELECT * FROM courses WHERE slug = ?", req.params.slug);
  if (!course) return res.status(404).json({ error: "Course not found." });
  const batch = await db.get("SELECT * FROM batches WHERE id = ? AND course_id = ?", Number(req.body.batch_id), course.id);
  if (!batch) return res.status(404).json({ error: "Batch not found." });

  if (!req.user.email_verified) {
    return res.status(403).json({ error: "Please verify your email address before enrolling." });
  }
  if (req.body.dpdpa_consent !== "on") {
    return res.status(400).json({ error: "DPDPA consent is required to enroll." });
  }

  const userLockKey = String(req.user.id);
  if (_userCheckoutLocks.has(userLockKey)) {
    return res.status(409).json({ error: "Enrollment is already being processed." });
  }
  _userCheckoutLocks.add(userLockKey);
  try {
    if (await db.get("SELECT 1 FROM enrollments WHERE user_id = ? AND course_id = ? AND batch_id = ? AND status IN ('Active', 'Waitlist')", req.user.id, course.id, batch.id)) {
      return res.status(400).json({ error: "You are already enrolled in this batch." });
    }
    const freshBatch = await db.get("SELECT seats_filled, seats_total FROM batches WHERE id = ?", batch.id);
    if (!freshBatch || freshBatch.seats_filled >= freshBatch.seats_total) {
      return res.status(400).json({ error: "This batch is full." });
    }

    const couponCode = cleanStr(req.body.coupon_code);
    const referralCode = cleanStr(req.body.referral_code, 40).toUpperCase();
    const { discount, code } =
      course.fee > 0 ? await calculateCouponDiscount(course.fee, couponCode, req.user.id) : { discount: 0, code: "" };
    const { finalAmount } = computeCheckoutTotals(course.fee, discount);
    if (finalAmount === 0) {
      const txRes = await db.transaction(async () => {
        if (await db.get("SELECT 1 FROM enrollments WHERE user_id = ? AND course_id = ? AND batch_id = ? AND status IN ('Active', 'Waitlist')", req.user.id, course.id, batch.id)) {
          return { errStatus: 400, error: "You are already enrolled in this batch." };
        }
        if (code) {
          const couponRow = await db.get("SELECT code, per_user_limit FROM coupons WHERE code = ? AND is_active = 1", code);
          if (!couponRow) return { errStatus: 400, error: "Invalid or expired coupon code." };
          const usedByUser = await db.get(
            "SELECT COUNT(*) AS cnt FROM payments p JOIN enrollments e ON e.id = p.enrollment_id WHERE e.user_id = ? AND p.coupon_code = ? AND p.status = 'Paid'",
            req.user.id,
            code
          );
          if ((usedByUser?.cnt || 0) >= couponRow.per_user_limit) {
            return { errStatus: 400, error: "You have already used this coupon." };
          }
          const cUpd = await db.run("UPDATE coupons SET times_used = times_used + 1 WHERE code = ? AND times_used < usage_limit", code);
          if (!cUpd.changes) {
            return { errStatus: 400, error: "Coupon usage limit reached." };
          }
          cacheDel("active_promo_coupon");
        }
        const seatUpd = await db.run(
          "UPDATE batches SET seats_filled = seats_filled + 1 WHERE id = ? AND seats_filled < seats_total",
          batch.id
        );
        const enrollmentStatus = seatUpd.changes ? "Active" : "Waitlist";
        const enrRes = await db.run(
          "INSERT INTO enrollments (user_id, course_id, batch_id, status, dpdpa_consent) VALUES (?, ?, ?, ?, 1)",
          req.user.id,
          course.id,
          batch.id,
          enrollmentStatus
        );
        if (code || referralCode) {
          const freeInv = `NXTIAS-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
          const freeOrderId = `order_free_${crypto.randomBytes(6).toString("hex")}`;
          await db.run(
            "INSERT INTO payments (enrollment_id, razorpay_order_id, razorpay_payment_id, amount, discount_amount, coupon_code, referral_code, status, invoice_number) VALUES (?, ?, 'free_coupon', 0, ?, ?, ?, 'Paid', ?)",
            enrRes.lastInsertRowid,
            freeOrderId,
            discount,
            code,
            referralCode,
            freeInv
          );
        }
        return { enrId: enrRes.lastInsertRowid, enrollmentStatus };
      });
      if (txRes.error) return res.status(txRes.errStatus).json({ error: txRes.error });
      logAudit(req, "FREE_ENROLLMENT_CREATED", "Enrollment", txRes.enrId, {
        course_id: course.id,
        batch_id: batch.id,
        coupon_code: code || undefined,
        status: txRes.enrollmentStatus,
      });
      return res.json({
        free_enrollment: true,
        enrollment_status: txRes.enrollmentStatus,
        redirect_url: "/student/dashboard",
      });
    }
    const payable = finalAmount;

    const keyId = (process.env.RAZORPAY_KEY_ID || "").trim();
    const keySecret = (process.env.RAZORPAY_KEY_SECRET || "").trim();
    let rzpOrderId = "";
    if (keyId && keySecret) {
      const auth = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
      try {
        const r = await fetch("https://api.razorpay.com/v1/orders", {
          method: "POST",
          headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/json" },
          body: JSON.stringify({ amount: payable * 100, currency: "INR", payment_capture: 1 }),
          signal: AbortSignal.timeout(10000),
        });
        if (!r.ok) return res.status(502).json({ error: "Payment gateway order creation failed." });
        const data = await r.json();
        rzpOrderId = data.id;
      } catch (err) {
        const timedOut = err && (err.name === "TimeoutError" || err.name === "AbortError");
        return res.status(timedOut ? 504 : 502).json({
          error: timedOut
            ? "Payment gateway timed out. Please try again shortly."
            : "Payment gateway order creation failed. Please try again.",
        });
      }
    } else if (process.env.NODE_ENV !== "production") {
      rzpOrderId = `order_dev_${crypto.randomBytes(5).toString("hex")}`;
    } else {
      return res.status(503).json({ error: "Online payment is temporarily unavailable." });
    }

    const payId = await db.transaction(async () => {
      const existingPending = await db.get(
        "SELECT id FROM enrollments WHERE user_id = ? AND course_id = ? AND batch_id = ? AND status = 'Pending' ORDER BY id DESC LIMIT 1",
        req.user.id,
        course.id,
        batch.id
      );
      const enrId = existingPending
        ? existingPending.id
        : (
            await db.run(
              "INSERT INTO enrollments (user_id, course_id, batch_id, status, dpdpa_consent) VALUES (?, ?, ?, 'Pending', 1)",
              req.user.id,
              course.id,
              batch.id
            )
          ).lastInsertRowid;
      // Supersede prior unpaid 'Created' orders for this same batch so old orders cannot replay single-use coupons
      await db.run(
        "UPDATE payments SET status = 'Cancelled' WHERE enrollment_id = ? AND status = 'Created'",
        enrId
      );
      const invNo = `NXTIAS-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
      const payRes = await db.run(
        "INSERT INTO payments (enrollment_id, razorpay_order_id, amount, discount_amount, coupon_code, referral_code, status, invoice_number) VALUES (?, ?, ?, ?, ?, ?, 'Created', ?)",
        enrId,
        rzpOrderId,
        payable,
        discount,
        code,
        referralCode,
        invNo
      );
      return payRes.lastInsertRowid;
    });

    return res.json({ order_id: rzpOrderId, amount: payable * 100, currency: "INR", key_id: keyId, payment_id: payId });
  } finally {
    _userCheckoutLocks.delete(userLockKey);
  }
});

router.post("/courses/:slug/enroll/verify", loginRequired, async (req, res) => {
  const orderId = cleanStr(req.body.razorpay_order_id);
  const paymentId = cleanStr(req.body.razorpay_payment_id);
  const signature = cleanStr(req.body.razorpay_signature);
  const pay = await db.get(
    "SELECT p.* FROM payments p JOIN enrollments e ON e.id = p.enrollment_id WHERE p.razorpay_order_id = ? AND e.user_id = ?",
    orderId,
    req.user.id
  );
  if (!pay) return res.status(404).json({ error: "Payment record not found." });
  if (pay.status === "Refunded" || pay.status === "Cancelled") {
    return res.status(400).json({ error: "This payment order has already been cancelled or refunded." });
  }

  if (!verifyRazorpaySignature(orderId, paymentId, signature)) {
    await db.run("UPDATE payments SET status = 'Failed' WHERE id = ? AND status = 'Created'", pay.id);
    return res.status(400).json({ error: "Invalid payment signature." });
  }
  await finalizePaidEnrollment(pay.id, paymentId);
  const enr = await db.get("SELECT status FROM enrollments WHERE id = ?", pay.enrollment_id);
  return res.json({
    success: true,
    invoice_number: pay.invoice_number,
    payment_id: pay.id,
    enrollment_status: enr.status,
    message: enr.status === "Waitlist" ? "Batch is full; placed on Waitlist." : "Enrollment confirmed!",
  });
});

router.get("/classes", async (req, res) => {
  const hasAccess = await hasPaidBatchAccess(req.user);
  const totalSessions = (await db.get("SELECT COUNT(*) AS cnt FROM class_sessions")).cnt;
  const sessions = hasAccess
    ? await db.all(
        "SELECT s.*, b.name AS batch_name, c.title AS course_title, f.name AS faculty_name FROM class_sessions s JOIN batches b ON b.id = s.batch_id JOIN courses c ON c.id = b.course_id LEFT JOIN faculty f ON f.id = s.faculty_id ORDER BY s.session_date DESC LIMIT 30"
      )
    : [];
  res.render("public/classes", { sessions, hasAccess, totalSessions });
});

const FREE_CA_PREVIEW_COUNT = 2;
async function getFreeCurrentAffairsIds() {
  return new Set(
    (
      await db.all(
        "SELECT id FROM current_affairs_articles WHERE is_published = 1 ORDER BY published_date DESC, id DESC LIMIT ?",
        FREE_CA_PREVIEW_COUNT
      )
    ).map((r) => r.id)
  );
}

router.get("/current-affairs", async (req, res) => {
  const hasAccess = await hasPaidBatchAccess(req.user);
  const category = cleanStr(req.query.category);
  const q = cleanStr(req.query.q);
  const onlyBookmarked = cleanStr(req.query.bookmarked) === "1";
  let bookmarkedIds = new Set();
  if (req.user) {
    for (const r of await db.all("SELECT article_id FROM article_bookmarks WHERE user_id = ?", req.user.id)) {
      bookmarkedIds.add(r.article_id);
    }
  }
  let sql = onlyBookmarked && req.user
    ? "SELECT a.* FROM current_affairs_articles a JOIN article_bookmarks ab ON ab.article_id = a.id AND ab.user_id = ? WHERE a.is_published = 1"
    : "SELECT a.* FROM current_affairs_articles a WHERE a.is_published = 1";
  const params = onlyBookmarked && req.user ? [req.user.id] : [];
  if (category) { sql += " AND lower(a.category) = lower(?)"; params.push(category); }
  if (q) { sql += " AND (a.title LIKE ? OR a.summary LIKE ?)"; params.push(`%${q}%`, `%${q}%`); }
  sql += " ORDER BY a.published_date DESC, a.id DESC LIMIT 25";
  let articles = await db.all(sql, ...params);
  const freeIds = !hasAccess ? await getFreeCurrentAffairsIds() : null;
  articles = articles.map((a) => {
    const isLocked = !hasAccess && !freeIds.has(a.id);
    if (!isLocked) return { ...a, isLocked: false };
    return {
      ...a,
      isLocked: true,
      summary: a.summary ? `${String(a.summary).slice(0, 90)}...` : "",
      content: "",
    };
  });
  const categories = (await db.all("SELECT DISTINCT category FROM current_affairs_articles WHERE is_published = 1 ORDER BY category")).map((r) => r.category);
  res.render("public/current_affairs", { articles, categories, category, q, onlyBookmarked, bookmarkedIds, hasAccess, freeLimit: FREE_CA_PREVIEW_COUNT });
});

router.post("/current-affairs/:id/bookmark", loginRequired, async (req, res) => {
  const artId = Number(req.params.id);
  const article = await db.get("SELECT id FROM current_affairs_articles WHERE id = ? AND is_published = 1", artId);
  if (!article) return res.status(404).send("Not found");
  if (!(await hasPaidBatchAccess(req.user))) {
    const freeIds = await getFreeCurrentAffairsIds();
    if (!freeIds.has(artId)) {
      return res.status(403).send("Active batch enrollment is required to bookmark this article.");
    }
  }
  const existing = await db.get("SELECT id FROM article_bookmarks WHERE user_id = ? AND article_id = ?", req.user.id, artId);
  if (existing) await db.run("DELETE FROM article_bookmarks WHERE id = ?", existing.id);
  else await db.run("INSERT OR IGNORE INTO article_bookmarks (user_id, article_id) VALUES (?, ?)", req.user.id, artId);
  return res.redirect("/current-affairs");
});

router.get("/resources", (req, res) => res.render("public/resources"));

router.get("/ai-pilot", async (req, res) => {
  const hasAccess = await hasPaidBatchAccess(req.user);
  const subject = cleanStr(req.query.subject);
  const totalQuestions = (await db.get("SELECT COUNT(*) AS cnt FROM prelims_questions WHERE is_public = 1")).cnt;
  if (!hasAccess) {
    return res.render("public/ai_pilot", {
      questions: [],
      selectedSubject: subject,
      hasAccess: false,
      totalQuestions,
    });
  }
  let sql = "SELECT * FROM prelims_questions WHERE is_public = 1";
  const params = [];
  if (subject && subject !== "All") { sql += " AND subject LIKE ?"; params.push(`%${subject}%`); }
  sql += " ORDER BY id DESC LIMIT 30";
  const questions = (await db.all(sql, ...params)).map((q) => ({
    ...q,
    options: safeJsonParse(q.options_json, []),
    ai: safeJsonParse(q.ai_analysis_json, {}),
    isLocked: false,
  }));
  res.render("public/ai_pilot", { questions, selectedSubject: subject, hasAccess: true, totalQuestions });
});

async function handleEssaySubmit(req, res, redirectTarget) {
  const istDay = istDateString();
  const istStart = new Date(`${istDay}T00:00:00+05:30`);
  const istEnd = new Date(istStart.getTime() + 86400000);
  const toSqlUtc = (d) => d.toISOString().slice(0, 19).replace("T", " ");
  let answerRel = "";
  if (req.file) {
    const up = await validateAndSaveUpload(req.file, "essays/submissions", new Set([...ALLOWED_IMAGE_EXT, ...ALLOWED_DOC_EXT]), 10);
    if (!up.ok) {
      setFlash(req, "error", up.error);
      return res.redirect(redirectTarget);
    }
    answerRel = up.relPath;
  }
  const topic = cleanStr(req.body?.topic) || "Digital Public Infrastructure & Inclusive Governance";
  const paperType = cleanStr(req.body?.paper_type) || "GS-2";
  const essayText = cleanStr(req.body?.essay_text);
  if (!essayText && !answerRel) {
    setFlash(req, "error", "Please write your answer or upload an answer sheet PDF/image.");
    return res.redirect(redirectTarget);
  }
  const wordCount = essayText ? essayText.split(/\s+/).length : 0;

  const txOut = await db.transaction(async () => {
    const used = (
      await db.get(
        "SELECT COUNT(*) AS cnt FROM essay_submissions WHERE user_id = ? AND created_at >= ? AND created_at < ? AND status != 'Failed'",
        req.user.id,
        toSqlUtc(istStart),
        toSqlUtc(istEnd)
      )
    ).cnt;
    if (used >= 3) return { limitReached: true };
    const assignedFac = await db.get(
      "SELECT f.id, f.name FROM enrollments e JOIN course_faculty cf ON cf.course_id = e.course_id JOIN faculty f ON f.id = cf.faculty_id WHERE e.user_id = ? AND e.status = 'Active' ORDER BY e.id DESC LIMIT 1",
      req.user.id
    );
    const subRes = await db.run(
      "INSERT INTO essay_submissions (user_id, topic, paper_type, student_name, word_count, transcription, mentor_faculty_id, mentor_name, answer_file, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending')",
      req.user.id,
      topic,
      paperType,
      req.user.full_name || req.user.username,
      wordCount,
      essayText || "(Uploaded answer sheet pending review)",
      assignedFac?.id || null,
      assignedFac?.name || "",
      answerRel
    );
    return { limitReached: false, subId: subRes.lastInsertRowid };
  });

  if (txOut.limitReached) {
    if (answerRel) {
      const { removeMediaFile } = require("../security");
      removeMediaFile(answerRel);
    }
    setFlash(req, "error", "Daily limit (3 evaluations/day) reached. Please try again tomorrow.");
    return res.redirect(redirectTarget);
  }

  const subId = txOut.subId;
  setImmediate(async () => {
    try {
      const report = essayText ? await evaluateWithGemini(topic, paperType, essayText) : null;
      if (report) {
        await db.run(
          "UPDATE essay_submissions SET ai_report_json = ?, status = 'Awaiting mentor review' WHERE id = ? AND status = 'Pending'",
          JSON.stringify(report),
          subId
        );
      } else {
        await db.run("UPDATE essay_submissions SET status = 'Awaiting mentor review' WHERE id = ? AND status = 'Pending'", subId);
      }
    } catch (err) {
      logger.error({ errName: err?.name, subId }, "Background Gemini evaluation failed");
      try {
        await db.run("UPDATE essay_submissions SET status = 'Awaiting mentor review' WHERE id = ? AND status = 'Pending'", subId);
      } catch (__) {}
    }
  });
  setFlash(req, "success", "Answer submitted for AI + Mentor evaluation!");
  return res.redirect(redirectTarget);
}

router.get("/human-intervention", loginRequired, async (req, res) => {
  const submissions = await db.all("SELECT * FROM essay_submissions WHERE user_id = ? ORDER BY id DESC LIMIT 8", req.user.id);
  res.render("public/human_intervention", { submissions });
});
router.post("/human-intervention", loginRequired, upload.single("answer_file"), verifyMultipartCsrf, (req, res) =>
  handleEssaySubmit(req, res, "/human-intervention")
);

router.get("/about", async (req, res) => {
  const facultyList = await db.all("SELECT * FROM faculty ORDER BY id");
  res.render("public/about", { facultyList });
});

router.get("/contact", async (req, res) => {
  const courses = await db.all("SELECT id, title FROM courses ORDER BY id");
  res.render("public/contact", { courses });
});
router.post("/contact", async (req, res) => {
  const body = req.body || {};
  if (cleanStr(body.website)) {
    setFlash(req, "success", "Thank you! Our academic counsellor will contact you within 24 hours.");
    return res.redirect("/contact");
  }
  const ip = getClientIp(req);
  if (isRateLimited(`rl:demo:${ip}`, 5, 300)) {
    setFlash(req, "error", "Too many requests from this network. Please try again shortly.");
    return res.redirect("/contact");
  }
  const ts = await verifyTurnstile(body["cf-turnstile-response"], ip);
  if (!ts.ok) {
    setFlash(req, "error", ts.error);
    return res.redirect("/contact");
  }
  const parsedContact = parseWithSchema(contactSchema, body);
  const fullName = sanitizePlainText(cleanStr(body.full_name), 140);
  const phone = cleanStr(body.phone);
  const email = cleanStr(body.email);
  const rawCourseId = cleanStr(body.course_id);
  const courseId = /^\d+$/.test(rawCourseId) ? Number(rawCourseId) : null;
  if (courseId && !(await db.get("SELECT 1 FROM courses WHERE id = ?", courseId))) {
    setFlash(req, "error", "Selected course does not exist.");
    return res.redirect("/contact");
  }
  const mode = sanitizePlainText(cleanStr(body.preferred_mode) || "Online", 30) || "Online";
  if (!parsedContact.ok || fullName.length < 2 || phone.replace(/\D/g, "").length < 10) {
    setFlash(req, "error", parsedContact.error || "Please enter your full name and a valid 10-digit phone number.");
    return res.redirect("/contact");
  }
  await db.run(
    "INSERT INTO demo_bookings (full_name, email, phone, course_id, preferred_mode, status) VALUES (?, ?, ?, ?, ?, 'New')",
    fullName.slice(0, 140),
    email.slice(0, 254),
    phone.slice(0, 20),
    courseId,
    mode.slice(0, 30)
  );
  if (email) {
    sendEmail({
      to: email,
      subject: "NXT IAS Demo & Counselling Booking Confirmed",
      text: `Dear ${fullName},\n\nThank you for booking a UPSC CSE demo & counselling session with NXT IAS.\nPreferred Mode: ${mode}\n`,
    });
  }
  setFlash(req, "success", "Thank you! Our academic counsellor will contact you within 24 hours.");
  return res.redirect("/contact");
});

router.get("/verify-email", async (req, res) => {
  const verified = verifyEmailToken(String(req.query.token || "").trim());
  if (!verified) {
    setFlash(req, "error", "Invalid or expired email verification link.");
    return res.redirect(req.user ? "/deck" : "/login");
  }
  const existing = await db.get(
    "SELECT id, username, email, full_name, requested_role, email_verified FROM users WHERE id = ? AND lower(email) = lower(?)",
    verified.userId,
    verified.email
  );
  if (!existing) {
    setFlash(req, "error", "Verification link no longer matches account email.");
    return res.redirect(req.user ? "/deck" : "/login");
  }
  const wasUnverified = !existing.email_verified;
  await db.run("UPDATE users SET email_verified = 1 WHERE id = ? AND lower(email) = lower(?)", verified.userId, verified.email);
  await db.run("UPDATE email_otps SET consumed = 1 WHERE user_id = ? AND consumed = 0", verified.userId);
  if (wasUnverified) {
    const baseOrigin = res.locals.baseUrl || `${req.protocol}://${req.get("host")}`;
    sendWelcomeEmail({ to: existing.email, name: existing.full_name || existing.username, siteUrl: baseOrigin });
  }
  logAudit(req, "EMAIL_VERIFIED", "User", verified.userId);
  if (existing.requested_role && existing.requested_role !== "student") {
    const label = existing.requested_role === "faculty" ? "Teacher" : "Admin";
    setFlash(req, "success", `Email verified! Your ${label} account is pending Admin approval.`);
  } else {
    setFlash(req, "success", "Email verified! Registration successful — you can now sign in.");
  }
  return res.redirect(req.user ? "/deck" : "/login");
});

router.get("/verify-otp", async (req, res) => {
  const email = normalizeEmail(req.query.email || "");
  const cooldown = email ? await canResendEmailOtp(email) : { ok: true, waitSeconds: 0 };
  return res.render("public/verify_otp", { email, cooldownSeconds: cooldown.waitSeconds || 0 });
});

router.post("/verify-otp", async (req, res) => {
  const email = normalizeEmail(cleanStr(req.body?.email));
  const otp = cleanStr(req.body?.otp);
  const ip = getClientIp(req);
  const cooldown = email ? await canResendEmailOtp(email) : { ok: true, waitSeconds: 0 };
  if (isRateLimited(`rl:otp:${ip}`, 10, 60)) {
    res.locals.flashes = [{ type: "error", text: "Too many verification attempts. Please try again after some time." }];
    return res.status(429).render("public/verify_otp", { email, cooldownSeconds: cooldown.waitSeconds || 0 });
  }
  const result = await verifyEmailOtp(email, otp);
  if (!result.ok) {
    logAudit(req, "EMAIL_OTP_FAILED", "User", "", { email, status: result.status });
    res.locals.flashes = [{ type: "error", text: result.error }];
    return res.status(result.status).render("public/verify_otp", { email, cooldownSeconds: cooldown.waitSeconds || 0 });
  }
  const uRow = await db.get("SELECT id, username, email, full_name, requested_role FROM users WHERE id = ?", result.userId);
  if (uRow) {
    const baseOrigin = res.locals.baseUrl || `${req.protocol}://${req.get("host")}`;
    sendWelcomeEmail({ to: uRow.email, name: uRow.full_name || uRow.username, siteUrl: baseOrigin });
  }
  logAudit(req, "EMAIL_OTP_VERIFIED", "User", result.userId);
  if (uRow && uRow.requested_role && uRow.requested_role !== "student") {
    const label = uRow.requested_role === "faculty" ? "Teacher" : "Admin";
    setFlash(req, "success", `Email verified! Your ${label} account is pending Admin approval.`);
  } else {
    setFlash(req, "success", "Email verified! Registration successful — you can now sign in.");
  }
  return res.redirect("/login");
});

router.post("/resend-otp", async (req, res) => {
  const email = normalizeEmail(req.body.email || "");
  const ip = getClientIp(req);
  if (isRateLimited(`rl:resend_otp:${ip}`, 5, 60)) {
    setFlash(req, "error", "Too many resend requests. Please wait a minute before trying again.");
    return res.redirect(`/verify-otp?email=${encodeURIComponent(email)}`);
  }
  if (!isValidEmail(email)) {
    setFlash(req, "error", "Please enter a valid email address.");
    return res.redirect("/verify-otp");
  }
  const cooldown = await canResendEmailOtp(email);
  if (!cooldown.ok) {
    setFlash(req, "error", "Please wait before requesting a new OTP.");
    return res.redirect(`/verify-otp?email=${encodeURIComponent(email)}`);
  }
  const uRow = await db.get(
    "SELECT id, username, email, full_name, email_verified FROM users WHERE lower(email) = lower(?)",
    email
  );
  if (uRow && !uRow.email_verified) {
    await issueAndSendVerificationOtp(uRow, req, res);
    logAudit(req, "EMAIL_OTP_RESENT", "User", uRow.id);
  }
  setFlash(req, "info", "If this email is registered and unverified, a new 6-digit OTP has been sent (valid for 5 minutes).");
  return res.redirect(`/verify-otp?email=${encodeURIComponent(email)}`);
});

router.post("/verify-otp/change-email", async (req, res) => {
  const currentEmail = normalizeEmail(req.body.current_email || "");
  const password = String(req.body.password || "");
  const ip = getClientIp(req);
  if (isRateLimited(`rl:change_email:${ip}`, 5, 60)) {
    setFlash(req, "error", "Too many requests. Please try again after some time.");
    return res.redirect(`/verify-otp?email=${encodeURIComponent(currentEmail)}`);
  }
  const emailCheck = validateRegistrationEmail(req.body.new_email || "");
  if (!emailCheck.ok) {
    setFlash(req, "error", emailCheck.error);
    return res.redirect(`/verify-otp?email=${encodeURIComponent(currentEmail)}`);
  }
  const newEmail = emailCheck.email;
  const uRow = await db.get(
    "SELECT id, username, email, full_name, password_hash, email_verified FROM users WHERE lower(email) = lower(?) AND is_active = 1",
    currentEmail
  );
  if (!uRow || uRow.email_verified) {
    setFlash(req, "error", "Invalid current email, password, or account is already verified.");
    return res.redirect(`/verify-otp?email=${encodeURIComponent(currentEmail)}`);
  }
  if (newEmail === normalizeEmail(uRow.email)) {
    const cd = await canResendEmailOtp(currentEmail);
    if (!cd.ok) {
      setFlash(req, "error", `Please wait ${cd.waitSeconds}s before requesting another OTP.`);
      return res.redirect(`/verify-otp?email=${encodeURIComponent(currentEmail)}`);
    }
  }
  const lockId = `u:${uRow.id}`;
  const lockKey = `auth_lock:${lockId}`;
  const failKey = `auth_fail:${lockId}`;
  const ipLockKey = ip ? `auth_lock:${ip}:${lockId}` : "";
  const ipFailKey = ip ? `auth_fail:${ip}:${lockId}` : "";
  if ((ipLockKey && cacheGet(ipLockKey)) || cacheGet(lockKey)) {
    setFlash(req, "error", "Too many failed attempts. Please try again after some time.");
    return res.redirect(`/verify-otp?email=${encodeURIComponent(currentEmail)}`);
  }
  if (!(await verifyPasswordAsync(password, uRow.password_hash))) {
    const fails = (cacheGet(failKey) || 0) + 1;
    cacheSet(failKey, fails, 900);
    if (fails >= 10) cacheSet(lockKey, true, 900);
    if (ipFailKey) {
      const ipFails = (cacheGet(ipFailKey) || 0) + 1;
      cacheSet(ipFailKey, ipFails, 900);
      if (ipFails >= 5) cacheSet(ipLockKey, true, 900);
    }
    setFlash(req, "error", "Invalid current email, password, or account is already verified.");
    return res.redirect(`/verify-otp?email=${encodeURIComponent(currentEmail)}`);
  }
  clearAuthLockout([lockId, uRow.username, uRow.email], ip);
  const txRes = await db.transaction(async () => {
    const fresh = await db.get("SELECT email_verified FROM users WHERE id = ? AND is_active = 1", uRow.id);
    if (!fresh || fresh.email_verified) return { alreadyVerified: true };
    if (newEmail !== normalizeEmail(uRow.email)) {
      const dup = await db.get("SELECT 1 FROM users WHERE lower(email) = lower(?) AND id <> ?", newEmail, uRow.id);
      if (dup) return { dup: true };
      const upd = await db.run("UPDATE users SET email = ? WHERE id = ? AND email_verified = 0", newEmail, uRow.id);
      if (!upd.changes) return { alreadyVerified: true };
    }
    const { otpCode } = await createEmailOtp(uRow.id, newEmail);
    return { dup: false, otpCode };
  });
  if (txRes.alreadyVerified) {
    setFlash(req, "info", "Your email is already verified. Please sign in.");
    return res.redirect("/login");
  }
  if (txRes.dup) {
    setFlash(req, "error", "Unable to update email address. Please use a different valid email.");
    return res.redirect(`/verify-otp?email=${encodeURIComponent(currentEmail)}`);
  }
  const updatedUser = { ...uRow, email: newEmail };
  const baseOrigin = res.locals.baseUrl || `${req.protocol}://${req.get("host")}`;
  const verifyUrl = `${baseOrigin}/verify-email?token=${encodeURIComponent(createEmailVerifyToken(updatedUser))}`;
  const sent = await sendOtpEmail({ to: newEmail, name: uRow.full_name || uRow.username, otpCode: txRes.otpCode, verifyUrl });
  logAudit(req, "REGISTRATION_EMAIL_UPDATED", "User", uRow.id);
  setFlash(
    req,
    sent ? "success" : "warning",
    sent
      ? `Email updated to ${newEmail}. A fresh 6-digit OTP has been sent.`
      : `Email updated to ${newEmail}, but OTP delivery failed. Click Resend OTP shortly.`
  );
  return res.redirect(`/verify-otp?email=${encodeURIComponent(newEmail)}`);
});

router.get("/deck", (req, res) => {
  if (!req.user || !req.authSession) return res.redirect("/login");
  return res.redirect(getDeckUrl(getUserRole(req.user)));
});

function renderLoginPage(req, res, adminLoginOnly = false) {
  if (req.user && req.authSession) {
    const role = getUserRole(req.user);
    if (adminLoginOnly && role !== "admin") return res.status(404).render("errors/404");
    return res.redirect(safeRedirectTarget(role, (req.query.next || "").trim()));
  }
  if (adminLoginOnly) res.setHeader("X-Robots-Tag", "noindex, nofollow");
  const oauthGoogleEnabled =
    !adminLoginOnly && Boolean((process.env.GOOGLE_CLIENT_ID || "").trim() && (process.env.GOOGLE_CLIENT_SECRET || "").trim());
  return res.render("public/login", {
    nextUrl: req.query.next || "",
    oauthGoogleEnabled,
    adminLoginOnly,
    loginAction: adminLoginOnly ? ADMIN_LOGIN_PATH : "/login",
  });
}

async function handleLogin(req, res, adminLoginOnly = false) {
  if (adminLoginOnly) {
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
    if ((cleanStr(req.body?.action) || "login") !== "login") return res.sendStatus(404);
  }
  const action = cleanStr(req.body?.action) || "login";
  const oauthGoogleEnabled = Boolean((process.env.GOOGLE_CLIENT_ID || "").trim() && (process.env.GOOGLE_CLIENT_SECRET || "").trim());

  let user = null;
  let authMethod = "password";
  if (action === "register") {
    if (String(req.body.website || "").trim()) {
      return res.status(400).send("Invalid submission.");
    }
    const ip = getClientIp(req);
    const tsReg = await verifyTurnstile(req.body["cf-turnstile-response"], ip);
    if (!tsReg.ok) {
      setFlash(req, "error", tsReg.error);
      return res.redirect("/login");
    }
    if (isRateLimited(`rl:reg:${ip}`, 2, 60)) {
      res.locals.flashes = [{ type: "error", text: "Please login after some time. Maximum 2 registration attempts per minute allowed." }];
      return res.status(429).render("public/login", {
        nextUrl: req.body.next || "",
        oauthGoogleEnabled,
        adminLoginOnly,
        loginAction: "/login",
      });
    }
    const username = cleanStr(req.body?.username);
    const emailCheck = validateRegistrationEmail(cleanStr(req.body?.email));
    const email = emailCheck.email;
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    const fullName = sanitizePlainText(cleanStr(req.body?.full_name), 120);
    const rawRole = cleanStr(req.body?.requested_role).toLowerCase();
    if (!emailCheck.ok) {
      setFlash(req, "error", emailCheck.error);
      return res.redirect("/login");
    }
    if (!fullName || !username || !email || !rawRole || password.length < 8 || req.body.dpdpa_consent !== "on") {
      setFlash(req, "error", "All fields, 8+ char password, and DPDPA consent are required.");
      return res.redirect("/login");
    }
    const regCheck = parseWithSchema(registerSchema, { full_name: fullName, username, email, password, requested_role: ["student", "faculty", "admin"].includes(rawRole) ? rawRole : "student" });
    if (!regCheck.ok) {
      setFlash(req, "error", regCheck.error);
      return res.redirect("/login");
    }
    const pwCheck = validatePasswordStrength(password, 8);
    if (!pwCheck.ok || (await isPasswordCompromised(password))) {
      setFlash(req, "error", pwCheck.error || "This password has appeared in a known data breach. Please choose a different password.");
      return res.redirect("/login");
    }
    if (await db.get("SELECT 1 FROM users WHERE lower(username) = lower(?)", username)) {
      setFlash(req, "error", "This username is already taken. Please choose another.");
      return res.redirect("/login");
    }
    if (await db.get("SELECT 1 FROM users WHERE lower(email) = lower(?)", email)) {
      setFlash(req, "error", "This email address is already registered. Please sign in or reset your password.");
      return res.redirect("/login");
    }
    const reqRole = ["student", "faculty", "admin"].includes(rawRole) ? rawRole : "student";
    const argonHash = await hashPasswordArgon2(password);
    let r;
    try {
      r = await db.run(
        "INSERT INTO users (username, email, password_hash, full_name, role, requested_role, approval_status, dpdpa_consent, dpdpa_consent_at, email_verified) VALUES (?, ?, ?, ?, 'student', ?, ?, 1, ?, 0)",
        username,
        email,
        argonHash,
        fullName,
        reqRole,
        reqRole === "student" ? "Approved" : "Pending",
        new Date().toISOString()
      );
    } catch (_) {
      setFlash(req, "error", "This username or email address is already registered.");
      return res.redirect("/login");
    }
    user = await db.get(
      "SELECT id, username, email, full_name, role, requested_role, approval_status, is_staff, is_active, email_verified FROM users WHERE id = ?",
      r.lastInsertRowid
    );
    const { sent: otpSent } = await issueAndSendVerificationOtp(user, req, res);
    if (!otpSent && (process.env.SMTP_HOST || process.env.RESEND_API_KEY)) {
      logAudit(req, "EMAIL_OTP_DELIVERY_FAILED", "User", user.id);
      setFlash(req, "warning", "Account created, but we could not deliver the OTP email right now. Please click Resend OTP in 60 seconds.");
    } else {
      setFlash(req, "info", "Verification OTP & link sent to your email. Enter the 6-digit OTP below (valid for 5 minutes) to activate your account.");
    }
    logAudit(req, "USER_REGISTERED_UNVERIFIED", "User", user.id, { requested_role: reqRole });
    return res.redirect(`/verify-otp?email=${encodeURIComponent(user.email)}`);
  } else {
    const ip = getClientIp(req);
    const tsLogin = await verifyTurnstile(req.body["cf-turnstile-response"], ip);
    if (!tsLogin.ok) {
      setFlash(req, "error", tsLogin.error);
      return res.redirect(adminLoginOnly ? ADMIN_LOGIN_PATH : "/login");
    }
    const identifier = typeof req.body.username === "string" ? req.body.username.trim() : "";
    const password = typeof req.body.password === "string" ? req.body.password : "";
    const renderLoginErr = (status, msg) => {
      res.locals.flashes = [{ type: "error", text: msg }];
      return res.status(status).render("public/login", {
        nextUrl: req.body.next || "",
        oauthGoogleEnabled,
        adminLoginOnly,
        loginAction: adminLoginOnly ? ADMIN_LOGIN_PATH : "/login",
      });
    };
    if (!identifier) {
      return renderLoginErr(200, "Please enter your email or username.");
    }
    if (identifier.includes("@") && !isValidEmail(identifier)) {
      return renderLoginErr(400, "Please enter a valid email address.");
    }
    const ipLimit = adminLoginOnly ? 25 : 2;
    const userLimit = adminLoginOnly ? 8 : 2;
    if (isRateLimited(`rl:login_ip:${ip}`, ipLimit, 60) || isRateLimited(`rl:login_u:${identifier.toLowerCase()}`, userLimit, 60)) {
      return renderLoginErr(429, "Please login after some time.");
    }
    const authRes = await authenticateIdentifierAsync(identifier, password, ip);
    if (!authRes.user) {
      return renderLoginErr(authRes.locked ? 429 : 200, "Invalid credentials or account temporarily locked.");
    }
    const elig = checkLoginEligibility(authRes.user);
    if (!elig.ok) {
      return renderLoginErr(elig.status, elig.error);
    }
    if (ADMIN_LOGIN_PATH && !adminLoginOnly && getUserRole(authRes.user) === "admin") {
      return renderLoginErr(200, "Invalid credentials or account temporarily locked.");
    }
    cacheDel(`rl:login_u:${identifier.toLowerCase()}`);
    user = authRes.user;
  }

  if (adminLoginOnly && getUserRole(user) !== "admin") {
    res.locals.flashes = [{ type: "error", text: "Invalid credentials or account temporarily locked." }];
    return res.status(200).render("public/login", {
      nextUrl: cleanStr(req.body?.next),
      oauthGoogleEnabled: false,
      adminLoginOnly: true,
      loginAction: ADMIN_LOGIN_PATH,
    });
  }

  if (!user) {
    setFlash(req, "error", "User account not found.");
    return res.redirect("/login");
  }
  if (getUserRole(user) === "admin" && user.totp_enabled) {
    if (req.session) {
      req.session.pending2faUserId = user.id;
      req.session.pending2faNext = (req.query.next || req.body.next || "").trim();
      return req.session.save(() => res.redirect("/admin-2fa"));
    }
    return res.redirect("/admin-2fa");
  }
  const bundle = await issueAuthSession(req, res, user, authMethod);
  return res.redirect(safeRedirectTarget(bundle.role, (req.query.next || req.body.next || "").trim()));
}

router.get("/admin-2fa", (req, res) => {
  if (!req.session?.pending2faUserId) return res.redirect("/login");
  return res.render("public/admin_2fa");
});

router.post("/admin-2fa", async (req, res) => {
  const uid = Number(req.session?.pending2faUserId || 0);
  if (!uid) return res.redirect("/login");
  const ip = getClientIp(req);
  if (isRateLimited(`rl:2fa:${ip}`, 5, 60)) {
    res.locals.flashes = [{ type: "error", text: "Too many 2FA attempts. Please wait a minute." }];
    return res.status(429).render("public/admin_2fa");
  }
  const row = await db.get("SELECT * FROM users WHERE id = ? AND is_active = 1", uid);
  if (!row || !row.totp_enabled || !verifyTotpCode(req.body.totp_code, row.totp_secret)) {
    const fails = Number(req.session?.pending2faFails || 0) + 1;
    if (req.session) req.session.pending2faFails = fails;
    if (fails >= 5 && req.session) {
      delete req.session.pending2faUserId;
      delete req.session.pending2faNext;
      delete req.session.pending2faFails;
      logAudit(req, "ADMIN_2FA_LOCKED", "User", uid, { fails });
      setFlash(req, "error", "Too many failed 2FA attempts. Please sign in again.");
      return req.session.save(() => res.redirect("/login"));
    }
    logAudit(req, "ADMIN_2FA_FAILED", "User", uid, { fails });
    res.locals.flashes = [{ type: "error", text: "Invalid 6-digit authenticator code." }];
    return res.status(401).render("public/admin_2fa");
  }
  const nextUrl = req.session.pending2faNext || "";
  delete req.session.pending2faUserId;
  delete req.session.pending2faNext;
  delete req.session.pending2faFails;
  const bundle = await issueAuthSession(req, res, row, "password_2fa");
  const target = safeRedirectTarget(bundle.role, nextUrl);
  return req.session ? req.session.save(() => res.redirect(target)) : res.redirect(target);
});

router.get("/login", (req, res) => renderLoginPage(req, res));
router.post("/login", (req, res) => handleLogin(req, res));
if (ADMIN_LOGIN_PATH) {
  router.get(ADMIN_LOGIN_PATH, (req, res) => renderLoginPage(req, res, true));
  router.post(ADMIN_LOGIN_PATH, (req, res) => handleLogin(req, res, true));
}

function getOAuthRedirectUri(req, res) {
  const envRedirect = (process.env.GOOGLE_REDIRECT_URI || "").trim();
  const envCanonical = (process.env.CANONICAL_SITE_URL || "").trim().replace(/\/+$/, "");
  if (process.env.NODE_ENV === "production" && !envRedirect && !envCanonical) return "";
  const baseOrigin = envCanonical || res.locals.baseUrl || `${req.protocol}://${req.get("host")}`;
  return envRedirect || `${baseOrigin}/auth/oauth/google/callback`;
}

router.get("/auth/oauth/google", (req, res) => {
  const clientId = (process.env.GOOGLE_CLIENT_ID || "").trim();
  const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || "").trim();
  if (!clientId || !clientSecret) {
    setFlash(req, "error", "Google OAuth 2.0 is not configured on this server yet.");
    return res.redirect("/login");
  }
  const state = crypto.randomBytes(24).toString("hex");
  req.session.oauthState = state;
  req.session.oauthNext = (req.query.next || "").trim();
  const redirectUri = getOAuthRedirectUri(req, res);
  if (!redirectUri) {
    setFlash(req, "error", "Google OAuth 2.0 callback URL is not configured on this server.");
    return res.redirect("/login");
  }
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state,
    access_type: "offline",
    prompt: "select_account",
  });
  const targetUrl = `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  return req.session.save(() => res.redirect(targetUrl));
});

function flashRedirect(req, res, target, type, text) {
  setFlash(req, type, text);
  if (req.session) return req.session.save(() => res.redirect(302, target));
  return res.redirect(302, target);
}

router.get("/auth/oauth/google/callback", async (req, res) => {
  const clientId = (process.env.GOOGLE_CLIENT_ID || "").trim();
  const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || "").trim();
  if (!clientId || !clientSecret) {
    return flashRedirect(req, res, "/login", "error", "Google OAuth 2.0 is not configured.");
  }
  const state = cleanStr(req.query.state);
  const expectedState = req.session?.oauthState || "";
  const nextUrl = req.session?.oauthNext || "";
  if (req.session) {
    req.session.oauthState = null;
    req.session.oauthNext = null;
  }
  if (!state || !expectedState || state !== expectedState) {
    return res.status(403).send("OAuth 2.0 state verification failed.");
  }
  const code = cleanStr(req.query.code);
  if (!code) {
    return flashRedirect(req, res, "/login", "error", "OAuth 2.0 authorization cancelled or missing code.");
  }
  try {
    const redirectUri = getOAuthRedirectUri(req, res);
    if (!redirectUri) {
      return flashRedirect(req, res, "/login", "error", "Google OAuth 2.0 callback URL is not configured on this server.");
    }
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }).toString(),
      signal: AbortSignal.timeout(10000),
    });
    if (!tokenRes.ok) throw new Error("Token exchange failed");
    const tokenJson = await tokenRes.json();
    const infoRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
      signal: AbortSignal.timeout(10000),
    });
    if (!infoRes.ok) throw new Error("Userinfo fetch failed");
    const profile = await infoRes.json();
    if (!profile.sub || !profile.email || profile.email_verified !== true) {
      return flashRedirect(req, res, "/login", "error", "Verified Google email is required to sign in.");
    }

    const normProfileEmail = normalizeEmail(profile.email);
    let user =
      (await db.get(
        "SELECT id, username, email, full_name, role, requested_role, approval_status, is_staff, is_active, email_verified, totp_enabled FROM users WHERE oauth_provider = 'google' AND oauth_sub = ?",
        String(profile.sub)
      )) ||
      (await db.get(
        "SELECT id, username, email, full_name, role, requested_role, approval_status, is_staff, is_active, email_verified, totp_enabled FROM users WHERE lower(email) = lower(?)",
        normProfileEmail
      ));

    if (user) {
      if (!user.is_active) {
        return flashRedirect(req, res, "/login", "error", "This account is deactivated.");
      }
      if (ADMIN_LOGIN_PATH && getUserRole(user) === "admin") {
        logAudit(req, "ADMIN_OAUTH_BLOCKED_HIDDEN_PATH", "User", user.id);
        return flashRedirect(req, res, "/login", "error", "Please sign in using the authorized admin login portal.");
      }
      const elig = checkLoginEligibility(user);
      if (!elig.ok) {
        return flashRedirect(req, res, "/login", "error", elig.error);
      }
      await db.run(
        "UPDATE users SET oauth_provider = 'google', oauth_sub = ?, email_verified = 1 WHERE id = ?",
        String(profile.sub),
        user.id
      );
      user = await db.get(
        "SELECT id, username, email, full_name, role, requested_role, approval_status, is_staff, is_active, email_verified, totp_enabled FROM users WHERE id = ?",
        user.id
      );
      if (getUserRole(user) === "admin" && user.totp_enabled) {
        if (req.session) {
          req.session.pending2faUserId = user.id;
          req.session.pending2faNext = nextUrl;
          return req.session.save(() => res.redirect("/admin-2fa"));
        }
        return res.redirect("/admin-2fa");
      }
    } else {
      const baseUname = String(profile.email).split("@")[0].replace(/[^a-zA-Z0-9_]/g, "").slice(0, 20) || "aspirant";
      const pwPlaceholder = await hashPasswordArgon2(crypto.randomBytes(24).toString("hex"));
      const fullName = String(profile.name || baseUname).trim();
      const nowIso = new Date().toISOString();
      for (let attempt = 0; attempt < 2; attempt++) {
        const uname = `${baseUname}_${crypto.randomBytes(4).toString("hex")}`;
        try {
          const r = await db.run(
            "INSERT INTO users (username, email, password_hash, full_name, role, requested_role, approval_status, email_verified, dpdpa_consent, dpdpa_consent_at, oauth_provider, oauth_sub) VALUES (?, ?, ?, ?, 'student', 'student', 'Approved', 1, 1, ?, 'google', ?)",
            uname,
            normProfileEmail,
            pwPlaceholder,
            fullName,
            nowIso,
            String(profile.sub)
          );
          user = await db.get(
            "SELECT id, username, email, full_name, role, is_staff, is_active, email_verified FROM users WHERE id = ?",
            r.lastInsertRowid
          );
          break;
        } catch (insErr) {
          const existingRace = await db.get(
            "SELECT id, username, email, full_name, role, requested_role, approval_status, is_staff, is_active, email_verified FROM users WHERE lower(email) = lower(?)",
            normProfileEmail
          );
          if (existingRace) {
            if (!existingRace.is_active) return flashRedirect(req, res, "/login", "error", "This account is deactivated.");
            user = existingRace;
            break;
          }
          if (attempt === 1) throw insErr;
        }
      }
    }

    const bundle = await issueAuthSession(req, res, user, "oauth_google");
    return res.redirect(safeRedirectTarget(bundle.role, nextUrl));
  } catch (err) {
    logger.warn({ errName: err?.name, errMsg: err?.message }, "Google OAuth callback error");
    const timedOut = err && (err.name === "TimeoutError" || err.name === "AbortError");
    return flashRedirect(
      req,
      res,
      "/login",
      "error",
      timedOut ? "Google OAuth 2.0 request timed out. Please try again." : "Google OAuth 2.0 authentication failed. Please try again."
    );
  }
});

router.get("/forgot-password", (_req, res) => {
  res.render("public/forgot_password");
});

router.post("/forgot-password", async (req, res) => {
  const ip = getClientIp(req);
  if (isRateLimited(`rl:forgot:${ip}`, 5, 60)) {
    setFlash(req, "error", "Too many reset requests. Please wait a minute.");
    return res.redirect("/forgot-password");
  }
  const email = normalizeEmail(req.body.email || "");
  if (email && isValidEmail(email)) {
    const user = await db.get("SELECT id, username, email, full_name FROM users WHERE lower(email) = ? AND is_active = 1", email);
    if (user) {
      const rawToken = crypto.randomBytes(32).toString("hex");
      const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
      const expIso = new Date(Date.now() + 15 * 60 * 1000).toISOString();
      await db.run("UPDATE password_resets SET used = 1 WHERE user_id = ? AND used = 0", user.id);
      await db.run(
        "INSERT INTO password_resets (user_id, token_hash, expires_at, used) VALUES (?, ?, ?, 0)",
        user.id,
        tokenHash,
        expIso
      );
      const baseOrigin = res.locals.baseUrl || `${req.protocol}://${req.get("host")}`;
      const resetUrl = `${baseOrigin}/reset-password?token=${encodeURIComponent(rawToken)}`;
      sendEmail({
        to: user.email,
        subject: "NXT IAS Password Reset (15-Minute Expiry)",
        text: `Dear ${user.full_name || user.username},\n\nUse this one-time link within 15 minutes to set a new password:\n${resetUrl}\n\nIf you did not request this, ignore this email.`,
      });
      logAudit(req, "PASSWORD_RESET_REQUESTED", "User", user.id);
    }
  }
  setFlash(req, "info", "If an account with that email exists, a one-time password reset link has been sent (valid 15 mins).");
  return res.redirect("/forgot-password");
});

router.get("/reset-password", async (req, res) => {
  const rawToken = String(req.query.token || "").trim();
  const tokenHash = rawToken ? crypto.createHash("sha256").update(rawToken).digest("hex") : "";
  const nowIso = new Date().toISOString();
  const rec = tokenHash
    ? await db.get(
        "SELECT pr.id, u.role, u.is_staff FROM password_resets pr JOIN users u ON u.id = pr.user_id WHERE pr.token_hash = ? AND pr.used = 0 AND pr.expires_at > ? AND u.is_active = 1",
        tokenHash,
        nowIso
      )
    : null;
  const minLen = rec && (rec.is_staff || rec.role === "admin") ? 12 : 8;
  res.render("public/reset_password", { token: rawToken, validToken: Boolean(rec), minLen });
});

router.post("/reset-password", async (req, res) => {
  const rawToken = String(req.body.token || "").trim();
  const password = String(req.body.password || "");
  const confirm = String(req.body.confirm_password || "");
  const tokenHash = rawToken ? crypto.createHash("sha256").update(rawToken).digest("hex") : "";
  const nowIso = new Date().toISOString();
  const rec = tokenHash
    ? await db.get(
        "SELECT pr.id, pr.user_id, u.username, u.email, u.role, u.is_staff FROM password_resets pr JOIN users u ON u.id = pr.user_id WHERE pr.token_hash = ? AND pr.used = 0 AND pr.expires_at > ? AND u.is_active = 1",
        tokenHash,
        nowIso
      )
    : null;
  if (!rec) {
    setFlash(req, "error", "Invalid or expired password reset link.");
    return res.redirect("/forgot-password");
  }
  const minLen = rec.is_staff || rec.role === "admin" ? 12 : 8;
  const pwCheck = validatePasswordStrength(password, minLen);
  if (!pwCheck.ok || password !== confirm || (await isPasswordCompromised(password))) {
    setFlash(req, "error", password !== confirm ? "Passwords must match." : (pwCheck.error || "This password has appeared in a known data breach. Please choose a different password."));
    return res.redirect(`/reset-password?token=${encodeURIComponent(rawToken)}`);
  }
  const nextArgonHash = await hashPasswordArgon2(password);
  await db.transaction(async () => {
    const usedUpd = await db.run("UPDATE password_resets SET used = 1 WHERE id = ? AND used = 0", rec.id);
    if (usedUpd.changes) {
      await db.run("UPDATE users SET password_hash = ?, email_verified = 1 WHERE id = ?", nextArgonHash, rec.user_id);
      await db.run("UPDATE email_otps SET consumed = 1 WHERE user_id = ? AND consumed = 0", rec.user_id);
      clearAuthLockout([`u:${rec.user_id}`, rec.username, rec.email], getClientIp(req));
    }
    await revokeAllUserSessions(rec.user_id);
  });
  logAudit(req, "PASSWORD_RESET_COMPLETED", "User", rec.user_id);
  setFlash(req, "success", "Password updated! Please sign in with your new password.");
  return res.redirect("/login");
});

router.post("/logout", async (req, res) => {
  await revokeAuthSession(req, res);
  req.session.destroy(() => {
    res.clearCookie("nxtias_sid", { path: "/" });
    res.redirect("/");
  });
});

router.get("/privacy-policy", (req, res) => res.render("public/legal", { docTitle: "Privacy Policy (DPDPA 2023)", docKey: "privacy" }));
router.get("/terms", (req, res) => res.render("public/legal", { docTitle: "Terms of Use", docKey: "terms" }));
router.get("/refund-policy", (req, res) => res.render("public/legal", { docTitle: "Cancellation & Refund Policy", docKey: "refund" }));
router.get("/grievance", (req, res) => res.render("public/legal", { docTitle: "Grievance Redressal Officer", docKey: "grievance" }));

module.exports = { router, handleEssaySubmit };
