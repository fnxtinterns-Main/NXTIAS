import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const auth = await authenticateRequest(req);
  if (auth.error || !auth.user) {
    return NextResponse.json({ error: auth.error || "Unauthorized" }, { status: auth.status });
  }
  return NextResponse.json({
    user: auth.user,
    session_key: auth.sessionKey,
    deck_url: auth.user.deckUrl,
  });
}
