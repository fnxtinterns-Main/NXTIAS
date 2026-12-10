import { NextRequest, NextResponse } from "next/server";
import {
  authenticateAndIssueResponse,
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
    return authenticateAndIssueResponse(req, {
      identifier: data.username || data.email || "",
      password: data.password || "",
      authMethod: "oauth2_password",
    });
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
    setAuthCookies(res, bundle.access_token, bundle.refresh_token, bundle.session_key, req);
    return res;
  }

  return NextResponse.json({ error: "unsupported_grant_type" }, { status: 400 });
}
