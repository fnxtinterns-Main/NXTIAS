import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const auth = await authenticateRequest(req, ["student", "teacher", "admin"]);
  if (auth.error || !auth.user) {
    return NextResponse.json({ authenticated: false, error: auth.error }, { status: auth.status });
  }
  return NextResponse.json({
    authenticated: true,
    role: auth.user.role,
    session_key: auth.sessionKey,
    deck_url: auth.user.deckUrl,
  });
}
