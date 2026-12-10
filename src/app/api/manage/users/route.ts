import { NextRequest, NextResponse } from "next/server";
import { getClientIp, requireDeckApi } from "@/lib/auth";
import { createManagedUser, getStore, logAudit, toPublicUser } from "@/lib/store";
import type { UserRole } from "@/lib/types";

export async function GET(req: NextRequest) {
  const guard = await requireDeckApi(req, "admin");
  if (guard.errorResponse) return guard.errorResponse;

  const store = getStore();
  return NextResponse.json({
    user: guard.user,
    session_key: guard.sessionKey,
    // Strictly sanitized via toPublicUser: passwordHash is never returned
    users: store.users.map(toPublicUser),
    auditLogs: store.auditLogs.slice(0, 50),
    stats: {
      totalUsers: store.users.length,
      totalEssays: store.essays.length,
      activeSessions: Object.keys(store.sessions).length,
    },
  });
}

export async function POST(req: NextRequest) {
  const guard = await requireDeckApi(req, "admin");
  if (guard.errorResponse) return guard.errorResponse;

  let body: {
    username?: string;
    email?: string;
    fullName?: string;
    role?: UserRole;
    password?: string;
  } = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const rawRole = String(body.role || "").trim().toLowerCase();
  if (rawRole !== "student" && rawRole !== "teacher") {
    return NextResponse.json({ error: "Role must be 'student' or 'teacher'." }, { status: 400 });
  }
  const role: UserRole = rawRole;
  const result = createManagedUser({
    username: body.username || "",
    email: body.email || "",
    fullName: body.fullName || "",
    role,
    password: body.password || "",
  });

  if (result.error || !result.user) {
    return NextResponse.json({ error: result.error || "Unable to create user." }, { status: 400 });
  }

  logAudit({
    actorId: guard.user.id,
    actorUsername: guard.user.username,
    action: "ADMIN_USER_CREATED",
    target: result.user.id,
    ip: getClientIp(req),
    metadata: { role: result.user.role },
  });

  return NextResponse.json({ success: true, user: toPublicUser(result.user) }, { status: 201 });
}
