import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getOAuthAuthorizeUrl, getOAuthRedirectUri, isOAuthConfigured } from "@/lib/oauth";

export async function GET(req: NextRequest) {
  if (!isOAuthConfigured()) {
    const url = new URL("/login", req.url);
    url.searchParams.set("error", "OAuth 2.0 is not configured in this environment.");
    return NextResponse.redirect(url);
  }

  const state = crypto.randomBytes(24).toString("base64url");
  const nextUrl = (req.nextUrl.searchParams.get("next") || "").trim();
  const params = new URLSearchParams({
    client_id: (process.env.OAUTH_CLIENT_ID || "").trim(),
    redirect_uri: getOAuthRedirectUri(req.nextUrl.origin),
    response_type: "code",
    scope: (process.env.OAUTH_SCOPE || "openid email profile").trim(),
    state,
    access_type: "offline",
    prompt: "select_account",
  });

  const authUrl = getOAuthAuthorizeUrl();
  const sep = authUrl.includes("?") ? "&" : "?";
  const res = NextResponse.redirect(`${authUrl}${sep}${params.toString()}`);
  const isProd = process.env.NODE_ENV === "production";
  res.cookies.set("nxtias_oauth_state", state, {
    httpOnly: true,
    secure: isProd,
    sameSite: "lax",
    maxAge: 600,
    path: "/",
  });
  if (nextUrl) {
    res.cookies.set("nxtias_oauth_next", nextUrl, {
      httpOnly: true,
      secure: isProd,
      sameSite: "lax",
      maxAge: 600,
      path: "/",
    });
  }
  return res;
}
