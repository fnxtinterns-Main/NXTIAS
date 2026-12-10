import { NextRequest, NextResponse } from "next/server";
import { clearAuthCookies, decodeJwtToken, extractTokenFromRequest } from "@/lib/auth";
import { revokeSession } from "@/lib/store";

export async function POST(req: NextRequest) {
  const token = extractTokenFromRequest(req);
  if (token) {
    const { payload } = await decodeJwtToken(token, "access");
    if (payload?.session_key) {
      revokeSession(payload.session_key);
    }
  }
  const cookieSk = req.cookies.get("nxtias_session_key")?.value?.trim();
  if (cookieSk) {
    revokeSession(cookieSk);
  }
  const res = NextResponse.json({ success: true });
  clearAuthCookies(res);
  return res;
}
