import { NextRequest, NextResponse } from "next/server";
import { authenticateAndIssueResponse } from "@/lib/auth";

export async function POST(req: NextRequest) {
  let body: { username?: string; password?: string; next?: string; adminOnly?: boolean } = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  return authenticateAndIssueResponse(req, {
    identifier: body.username || "",
    password: body.password || "",
    adminOnly: Boolean(body.adminOnly),
    nextUrl: body.next || "",
    authMethod: "password",
  });
}
