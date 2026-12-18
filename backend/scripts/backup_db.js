"use strict";

const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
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
  const encPath = `${filePath}.enc`;
  const inFd = fs.openSync(filePath, "r");
  const outFd = fs.openSync(encPath, "w", 0o600);
  try {
    // Write 28-byte header slot ([12-byte iv][16-byte tag]) and stream ciphertext in 1 MB chunks
    fs.writeSync(outFd, iv);
    fs.writeSync(outFd, Buffer.alloc(16));
    const chunk = Buffer.allocUnsafe(1024 * 1024);
    let bytesRead;
    while ((bytesRead = fs.readSync(inFd, chunk, 0, chunk.length, null)) > 0) {
      const encChunk = cipher.update(chunk.subarray(0, bytesRead));
      if (encChunk.length) fs.writeSync(outFd, encChunk);
    }
    const fin = cipher.final();
    if (fin.length) fs.writeSync(outFd, fin);
    fs.writeSync(outFd, cipher.getAuthTag(), 0, 16, 12);
  } finally {
    fs.closeSync(inFd);
    fs.closeSync(outFd);
  }
  fs.unlinkSync(filePath);
  return encPath;
}

const BACKUP_STAMP_RE = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}$/;

function makeBackupStamp(dateObj = new Date()) {
  return dateObj.toISOString().replace(/[:.]/g, "-").slice(0, 19);
}

function assertSafeBackupTarget(outFile, backupStamp = makeBackupStamp()) {
  if (!BACKUP_STAMP_RE.test(String(backupStamp || ""))) {
    throw new Error(`Invalid backup timestamp format: ${backupStamp}`);
  }
  const absDir = path.resolve(BACKUP_DIR);
  const absOut = path.resolve(outFile);
  if (!absOut.startsWith(absDir + path.sep)) {
    throw new Error(`Refusing database backup outside BACKUP_DIR: ${absOut}`);
  }
  return absOut;
}

function pruneOldBackups() {
  const retentionDays = Math.max(1, Number(process.env.BACKUP_RETENTION_DAYS) || 14);
  const cutoff = Date.now() - retentionDays * 86400000;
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
  const stamp = makeBackupStamp();
  const mysqlCfg = resolveMysqlBackupConfig(process.env);
  if (mysqlCfg) {
    const safeOutFile = assertSafeBackupTarget(path.join(BACKUP_DIR, `nxtias-mysql-${stamp}.sql`), stamp);
    const args = [
      `-h${mysqlCfg.host}`,
      `-P${mysqlCfg.port}`,
      `-u${mysqlCfg.user}`,
      `--single-transaction`,
      `--routines`,
    ];
    let tempCaPath = "";
    if (process.env.MYSQL_SSL === "true") {
      const caVal = (process.env.MYSQL_SSL_CA || "").trim();
      if (caVal.includes("BEGIN CERTIFICATE")) {
        tempCaPath = path.join(os.tmpdir(), `nxtias_ca_${crypto.randomBytes(8).toString("hex")}.pem`);
        fs.writeFileSync(tempCaPath, caVal, { mode: 0o600 });
        args.push(`--ssl-ca=${tempCaPath}`);
      } else {
        args.push(caVal ? `--ssl-ca=${caVal}` : "--ssl");
      }
    }
    args.push(mysqlCfg.database);
    const env = { ...process.env, MYSQL_PWD: mysqlCfg.password };
    const outFd = fs.openSync(safeOutFile, "w", 0o600);
    try {
      execFileSync("mysqldump", args, { env, stdio: ["ignore", outFd, "pipe"] });
    } finally {
      fs.closeSync(outFd);
      if (tempCaPath && fs.existsSync(tempCaPath)) fs.unlinkSync(tempCaPath);
    }
    const finalFile = encryptBackupIfConfigured(safeOutFile);
    pruneOldBackups();
    console.log(`MySQL backup saved: ${finalFile}`);
    return finalFile;
  }

  const sqliteSrc = process.env.SQLITE_PATH || path.join(__dirname, "..", "data", "nxtias.sqlite3");
  if (!fs.existsSync(sqliteSrc)) {
    throw new Error(`SQLite database not found at ${sqliteSrc}`);
  }
  const safeOutFile = assertSafeBackupTarget(path.join(BACKUP_DIR, `nxtias-sqlite-${stamp}.sqlite3`), stamp);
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

module.exports = {
  runBackup,
  resolveMysqlBackupConfig,
  assertSafeSqliteBackupTarget: assertSafeBackupTarget,
};
