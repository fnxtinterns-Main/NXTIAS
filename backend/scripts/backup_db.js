"use strict";

const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
require("dotenv").config({ path: path.join(__dirname, "..", "..", ".env") });

const BACKUP_DIR = path.join(__dirname, "..", "backups");
if (!fs.existsSync(BACKUP_DIR)) fs.mkdirSync(BACKUP_DIR, { recursive: true });

const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const RETENTION_DAYS = Number(process.env.BACKUP_RETENTION_DAYS || 14);

function pruneOldBackups() {
  const cutoff = Date.now() - RETENTION_DAYS * 86400000;
  for (const name of fs.readdirSync(BACKUP_DIR)) {
    const full = path.join(BACKUP_DIR, name);
    try {
      if (fs.statSync(full).mtimeMs < cutoff) fs.unlinkSync(full);
    } catch (_) {}
  }
}

function runBackup() {
  if (process.env.MYSQL_HOST) {
    const outFile = path.join(BACKUP_DIR, `nxtias-mysql-${stamp}.sql`);
    const args = [
      `-h${process.env.MYSQL_HOST}`,
      `-P${process.env.MYSQL_PORT || 3306}`,
      `-u${process.env.MYSQL_USER}`,
      `--single-transaction`,
      `--routines`,
      process.env.MYSQL_DATABASE,
    ];
    const env = { ...process.env, MYSQL_PWD: process.env.MYSQL_PASSWORD || "" };
    const sqlDump = execFileSync("mysqldump", args, { env, maxBuffer: 64 * 1024 * 1024 });
    fs.writeFileSync(outFile, sqlDump);
    pruneOldBackups();
    console.log(`MySQL backup saved: ${outFile}`);
    return outFile;
  }

  const sqliteSrc = process.env.SQLITE_PATH || path.join(__dirname, "..", "data", "nxtias.sqlite3");
  if (!fs.existsSync(sqliteSrc)) {
    throw new Error(`SQLite database not found at ${sqliteSrc}`);
  }
  const outFile = path.join(BACKUP_DIR, `nxtias-sqlite-${stamp}.sqlite3`);
  fs.copyFileSync(sqliteSrc, outFile);
  pruneOldBackups();
  console.log(`SQLite backup saved: ${outFile}`);
  return outFile;
}

if (require.main === module) {
  try {
    runBackup();
  } catch (err) {
    console.error("Backup failed:", err.message);
    process.exit(1);
  }
}

module.exports = { runBackup };
