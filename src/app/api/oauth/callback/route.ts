import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  getClientIp,
  issueAuthSessionAndTokens,
  resolvePostLoginRedirect,
  setAuthCookies,
} from "@/lib/auth";
import { exchangeOAuthCodeForEmail, getOAuthRedirectUri } from "@/lib/oauth";
import { findUserByIdentifier, logAudit } from "@/lib/store";

export async function GET(req: NextRequest) {
  const expectedState = req.cookies.get("nxtias_oauth_state")?.value || "";
  const returnedState = (req.nextUrl.searchParams.get("state") || "").trim();
  const nextUrl = req.cookies.get("nxtias_oauth_next")?.value || "";
  const ip = getClientIp(req);

  const failRedirect = (msg: string) => {
    const u = new URL("/login", req.url);
    u.searchParams.set("error", msg);
    const r = NextResponse.redirect(u);
    r.cookies.delete("nxtias_oauth_state");
    r.cookies.delete("nxtias_oauth_next");
    return r;
  };

  if (
    !expectedState ||
    !returnedState ||
    expectedState.length !== returnedState.length ||
    !crypto.timingSafeEqual(Buffer.from(expectedState), Buffer.from(returnedState))
  ) {
    logAudit({ action: "OAUTH_LOGIN_FAILED", target: "OAuth", ip, metadata: { reason: "invalid_state" } });
    return failRedirect("Invalid or expired OAuth state.");
  }

  const code = (req.nextUrl.searchParams.get("code") || "").trim();
  const { email, error } = await exchangeOAuthCodeForEmail(code, getOAuthRedirectUri(req.nextUrl.origin));
  if (error || !email) {
    logAudit({ action: "OAUTH_LOGIN_FAILED", target: "OAuth", ip, metadata: { reason: error || "no_email" } });
    return failRedirect(error || "OAuth verification failed.");
  }

  const user = findUserByIdentifier(email);
  if (!user || !user.isActive) {
    logAudit({ action: "OAUTH_LOGIN_FAILED", target: "OAuth", ip, metadata: { reason: "unknown_account" } });
    return failRedirect("No active NXT IAS account is associated with this verified email.");
  }

  const bundle = await issueAuthSessionAndTokens(user, "oauth2");
  const targetUrl = resolvePostLoginRedirect(user.role, nextUrl);

  logAudit({
    actorId: user.id,
    actorUsername: user.username,
    action: "OAUTH_LOGIN_SUCCESS",
    target: "User",
    ip,
    metadata: { role: user.role, deckUrl: targetUrl },
  });

  const res = NextResponse.redirect(new URL(targetUrl, req.url));
  res.cookies.delete("nxtias_oauth_state");
  res.cookies.delete("nxtias_oauth_next");
  setAuthCookies(res, bundle.access_token, bundle.refresh_token, bundle.session_key, req);
  return res;
}
