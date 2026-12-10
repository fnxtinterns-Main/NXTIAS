import crypto from "crypto";
import fs from "fs";
import path from "path";
import bcrypt from "bcryptjs";
import type { AuditLogEntry, EssaySubmission, PublicUser, SessionRecord, UserRecord, UserRole } from "./types";

const BCRYPT_ROUNDS = 12;

interface StoreState {
  users: UserRecord[];
  sessions: Record<string, SessionRecord>;
  auditLogs: AuditLogEntry[];
  essays: EssaySubmission[];
  rateLimits: Record<string, { count: number; resetAt: number }>;
  authFailures: Record<string, { count: number; lockedUntil: number }>;
  bootstrapped: boolean;
}

const g = globalThis as unknown as { __nxtiasStore?: StoreState };

function getStoreFilePath(): string {
  return path.join(process.cwd(), ".data", "nxtias-store.json");
}

function loadPersistedState(): Partial<StoreState> | null {
  try {
    const file = getStoreFilePath();
    if (fs.existsSync(file)) {
      return JSON.parse(fs.readFileSync(file, "utf-8"));
    }
  } catch {
    // Ignore read errors on read-only environments
  }
  return null;
}

function pruneExpiredSessions(state: StoreState): void {
  const now = Date.now();
  for (const [k, s] of Object.entries(state.sessions)) {
    if (s.expiresAt <= now) {
      delete state.sessions[k];
    }
  }
}

// shortcut: single-instance JSON file store for Hostinger MVP; swap to PostgreSQL via DATABASE_URL when scaling beyond 1 worker.
function persistState(state: StoreState): void {
  try {
    pruneExpiredSessions(state);
    const file = getStoreFilePath();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(
      file,
      JSON.stringify({
        users: state.users,
        sessions: state.sessions,
        auditLogs: state.auditLogs.slice(0, 200),
        essays: state.essays.slice(0, 100),
      }),
      "utf-8"
    );
  } catch {
    // Ignore write errors on read-only environments
  }
}

export function saveStore(): void {
  persistState(getStore());
}

export function hashPasswordBcrypt(plain: string): string {
  return bcrypt.hashSync(plain, BCRYPT_ROUNDS);
}

export function verifyPasswordBcrypt(plain: string, hash: string): boolean {
  try {
    return bcrypt.compareSync(plain, hash);
  } catch {
    return false;
  }
}

export function getDeckUrlForRole(role: UserRole): string {
  if (role === "admin") return "/manage/dashboard";
  if (role === "teacher") return "/teacher/dashboard";
  return "/student/dashboard";
}

export function toPublicUser(user: UserRecord): PublicUser {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    emailVerified: user.emailVerified,
    deckUrl: getDeckUrlForRole(user.role),
  };
}

function ensureInitialAdmin(state: StoreState): void {
  if (state.bootstrapped) return;
  state.bootstrapped = true;

  const hasAdmin = state.users.some((u) => u.role === "admin");
  const initialPassword = (process.env.ADMIN_INITIAL_PASSWORD || "").trim();
  const adminEmail = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
  const adminId = (process.env.ADMIN_ID || "").trim();

  if (!hasAdmin && initialPassword && (adminEmail || adminId)) {
    const username = adminId || adminEmail;
    const email = adminEmail || (adminId.includes("@") ? adminId : `${adminId}@nxtias.in`);
    const fullName = (process.env.ADMIN_FULL_NAME || "NXT IAS Administrator").trim();

    state.users.push({
      id: `usr-${crypto.randomUUID()}`,
      username,
      email,
      fullName,
      role: "admin",
      passwordHash: hashPasswordBcrypt(initialPassword),
      isActive: true,
      emailVerified: true,
      createdAt: new Date().toISOString(),
    });
    persistState(state);
  }

  // Purge plaintext initial admin password from runtime memory after initialization
  delete process.env.ADMIN_INITIAL_PASSWORD;
}

export function getStore(): StoreState {
  if (!g.__nxtiasStore) {
    const saved = loadPersistedState();
    g.__nxtiasStore = {
      users: saved?.users || [],
      sessions: saved?.sessions || {},
      auditLogs: saved?.auditLogs || [],
      essays: saved?.essays || [
        {
          id: "sub-2026-001",
          studentId: "demo-student",
          studentName: "Aarav Sharma",
          topic: "Digital Public Infrastructure (DPI) & Inclusive Governance in India",
          paperType: "GS-2",
          wordCount: 238,
          transcription:
            "Digital Public Infrastructure (India Stack) has democratized citizen access to identity, payments, and document validation through Aadhaar, UPI, and DigiLocker.",
          status: "Awaiting mentor review",
          mentorNotes: "",
          aiReport: {
            overallScore: 9.5,
            maxScore: 15,
            grade: "A- (High First Quartile)",
            dimensionScores: {
              structureIntroConclusion: 21,
              contentDepthAndDiversity: 19,
              constitutionalAndFactualAccuracy: 23,
              flowAndPresentation: 18,
            },
            strengths: [
              "Strong quantitative anchor on DBT leakage savings.",
              "Clear coverage of Aadhaar, UPI, and DigiLocker rails.",
            ],
            improvements: [
              "Cite G20 New Delhi Declaration consensus on DPI.",
              "Add a 3-tier India Stack diagram in the margin.",
            ],
          },
          createdAt: new Date().toISOString(),
        },
      ],
      rateLimits: {},
      authFailures: {},
      bootstrapped: false,
    };
  }
  ensureInitialAdmin(g.__nxtiasStore);
  return g.__nxtiasStore;
}

