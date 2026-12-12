"use strict";

const Sentry = require("@sentry/node");

const dsn = (process.env.SENTRY_DSN || "").trim();
if (dsn) {
  Sentry.init({
    dsn,
    environment: process.env.NODE_ENV || "development",
    tracesSampleRate: 0.2,
    sendDefaultPii: false,
  });
}

module.exports = Sentry;
