import { NextRequest, NextResponse } from "next/server";
import { jwtVerify } from "jose";

type UserRole = "student" | "teacher" | "admin";

const DECK_BY_ROLE: Record<UserRole, string> = {
  student: "/student/dashboard",
  teacher: "/teacher/dashboard",
  admin: "/manage/dashboard",
};

function requiredRoleForPath(pathname: string): UserRole | null {
  if (pathname.startsWith("/student") || pathname.startsWith("/api/student")) return "student";
  if (pathname.startsWith("/teacher") || pathname.startsWith("/api/teacher")) return "teacher";
  if (pathname.startsWith("/manage") || pathname.startsWith("/api/manage")) return "admin";
  return null;
}

function getSecret(): Uint8Array | null {
  const secret = (process.env.JWT_SECRET_KEY || "").trim();
  if (!secret) return null;
  return new TextEncoder().encode(secret);
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const requiredRole = requiredRoleForPath(pathname);
  if (!requiredRole) {
    return NextResponse.next();
  }

  const isApi = pathname.startsWith("/api/") || (req.headers.get("accept") || "").includes("application/json");
  const authHeader = req.headers.get("authorization") || "";
  const token = authHeader.startsWith("Bearer ")
    ? authHeader.slice(7).trim()
    : req.cookies.get("nxtias_access_token")?.value?.trim() || "";

  if (!token) {
    if (isApi) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }
    const loginUrl = new URL("/login", req.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  const secretBytes = getSecret();
  if (!secretBytes) {
    // In dev without JWT_SECRET_KEY in env, Node.js route/server handlers still enforce full verification
    return NextResponse.next();
  }

  try {
    const { payload } = await jwtVerify(token, secretBytes, { algorithms: ["HS256"] });
    const role = payload.role as UserRole;
    const sessionKey = String(payload.session_key || "");
    const cookieSessionKey = req.cookies.get("nxtias_session_key")?.value?.trim();

    if (payload.type !== "access" || !sessionKey || (cookieSessionKey && cookieSessionKey !== sessionKey)) {
      if (isApi) {
        return NextResponse.json({ error: "Invalid or expired session." }, { status: 401 });
      }
      const loginUrl = new URL("/login", req.url);
      loginUrl.searchParams.set("next", pathname);
      return NextResponse.redirect(loginUrl);
    }

    if (role !== requiredRole) {
      const ownDeck = DECK_BY_ROLE[role] || "/login";
      if (isApi) {
        const res = NextResponse.json(
          { error: "Insufficient permissions for this deck.", role, redirect_to: ownDeck },
          { status: 403 }
        );
        res.headers.set("X-Redirect-To", ownDeck);
        return res;
      }
      const forbiddenUrl = new URL("/403", req.url);
      forbiddenUrl.searchParams.set("deck", ownDeck);
      const res = NextResponse.rewrite(forbiddenUrl, { status: 403 });
      res.headers.set("X-Redirect-To", ownDeck);
      return res;
    }

    return NextResponse.next();
  } catch {
    if (isApi) {
      return NextResponse.json({ error: "Invalid or expired authentication token." }, { status: 401 });
    }
    const loginUrl = new URL("/login", req.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }
}

export const config = {
  matcher: [
    "/student/:path*",
    "/teacher/:path*",
    "/manage/:path*",
    "/api/student/:path*",
    "/api/teacher/:path*",
    "/api/manage/:path*",
  ],
};
