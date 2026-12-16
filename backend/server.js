"use strict";

const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });
const Sentry = require("./src/instrument");
const crypto = require("crypto");
const express = require("express");
const session = require("express-session");
const cookieParser = require("cookie-parser");
const helmet = require("helmet");
const cors = require("cors");
const compression = require("compression");
const { rateLimit } = require("express-rate-limit");
const { logger } = require("./src/logger");
const { isTurnstileEnabled } = require("./src/validation");

const { initSchema } = require("./src/db");
const { seedIfEmpty, bootstrapAdmin } = require("./src/seed");
const { adminRequired, loadUserMiddleware, studentRequired, teacherRequired } = require("./src/auth");
const { createSqliteSessionStore, csrfMiddleware, rateLimitMiddleware, wrapAsyncRouter } = require("./src/security");
const { makeTranslator } = require("./src/i18n");
const { getActivePromoCoupon, runClassReminderJob } = require("./src/services");

const { router: publicRouter } = require("./src/routes/public");
const seoRouter = require("./src/routes/seo");
const studentRouter = require("./src/routes/student");
const teacherRouter = require("./src/routes/teacher");
const manageRouter = require("./src/routes/manage");
const apiRouter = require("./src/routes/api");

const app = express();
app.ready = (async () => {
  await initSchema();
  await seedIfEmpty();
  await bootstrapAdmin();
})();

app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(compression());

app.use(async (_req, _res, next) => {
  try {
    await app.ready;
    next();
  } catch (err) {
    next(err);
  }
});

// Drop automated scanner/hacker probes early before session or DB work
app.use((req, res, next) => {
  const p = req.path.toLowerCase();
  if (
    p.startsWith("/.env") ||
    p.startsWith("/.git") ||
    p.startsWith("/wp-") ||
    p.includes("phpmyadmin") ||
    p.endsWith(".php") ||
    p.endsWith(".asp") ||
    p.endsWith(".bak") ||
    p.endsWith(".sql") ||
    p === "/.ds_store"
  ) {
    logger.warn({ event: "scanner_probe_blocked", path: req.path, ip: req.ip }, "Blocked scanner probe");
    return res.sendStatus(404);
  }
  next();
});

const allowedOrigins = new Set(
  [
    process.env.CANONICAL_SITE_URL,
    ...(process.env.ALLOWED_ORIGINS || "").split(","),
  ]
    .map((v) => String(v || "").trim().replace(/\/+$/, ""))
    .filter(Boolean)
);
app.use(
  cors({
    origin(origin, cb) {
      if (!origin) return cb(null, true);
      if (!allowedOrigins.size) return cb(null, false);
      const clean = origin.replace(/\/+$/, "");
      return cb(null, allowedOrigins.has(clean));
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
  })
);

if (process.env.NODE_ENV !== "test") {
  app.use(
    rateLimit({
      windowMs: 15 * 60 * 1000,
      max: Number(process.env.GLOBAL_RATE_LIMIT_MAX || 400),
      standardHeaders: true,
      legacyHeaders: false,
      validate: { xForwardedForHeader: false, trustProxy: false },
      message: "Too many requests from this IP. Please try again later.",
    })
  );
}
if (process.env.NODE_ENV === "production") {
  app.use((req, res, next) => {
    if (req.path !== "/healthz" && String(req.headers["x-forwarded-proto"] || "").toLowerCase() === "http") {
      return res.redirect(301, `https://${req.get("host")}${req.originalUrl}`);
    }
    next();
  });
}
app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "..", "frontend", "views"));

app.use(
  helmet({
    frameguard: { action: "deny" },
    referrerPolicy: { policy: "strict-origin-when-cross-origin" },
    hsts: {
      maxAge: 31536000,
      includeSubDomains: true,
    },
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "https://checkout.razorpay.com", "https://challenges.cloudflare.com"],
        styleSrc: ["'self'"],
        fontSrc: ["'self'"],
        imgSrc: ["'self'", "data:"],
        frameSrc: [
          "'self'",
          "https://api.razorpay.com",
          "https://checkout.razorpay.com",
          "https://challenges.cloudflare.com",
          "https://www.youtube.com",
          "https://www.youtube-nocookie.com",
          "https://vimeo.com",
          "https://player.vimeo.com",
          "https://*.cloudflarestream.com",
          "https://iframe.videodelivery.net",
        ],
        connectSrc: ["'self'", "https://api.razorpay.com", "https://lumberjack.razorpay.com", "https://challenges.cloudflare.com"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
      },
    },
  })
);