export function findUserByIdentifier(identifier: string): UserRecord | undefined {
  const norm = identifier.trim().toLowerCase();
  if (!norm) return undefined;
  return getStore().users.find(
    (u) => u.username.toLowerCase() === norm || u.email.toLowerCase() === norm
  );
}

export function findUserById(userId: string): UserRecord | undefined {
  return getStore().users.find((u) => u.id === userId);
}

export function createManagedUser(input: {
  username: string;
  email: string;
  fullName: string;
  role: UserRole;
  password: string;
}): { user?: UserRecord; error?: string } {
  const store = getStore();
  const username = input.username.trim();
  const email = input.email.trim().toLowerCase();
  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  if (!username || !emailValid || !input.password || input.password.length < 8) {
    return { error: "Valid User ID, email address, and password (min 8 chars) are required." };
  }
  if (store.users.some((u) => u.username.toLowerCase() === username.toLowerCase() || u.email.toLowerCase() === email)) {
    return { error: "A user with that User ID or email already exists." };
  }
  const user: UserRecord = {
    id: `usr-${crypto.randomUUID()}`,
    username,
    email,
    fullName: input.fullName.trim() || username,
    role: input.role,
    passwordHash: hashPasswordBcrypt(input.password),
    isActive: true,
    emailVerified: true,
    createdAt: new Date().toISOString(),
  };
  store.users.push(user);
  persistState(store);
  return { user };
}

export function createSession(userId: string, role: UserRole, authMethod: string, ttlDays = 7): SessionRecord {
  const store = getStore();
  const now = Date.now();
  const sessionKey = crypto.randomBytes(24).toString("base64url");
  const record: SessionRecord = {
    sessionKey,
    userId,
    role,
    authMethod,
    createdAt: now,
    expiresAt: now + ttlDays * 86400 * 1000,
  };
  store.sessions[sessionKey] = record;
  persistState(store);
  return record;
}

export function isSessionActive(sessionKey: string, userId?: string): boolean {
  if (!sessionKey) return false;
  const store = getStore();
  const rec = store.sessions[sessionKey];
  if (!rec) return false;
  if (rec.expiresAt <= Date.now()) {
    delete store.sessions[sessionKey];
    persistState(store);
    return false;
  }
  if (userId && rec.userId !== userId) return false;
  return true;
}

export function revokeSession(sessionKey: string): void {
  if (!sessionKey) return;
  const store = getStore();
  if (store.sessions[sessionKey]) {
    delete store.sessions[sessionKey];
    persistState(store);
  }
}

export function hitRateLimit(scope: string, key: string, limit = 5, windowSeconds = 60): boolean {
  const store = getStore();
  const now = Date.now();
  if (Object.keys(store.rateLimits).length > 1000) {
    for (const [k, v] of Object.entries(store.rateLimits)) {
      if (v.resetAt <= now) delete store.rateLimits[k];
    }
  }
  const fullKey = `${scope}:${key}`;
  const cur = store.rateLimits[fullKey];
  if (!cur || cur.resetAt <= now) {
    store.rateLimits[fullKey] = { count: 1, resetAt: now + windowSeconds * 1000 };
    return 1 > limit;
  }
  cur.count += 1;
  return cur.count > limit;
}

export function isAccountLocked(identifier: string): boolean {
  const store = getStore();
  const now = Date.now();
  if (Object.keys(store.authFailures).length > 1000) {
    for (const [k, v] of Object.entries(store.authFailures)) {
      if (v.lockedUntil > 0 && v.lockedUntil <= now) delete store.authFailures[k];
    }
  }
  const rec = store.authFailures[identifier.trim().toLowerCase()];
  if (!rec) return false;
  if (rec.lockedUntil > now) return true;
  if (rec.lockedUntil > 0) delete store.authFailures[identifier.trim().toLowerCase()];
  return false;
}

export function recordAuthFailure(identifier: string): boolean {
  const store = getStore();
  const key = identifier.trim().toLowerCase();
  const cur = store.authFailures[key] || { count: 0, lockedUntil: 0 };
  cur.count += 1;
  if (cur.count >= 10) {
    cur.lockedUntil = Date.now() + 15 * 60 * 1000;
  }
  store.authFailures[key] = cur;
  return cur.lockedUntil > Date.now();
}

export function clearAuthFailures(identifier: string): void {
  const store = getStore();
  delete store.authFailures[identifier.trim().toLowerCase()];
}

export function logAudit(input: {
  actorId?: string | null;
  actorUsername?: string;
  action: string;
  target?: string;
  ip?: string;
  metadata?: Record<string, unknown>;
}): void {
  const store = getStore();
  store.auditLogs.unshift({
    id: `aud-${crypto.randomUUID().slice(0, 8)}`,
    actorId: input.actorId || null,
    actorUsername: input.actorUsername || "anonymous",
    action: input.action,
    target: input.target || "",
    ip: input.ip || "unknown",
    metadata: input.metadata || {},
    createdAt: new Date().toISOString(),
  });
  if (store.auditLogs.length > 200) {
    store.auditLogs.length = 200;
  }
  persistState(store);
}
