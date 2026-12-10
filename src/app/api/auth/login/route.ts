import { NextRequest, NextResponse } from "next/server";
import {
  authenticateCredentials,
  getClientIp,
  issueAuthSessionAndTokens,
  resolvePostLoginRedirect,
  setAuthCookies,
} from "@/lib/auth";
import { hitRateLimit, logAudit } from "@/lib/store";

export async function POST(req: NextRequest) {
  let body: { username?: string; password?: string; next?: string; adminOnly?: boolean } = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const identifier = (body.username || "").trim();
  const password = body.password || "";
  const adminOnly = Boolean(body.adminOnly);

  if (!identifier || !password) {
    return NextResponse.json({ error: "Email/User ID and password are required." }, { status: 400 });
  }

  const ip = getClientIp(req);
  if (
    hitRateLimit("login_ip", ip, 5, 60) ||
    hitRateLimit("login_user", identifier.toLowerCase(), 5, 60)
  ) {
    return NextResponse.json({ error: "Too many login attempts. Please wait a minute." }, { status: 429 });
  }

  const { user, locked } = authenticateCredentials(identifier, password);
  if (!user) {
    return NextResponse.json(
      { error: "Invalid credentials or account temporarily locked." },
      { status: locked ? 429 : 401 }
    );
  }

  if (adminOnly && user.role !== "admin") {
    logAudit({
      actorId: user.id,
      actorUsername: user.username,
      action: "ADMIN_LOGIN_DENIED",
      target: "AdminPortal",
      ip,
      metadata: { role: user.role },
    });
    return NextResponse.json(
      { error: "Administrator access required for this login portal." },
      { status: 403 }
    );
  }

  const bundle = await issueAuthSessionAndTokens(user, "password");
  const redirectUrl = resolvePostLoginRedirect(user.role, body.next || "");

  logAudit({
    actorId: user.id,
    actorUsername: user.username,
    action: adminOnly ? "ADMIN_LOGIN_SUCCESS" : "LOGIN_SUCCESS",
    target: "User",
    ip,
    metadata: { role: user.role, deckUrl: redirectUrl },
  });

  const res = NextResponse.json({ ...bundle, redirect_url: redirectUrl });
  setAuthCookies(res, bundle.access_token, bundle.refresh_token, bundle.session_key);
  return res;
}
