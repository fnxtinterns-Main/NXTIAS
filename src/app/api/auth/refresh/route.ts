import { NextRequest } from "next/server";
import { handleRefreshToken } from "@/lib/auth";

export async function POST(req: NextRequest) {
  let body: { refresh_token?: string } = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }
  return handleRefreshToken(req, body.refresh_token);
}
