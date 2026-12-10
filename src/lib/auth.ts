import crypto from "crypto";
import { SignJWT, jwtVerify } from "jose";
import { NextRequest, NextResponse } from "next/server";
import {
  clearAuthFailures,
  createSession,
  findUserById,
  findUserByIdentifier,
  getDeckUrlForRole,
  isAccountLocked,
  isSessionActive,
  recordAuthFailure,
  toPublicUser,
  verifyPasswordBcrypt,
} from "./store";
import type { PublicUser, UserRecord, UserRole } from "./types";

export const ACCESS_TOKEN_MINUTES = Number(process.env.JWT_ACCESS_MINUTES || "30");
export const REFRESH_TOKEN_DAYS = Number(process.env.JWT_REFRESH_DAYS || "7");

export const ALLOWED_DECK_PREFIXES: Record<UserRole, string[]> = {
  student: ["/student/", "/courses/"],
  teacher: ["/teacher/"],
  admin: ["/manage/"],
};

const g = globalThis as unknown as { __nxtiasJwtSecret?: Uint8Array };

export function getJwtSecretBytes(): Uint8Array {
  const envSecret = (process.env.JWT_SECRET_KEY || "").trim();
  if (envSecret) {
    return new TextEncoder().encode(envSecret);
  }
  if (process.env.NODE_ENV !== "production") {
    if (!g.__nxtiasJwtSecret) {
      g.__nxtiasJwtSecret = crypto.randomBytes(32);
    }
    return g.__nxtiasJwtSecret;
  }
  throw new Error("JWT_SECRET_KEY environment variable is required in production.");
}

export function resolvePostLoginRedirect(role: UserRole, nextUrl = ""): string {
  const defaultUrl = getDeckUrlForRole(role);
  const candidate = (nextUrl || "").trim();
  if (!candidate || !candidate.startsWith("/") || candidate.startsWith("//")) {
    return defaultUrl;
  }
  const allowed = ALLOWED_DECK_PREFIXES[role] || [];
  return allowed.some((p) => candidate.startsWith(p)) ? candidate : defaultUrl;
}

export async function signToken(payload: {
  sub: string;
  username: string;
  role: UserRole;
  session_key: string;
  type: "access" | "refresh";
}): Promise<string> {
  const exp = payload.type === "access" ? `${ACCESS_TOKEN_MINUTES}m` : `${REFRESH_TOKEN_DAYS}d`;
  return new SignJWT({
    ...payload,
    jti: crypto.randomUUID(),
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(exp)
    .sign(getJwtSecretBytes());
}

export interface VerifiedTokenPayload {
  sub: string;
  username: string;
  role: UserRole;
  session_key: string;
  type: "access" | "refresh";
  jti?: string;
}

export async function decodeJwtToken(
  token: string,
  expectedType: "access" | "refresh"
): Promise<{ payload?: VerifiedTokenPayload; error?: string }> {
  if (!token) return { error: "Missing authentication token." };
  try {
    const { payload } = await jwtVerify(token, getJwtSecretBytes(), { algorithms: ["HS256"] });
    if (payload.type !== expectedType) {
      return { error: `Invalid token type; expected '${expectedType}'.` };
    }
    return {
      payload: {
        sub: String(payload.sub || ""),
        username: String(payload.username || ""),
        role: payload.role as UserRole,
        session_key: String(payload.session_key || ""),
        type: expectedType,
        jti: payload.jti ? String(payload.jti) : undefined,
      },
    };
  } catch (err: unknown) {
    const name = err instanceof Error ? err.name : "";
    if (name === "JWTExpired") return { error: "Token has expired." };
    return { error: "Invalid authentication token." };
  }
}

export function authenticateCredentials(
  identifier: string,
  password: string
): { user?: UserRecord; locked: boolean } {
  const norm = identifier.trim().toLowerCase();
  if (isAccountLocked(norm)) {
    return { locked: true };
  }
  const user = findUserByIdentifier(identifier);
  if (!user || !user.isActive || !verifyPasswordBcrypt(password, user.passwordHash)) {
    const lockedNow = recordAuthFailure(norm);
    return { locked: lockedNow };
  }
  clearAuthFailures(norm);
  return { user, locked: false };
}

export async function issueAuthSessionAndTokens(user: UserRecord, authMethod = "password") {
  const session = createSession(user.id, user.role, authMethod, REFRESH_TOKEN_DAYS);
  const accessToken = await signToken({
    sub: user.id,
    username: user.username,
    role: user.role,
    session_key: session.sessionKey,
    type: "access",
  });
  const refreshToken = await signToken({
    sub: user.id,
    username: user.username,
    role: user.role,
    session_key: session.sessionKey,
    type: "refresh",
  });

  return {
    user: toPublicUser(user),
    role: user.role,
    session_key: session.sessionKey,
    access_token: accessToken,
    refresh_token: refreshToken,
    token_type: "Bearer",
    expires_in: ACCESS_TOKEN_MINUTES * 60,
    scope: user.role,
    deck_url: getDeckUrlForRole(user.role),
    auth_method: authMethod,
  };
}

export function setAuthCookies(
  res: NextResponse,
  accessToken: string,
  refreshToken: string,
  sessionKey: string
): void {
  const isProd = process.env.NODE_ENV === "production";
  res.cookies.set("nxtias_access_token", accessToken, {
    httpOnly: true,
    secure: isProd,
    sameSite: "lax",
    maxAge: ACCESS_TOKEN_MINUTES * 60,
    path: "/",
  });
  res.cookies.set("nxtias_refresh_token", refreshToken, {
    httpOnly: true,
    secure: isProd,
    sameSite: "lax",
    maxAge: REFRESH_TOKEN_DAYS * 86400,
    path: "/",
  });
  res.cookies.set("nxtias_session_key", sessionKey, {
    httpOnly: true,
    secure: isProd,
    sameSite: "lax",
    maxAge: REFRESH_TOKEN_DAYS * 86400,
    path: "/",
  });
}

export function clearAuthCookies(res: NextResponse): void {
  res.cookies.delete("nxtias_access_token");
  res.cookies.delete("nxtias_refresh_token");
  res.cookies.delete("nxtias_session_key");
}

export function extractTokenFromRequest(req: NextRequest): string {
  const auth = req.headers.get("authorization") || "";
  if (auth.startsWith("Bearer ")) {
    return auth.slice(7).trim();
  }
  return req.cookies.get("nxtias_access_token")?.value?.trim() || "";
}

export async function authenticateRequest(
  req: NextRequest,
  allowedRoles?: UserRole[]
): Promise<{
  user?: PublicUser;
  sessionKey?: string;
  error?: string;
  status: number;
  redirectTo?: string;
}> {
  const token = extractTokenFromRequest(req);
  const { payload, error } = await decodeJwtToken(token, "access");
  if (error || !payload) {
    return { error: error || "Authentication required.", status: 401 };
  }

  const user = findUserById(payload.sub);
  if (!user || !user.isActive) {
    return { error: "User account is inactive or missing.", status: 401 };
  }

  const cookieSessionKey = req.cookies.get("nxtias_session_key")?.value?.trim();
  if (!payload.session_key || !isSessionActive(payload.session_key, user.id)) {
    return { error: "Session key expired or revoked.", status: 401 };
  }
  if (cookieSessionKey && cookieSessionKey !== payload.session_key) {
    return { error: "Session key mismatch.", status: 401 };
  }
  if (payload.role !== user.role) {
    return { error: "Token role no longer matches account role.", status: 401 };
  }

  const publicUser = toPublicUser(user);
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return {
      user: publicUser,
      sessionKey: payload.session_key,
      error: "Insufficient permissions for this deck.",
      status: 403,
      redirectTo: publicUser.deckUrl,
    };
  }

  return { user: publicUser, sessionKey: payload.session_key, status: 200 };
}

export function getClientIp(req: NextRequest): string {
  const xff = req.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0].trim();
  return req.headers.get("x-real-ip") || "unknown";
}

