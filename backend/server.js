"use strict";

const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });
const crypto = require("crypto");
const express = require("express");
const session = require("express-session");
const cookieParser = require("cookie-parser");
const helmet = require("helmet");

const { seedIfEmpty, bootstrapAdmin } = require("./src/seed");
const { adminRequired, loadUserMiddleware, studentRequired, teacherRequired } = require("./src/auth");
const { createSqliteSessionStore, csrfMiddleware } = require("./src/security");
const { makeTranslator } = require("./src/i18n");
const { getActivePromoCoupon, runClassReminderJob } = require("./src/services");

const { router: publicRouter } = require("./src/routes/public");
const studentRouter = require("./src/routes/student");
const teacherRouter = require("./src/routes/teacher");
const manageRouter = require("./src/routes/manage");
const apiRouter = require("./src/routes/api");

seedIfEmpty();
bootstrapAdmin();

const app = express();
app.set("trust proxy", 1);
app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "..", "frontend", "views"));

app.use(
  helmet({
    hsts: {
      maxAge: 31536000,
      includeSubDomains: true,
    },
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "https://checkout.razorpay.com"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        fontSrc: ["'self'"],
        imgSrc: ["'self'", "data:"],
        frameSrc: [
          "'self'",
          "https://api.razorpay.com",
          "https://checkout.razorpay.com",
          "https://www.youtube.com",
          "https://www.youtube-nocookie.com",
          "https://vimeo.com",
          "https://player.vimeo.com",
          "https://*.cloudflarestream.com",
          "https://iframe.videodelivery.net",
        ],
        connectSrc: ["'self'", "https://api.razorpay.com", "https://lumberjack.razorpay.com"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
      },
    },
  })
);

app.use(
  express.json({
    verify: (req, _res, buf) => {
      req.rawBody = buf;
    },
  })
);
app.use(express.urlencoded({ extended: true }));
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

app.use("/static", express.static(path.join(__dirname, "..", "frontend", "static"), { maxAge: "1h" }));

app.use(loadUserMiddleware);
app.use(csrfMiddleware);

app.use((req, res, next) => {
  const lang = req.cookies?.nxtias_lang === "hi" ? "hi" : "en";
  res.locals.lang = lang;
  res.locals.t = makeTranslator(lang);
  res.locals.currentPath = req.path;
  res.locals.activePromoCoupon = getActivePromoCoupon();
  res.locals.flashes = req.session?.flashes || [];
  if (req.session) req.session.flashes = [];
  res.locals.company = {
    gstin: process.env.COMPANY_GSTIN || "",
    cin: process.env.COMPANY_CIN || "",
    address: process.env.COMPANY_ADDRESS || "Ranchi & Patna",
    phone: process.env.COMPANY_PHONE || "+91 9801506511",
    whatsapp: process.env.COMPANY_WHATSAPP || "919801506511",
  };
  next();
});

app.use("/", apiRouter);
app.use("/", publicRouter);
app.use("/student", studentRequired, studentRouter);
app.use("/teacher", teacherRequired, teacherRouter);
app.use("/manage", adminRequired, manageRouter);

app.use((_req, res) => res.status(404).render("errors/404"));
app.use((err, _req, res, _next) => {
  console.error(`Unhandled request error (${err?.name || "Error"}).`);
  res.status(500).render("errors/500");
});

if (require.main === module) {
  const PORT = Number(process.env.PORT || 3000);
  // 10-minute automated 30-min class reminder scheduler
  setInterval(() => {
    try {
      runClassReminderJob();
    } catch (_) {}
  }, 10 * 60 * 1000).unref();

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`NXT IAS Node.js LMS running on http://127.0.0.1:${PORT}/`);
  });
}

module.exports = app;
