import { NextRequest, NextResponse } from "next/server";
import {
  authenticateCredentials,
  getClientIp,
  handleRefreshToken,
  issueAuthSessionAndTokens,
  setAuthCookies,
} from "@/lib/auth";
import { exchangeOAuthCodeForEmail, getOAuthRedirectUri } from "@/lib/oauth";
import { findUserByIdentifier, hitRateLimit } from "@/lib/store";

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  if (hitRateLimit("oauth_token_ip", ip, 10, 60)) {
    return NextResponse.json({ error: "too_many_requests" }, { status: 429 });
  }

  let data: Record<string, string> = {};
  const contentType = req.headers.get("content-type") || "";
  if (contentType.includes("application/x-www-form-urlencoded")) {
    const text = await req.text();
    data = Object.fromEntries(new URLSearchParams(text).entries());
  } else {
    try {
      data = await req.json();
    } catch {
      return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    }
  }

  const grantType = (data.grant_type || "").trim();

  if (grantType === "refresh_token") {
    return handleRefreshToken(req, data.refresh_token);
  }

  if (grantType === "password") {
    const identifier = (data.username || data.email || "").trim();
    const password = data.password || "";
    if (!identifier || !password) {
      return NextResponse.json(
        { error: "invalid_request", error_description: "Username and password required." },
        { status: 400 }
      );
    }
    if (hitRateLimit("login_user", identifier.toLowerCase(), 5, 60)) {
      return NextResponse.json(
        { error: "invalid_grant", error_description: "Too many login attempts." },
        { status: 429 }
      );
    }
    const { user, locked } = authenticateCredentials(identifier, password);
    if (!user) {
      return NextResponse.json(
        { error: "invalid_grant", error_description: "Invalid credentials or account locked." },
        { status: locked ? 429 : 401 }
      );
    }
    const bundle = await issueAuthSessionAndTokens(user, "oauth2_password");
    const res = NextResponse.json(bundle);
    setAuthCookies(res, bundle.access_token, bundle.refresh_token, bundle.session_key);
    return res;
  }

  if (grantType === "authorization_code") {
    const code = (data.code || "").trim();
    const redirectUri = (data.redirect_uri || getOAuthRedirectUri(req.nextUrl.origin)).trim();
    const { email, error } = await exchangeOAuthCodeForEmail(code, redirectUri);
    if (error || !email) {
      return NextResponse.json(
        { error: "invalid_grant", error_description: error || "OAuth verification failed." },
        { status: 401 }
      );
    }
    const user = findUserByIdentifier(email);
    if (!user || !user.isActive) {
      return NextResponse.json(
        { error: "invalid_grant", error_description: "No active account for email." },
        { status: 401 }
      );
    }
    const bundle = await issueAuthSessionAndTokens(user, "oauth2");
    const res = NextResponse.json(bundle);
    setAuthCookies(res, bundle.access_token, bundle.refresh_token, bundle.session_key);
    return res;
  }

  return NextResponse.json({ error: "unsupported_grant_type" }, { status: 400 });
}