export async function handleRefreshToken(req: NextRequest, providedRefresh?: string) {
  const refreshToken = (
    providedRefresh ||
    req.cookies.get("nxtias_refresh_token")?.value ||
    ""
  ).trim();

  const { payload, error } = await decodeJwtToken(refreshToken, "refresh");
  if (error || !payload) {
    return NextResponse.json({ error: error || "Invalid refresh token." }, { status: 401 });
  }

  const user = findUserById(payload.sub);
  if (!user || !user.isActive) {
    return NextResponse.json({ error: "User account is inactive or missing." }, { status: 401 });
  }

  const cookieSk = req.cookies.get("nxtias_session_key")?.value?.trim();
  if (!payload.session_key || !isSessionActive(payload.session_key, user.id)) {
    return NextResponse.json({ error: "Session key expired or revoked." }, { status: 401 });
  }
  if (cookieSk && cookieSk !== payload.session_key) {
    return NextResponse.json({ error: "Session key mismatch." }, { status: 401 });
  }
  if (payload.role !== user.role) {
    return NextResponse.json({ error: "Token role no longer matches account role." }, { status: 401 });
  }

  const newAccess = await signToken({
    sub: user.id,
    username: user.username,
    role: user.role,
    session_key: payload.session_key,
    type: "access",
  });

  const res = NextResponse.json({
    user: toPublicUser(user),
    access_token: newAccess,
    refresh_token: refreshToken,
    token_type: "Bearer",
    expires_in: ACCESS_TOKEN_MINUTES * 60,
    scope: user.role,
    session_key: payload.session_key,
    role: user.role,
    deck_url: getDeckUrlForRole(user.role),
  });
  setAuthCookies(res, newAccess, refreshToken, payload.session_key);
  return res;
}

export async function requireDeckApi(req: NextRequest, role: UserRole) {
  const auth = await authenticateRequest(req, [role]);
  if (auth.error || !auth.user) {
    const payload: Record<string, unknown> = { error: auth.error || "Authentication required." };
    if (auth.status === 403 && auth.redirectTo) {
      payload.role = auth.user?.role;
      payload.redirect_to = auth.redirectTo;
    }
    const res = NextResponse.json(payload, { status: auth.status });
    if (auth.status === 403 && auth.redirectTo) {
      res.headers.set("X-Redirect-To", auth.redirectTo);
    }
    return { errorResponse: res };
  }
  return { user: auth.user, sessionKey: auth.sessionKey };
}
