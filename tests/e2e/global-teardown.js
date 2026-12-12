"use strict";

const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..", "..");
const DB_PATH = path.join(ROOT, "backend", "data", "pw_e2e.sqlite3");

module.exports = async function globalTeardown() {
  const child = globalThis.__PW_SERVER_PROC__;
  if (child) {
    try {
      child.kill("SIGKILL");
    } catch (_) {}
  }
  await new Promise((r) => setTimeout(r, 150));
  for (const sfx of ["", "-wal", "-shm"]) {
    try {
      if (fs.existsSync(DB_PATH + sfx)) fs.unlinkSync(DB_PATH + sfx);
    } catch (_) {}
  }
};