app.use((req, res, next) => {
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  // Razorpay Checkout injects inline styles on the host DOM only on course enroll pages.
  if (/^\/courses\/[^/]+\/enroll\/?$/i.test(req.path)) {
    const csp = String(res.getHeader("Content-Security-Policy") || "");
    if (csp) {
      res.setHeader(
        "Content-Security-Policy",
        csp.replace("style-src 'self'", "style-src 'self' 'unsafe-inline' https://checkout.razorpay.com https://*.razorpay.com")
      );
    }
  }
  next();
});

app.use(
  express.json({
    limit: "256kb",
    verify: (req, _res, buf) => {
      req.rawBody = buf;
    },
  })
);
app.use(express.urlencoded({ extended: true, limit: "256kb" }));
app.use("/api/", rateLimitMiddleware("api_global", 120, 60));
app.use(cookieParser());

const rawSessionSecret = (process.env.SESSION_SECRET || "").trim();
if (process.env.NODE_ENV === "production" && !rawSessionSecret) {
  throw new Error("SESSION_SECRET environment variable is required in production.");
}
const SESSION_SECRET = rawSessionSecret || crypto.randomBytes(32).toString("hex");
app.use(
  session({
    store: createSqliteSessionStore(session),
    name: "nxtias_sid",
    secret: SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 7 * 24 * 60 * 60 * 1000,
    },
  })
);

app.use(
  "/static",
  express.static(path.join(__dirname, "..", "frontend", "static"), {
    maxAge: "30d",
    etag: true,
    lastModified: true,
  })
);

app.use(loadUserMiddleware);
app.use((req, _res, next) => {
  if (process.env.SENTRY_DSN) {
    if (req.user) {
      Sentry.setUser({ id: String(req.user.id), role: req.user.role });
    } else {
      Sentry.setUser(null);
    }
  }
  next();
});
app.use(csrfMiddleware);

app.use(async (req, res, next) => {
  try {
  const lang = req.cookies?.nxtias_lang === "hi" ? "hi" : "en";
  const proto = req.headers["x-forwarded-proto"] ? String(req.headers["x-forwarded-proto"]).split(",")[0].trim() : req.protocol;
  const host = req.get("host") || "nxtias.in";
  const envSite = (process.env.CANONICAL_SITE_URL || "").trim().replace(/\/+$/, "");
  const baseUrl = envSite || `${proto}://${host}`;
  const cleanPath = req.path === "/" ? "/" : req.path.replace(/\/+$/, "");
  const company = {
    gstin: process.env.COMPANY_GSTIN || "",
    cin: process.env.COMPANY_CIN || "",
    address: process.env.COMPANY_ADDRESS || "Ranchi & Patna",
    phone: process.env.COMPANY_PHONE || "+91 9801506511",
    whatsapp: process.env.COMPANY_WHATSAPP || "919801506511",
    email: process.env.COMPANY_EMAIL || "info@nxtias.in",
  };
  res.locals.lang = lang;
  res.locals.t = makeTranslator(lang);
  res.locals.currentPath = req.path;
  res.locals.baseUrl = baseUrl;
  res.locals.canonicalUrl = `${baseUrl}${cleanPath}`;
  res.locals.metaDescriptionDefault =
    "NXT IAS Academy — India's Premier UPSC CSE Hybrid Coaching in Patna & Ranchi with AI Pilot analytics, Ex-Bureaucrat mentorship, Prelims CBT mocks, and Daily Current Affairs.";
  res.locals.defaultJsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": ["EducationalOrganization", "LocalBusiness"],
        "@id": `${baseUrl}/#organization`,
        name: "NXT IAS Academy",
        legalName: "Futurenxt Edutech Pvt. Ltd.",
        url: baseUrl,
        logo: `${baseUrl}/static/images/nxt-ias-logo.webp`,
        description: res.locals.metaDescriptionDefault,
        telephone: company.phone,
        email: company.email,
        address: {
          "@type": "PostalAddress",
          streetAddress: "505A, 5th Floor, Mahabir Tower, Main Road",
          addressLocality: "Ranchi & Patna",
          addressRegion: "JH / BR",
          addressCountry: "IN",
        },
        sameAs: [
          "https://www.instagram.com/nxtias/",
          "https://www.youtube.com/@nxtias",
          "https://www.linkedin.com/company/nxtias/",
          "https://x.com/nxtias_in",
        ],
      },
      {
        "@type": "WebSite",
        "@id": `${baseUrl}/#website`,
        url: baseUrl,
        name: "NXT IAS Academy",
        publisher: { "@id": `${baseUrl}/#organization` },
        potentialAction: {
          "@type": "SearchAction",
          target: `${baseUrl}/current-affairs?q={search_term_string}`,
          "query-input": "required name=search_term_string",
        },
      },
      {
        "@type": "WebPage",
        "@id": `${baseUrl}${cleanPath}#webpage`,
        url: `${baseUrl}${cleanPath}`,
        name: "NXT IAS Academy — UPSC CSE Hybrid Coaching",
        isPartOf: { "@id": `${baseUrl}/#website` },
        about: { "@id": `${baseUrl}/#organization` },
        description: res.locals.metaDescriptionDefault,
      },
    ],
  };
  res.locals.activePromoCoupon = await getActivePromoCoupon();
  res.locals.turnstileSiteKey = isTurnstileEnabled() ? (process.env.TURNSTILE_SITE_KEY || "").trim() : "";
  res.locals.flashes = req.session?.flashes || [];
  if (req.session) req.session.flashes = [];
  res.locals.company = company;
  next();
  } catch (err) {
    next(err);
  }
});

