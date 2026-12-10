import { NextResponse } from "next/server";
import { getStore } from "@/lib/store";

export async function GET() {
  getStore(); // Ensures one-time .env Admin bootstrap runs on health check if needed
  return NextResponse.json({ status: "ok", runtime: "nodejs", service: "nxt-ias" });
}
