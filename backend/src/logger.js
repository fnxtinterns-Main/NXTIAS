"use strict";

const pino = require("pino");

const level = process.env.LOG_LEVEL || (process.env.NODE_ENV === "test" ? "silent" : "info");

const logger = pino({
  level,
  redact: {
    paths: [
      "password",
      "*.password",
      "password_hash",
      "*.password_hash",
      "token",
      "*.token",
      "access_token",
      "refresh_token",
      "session_key",
      "totp_secret",
      "req.headers.authorization",
      "req.headers.cookie",
    ],
    censor: "[REDACTED]",
  },
  base: { service: "nxtias-lms" },
});

module.exports = { logger };