app.use("/", wrapAsyncRouter(apiRouter));
app.use("/", wrapAsyncRouter(seoRouter));
app.use("/", wrapAsyncRouter(publicRouter));
app.use("/student", studentRequired, wrapAsyncRouter(studentRouter));
app.use("/teacher", teacherRequired, wrapAsyncRouter(teacherRouter));
app.use("/manage", adminRequired, wrapAsyncRouter(manageRouter));

app.use((_req, res) => res.status(404).render("errors/404"));
if (process.env.SENTRY_DSN) {
  Sentry.setupExpressErrorHandler(app);
}
app.use((err, _req, res, _next) => {
  if (err && err.status === 400 && err.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Invalid JSON body." });
  }
  logger.error({ errName: err?.name, errCode: err?.code, errMsg: err?.message }, "Unhandled request error");
  console.error(`Unhandled request error (${err?.name || "Error"}): ${err?.code || ""} ${err?.message || ""}`);
  if (!res.locals.lang) res.locals.lang = "en";
  if (!res.locals.t) res.locals.t = makeTranslator("en");
  if (!res.locals.flashes) res.locals.flashes = [];
  if (!res.locals.metaDescriptionDefault) res.locals.metaDescriptionDefault = "NXT IAS Academy — UPSC CSE Coaching";
  if (!res.locals.canonicalUrl) res.locals.canonicalUrl = "/";
  if (!res.locals.company) {
    res.locals.company = {
      gstin: "",
      cin: "",
      address: "Ranchi & Patna",
      phone: "+91 9801506511",
      whatsapp: "919801506511",
      email: "info@nxtias.in",
    };
  }
  try {
    return res.status(500).render("errors/500");
  } catch {
    return res.status(500).send("Server error. Please try again shortly.");
  }
});

if (require.main === module) {
  const PORT = Number(process.env.PORT || 3000);
  // 10-minute automated 30-min class reminder scheduler
  setInterval(() => {
    Promise.resolve(runClassReminderJob()).catch(() => {});
  }, 10 * 60 * 1000).unref();

  app.ready
    .then(() => {
      app.listen(PORT, "0.0.0.0", () => {
        console.log(`NXT IAS Node.js LMS running on http://127.0.0.1:${PORT}/`);
      });
    })
    .catch((err) => {
      console.error("Failed to initialize NXT IAS database:", err);
      process.exit(1);
    });
}

module.exports = app;
