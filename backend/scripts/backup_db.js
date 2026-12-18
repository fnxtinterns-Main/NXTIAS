"use strict";

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
require("dotenv").config({ path: path.join(__dirname, "..", "..", ".env") });

const BACKUP_DIR = path.join(__dirname, "..", "backups");
if (!fs.existsSync(BACKUP_DIR)) fs.mkdirSync(BACKUP_DIR, { recursive: true });

function encryptBackupIfConfigured(filePath) {
  const rawKey = (process.env.BACKUP_ENCRYPTION_KEY || "").trim();
  if (!rawKey) {
    if (process.env.NODE_ENV === "production") {
      console.warn("WARNING: BACKUP_ENCRYPTION_KEY is not set; backup stored unencrypted on local disk.");
    }
    return filePath;
  }
  const key = crypto.createHash("sha256").update(rawKey).digest();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const plain = fs.readFileSync(filePath);
  const encrypted = Buffer.concat([cipher.update(plain), cipher.final()]);
  const tag = cipher.getAuthTag();
  const encPath = `${filePath}.enc`;
  fs.writeFileSync(encPath, Buffer.concat([iv, tag, encrypted]));
  fs.unlinkSync(filePath);
  return encPath;
}

const BACKUP_STAMP_RE = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}$/;
const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);

function assertSafeSqliteBackupTarget(outFile, backupStamp = stamp) {
  if (!BACKUP_STAMP_RE.test(String(backupStamp || ""))) {
    throw new Error(`Invalid backup timestamp format: ${backupStamp}`);
  }
  const absDir = path.resolve(BACKUP_DIR);
  const absOut = path.resolve(outFile);
  if (!absOut.startsWith(absDir + path.sep)) {
    throw new Error(`Refusing SQLite backup outside BACKUP_DIR: ${absOut}`);
  }
  return absOut;
}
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

function resolveMysqlBackupConfig(env = process.env) {
  const dbUrl = (env.DATABASE_URL || "").trim();
  if (dbUrl && dbUrl.startsWith("mysql")) {
    const u = new URL(dbUrl);
    return {
      host: u.hostname,
      port: u.port || "3306",
      user: decodeURIComponent(u.username || ""),
      password: decodeURIComponent(u.password || ""),
      database: decodeURIComponent(u.pathname.replace(/^\/+/, "")),
    };
  }
  if ((env.MYSQL_HOST || "").trim()) {
    return {
      host: env.MYSQL_HOST.trim(),
      port: String(env.MYSQL_PORT || 3306),
      user: env.MYSQL_USER || "",
      password: env.MYSQL_PASSWORD || "",
      database: env.MYSQL_DATABASE || "",
    };
  }
  return null;
}

function runBackup() {
  const mysqlCfg = resolveMysqlBackupConfig(process.env);
  if (mysqlCfg) {
    const outFile = path.join(BACKUP_DIR, `nxtias-mysql-${stamp}.sql`);
    const args = [
      `-h${mysqlCfg.host}`,
      `-P${mysqlCfg.port}`,
      `-u${mysqlCfg.user}`,
      `--single-transaction`,
      `--routines`,
    ];
    if (process.env.MYSQL_SSL === "true") {
      args.push(process.env.MYSQL_SSL_CA ? `--ssl-ca=${process.env.MYSQL_SSL_CA}` : "--ssl");
    }
    args.push(mysqlCfg.database);
    const env = { ...process.env, MYSQL_PWD: mysqlCfg.password };
    const sqlDump = execFileSync("mysqldump", args, { env, maxBuffer: 64 * 1024 * 1024 });
    fs.writeFileSync(outFile, sqlDump);
    const finalFile = encryptBackupIfConfigured(outFile);
    pruneOldBackups();
    console.log(`MySQL backup saved: ${finalFile}`);
    return finalFile;
  }

  const sqliteSrc = process.env.SQLITE_PATH || path.join(__dirname, "..", "data", "nxtias.sqlite3");
  if (!fs.existsSync(sqliteSrc)) {
    throw new Error(`SQLite database not found at ${sqliteSrc}`);
  }
  const outFile = path.join(BACKUP_DIR, `nxtias-sqlite-${stamp}.sqlite3`);
  const safeOutFile = assertSafeSqliteBackupTarget(outFile, stamp);
  if (fs.existsSync(safeOutFile)) fs.unlinkSync(safeOutFile);
  const { DatabaseSync } = require("node:sqlite");
  const sqlDb = new DatabaseSync(sqliteSrc);
  try {
    sqlDb.exec(`VACUUM INTO '${safeOutFile.replace(/'/g, "''")}'`);
  } finally {
    sqlDb.close();
  }
  const finalFile = encryptBackupIfConfigured(safeOutFile);
  pruneOldBackups();
  console.log(`SQLite backup saved: ${finalFile}`);
  return finalFile;
}

if (require.main === module) {
  try {
    runBackup();
  } catch (err) {
    console.error("Backup failed:", err.message);
    process.exit(1);
  }
}

module.exports = { runBackup, resolveMysqlBackupConfig, assertSafeSqliteBackupTarget };
