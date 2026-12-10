export function isOAuthConfigured(): boolean {
  return Boolean(
    (process.env.OAUTH_CLIENT_ID || "").trim() &&
      (process.env.OAUTH_CLIENT_SECRET || "").trim()
  );
}

export function getOAuthAuthorizeUrl(): string {
  return (process.env.OAUTH_AUTHORIZE_URL || "https://accounts.google.com/o/oauth2/v2/auth").trim();
}

export function getOAuthTokenUrl(): string {
  return (process.env.OAUTH_TOKEN_URL || "https://oauth2.googleapis.com/token").trim();
}

export function getOAuthUserinfoUrl(): string {
  return (process.env.OAUTH_USERINFO_URL || "https://openidconnect.googleapis.com/v1/userinfo").trim();
}

export function getOAuthRedirectUri(origin: string): string {
  const configured = (process.env.OAUTH_REDIRECT_URI || "").trim();
  if (configured) return configured;
  return `${origin.replace(/\/$/, "")}/api/oauth/callback`;
}

export async function exchangeOAuthCodeForEmail(
  code: string,
  redirectUri: string
): Promise<{ email?: string; error?: string }> {
  if (!isOAuthConfigured()) {
    return { error: "OAuth 2.0 is not configured on this server." };
  }
  if (!code) {
    return { error: "Missing OAuth authorization code." };
  }

  try {
    const tokenRes = await fetch(getOAuthTokenUrl(), {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: (process.env.OAUTH_CLIENT_ID || "").trim(),
        client_secret: (process.env.OAUTH_CLIENT_SECRET || "").trim(),
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!tokenRes.ok) {
      return { error: "Failed to exchange OAuth authorization code." };
    }
    const tokenJson = (await tokenRes.json()) as { access_token?: string };
    const providerToken = (tokenJson.access_token || "").trim();
    if (!providerToken) {
      return { error: "OAuth provider did not return an access token." };
    }

    const userinfoRes = await fetch(getOAuthUserinfoUrl(), {
      headers: { Authorization: `Bearer ${providerToken}` },
      signal: AbortSignal.timeout(10000),
    });
    if (!userinfoRes.ok) {
      return { error: "Failed to retrieve verified profile from OAuth provider." };
    }
    const info = (await userinfoRes.json()) as { email?: string; email_verified?: boolean };
    const email = (info.email || "").trim().toLowerCase();
    if (!email || info.email_verified !== true) {
      return { error: "OAuth account must have a verified email address." };
    }
    return { email };
  } catch {
    return { error: "Unable to reach OAuth 2.0 identity provider." };
  }
}
