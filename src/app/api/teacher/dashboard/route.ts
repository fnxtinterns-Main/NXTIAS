import { NextRequest, NextResponse } from "next/server";
import { requireDeckApi } from "@/lib/auth";
import { getStore, logAudit, saveStore } from "@/lib/store";

export async function GET(req: NextRequest) {
  const guard = await requireDeckApi(req, "teacher");
  if (guard.errorResponse) return guard.errorResponse;

  const store = getStore();
  return NextResponse.json({
    user: guard.user,
    session_key: guard.sessionKey,
    essays: store.essays,
  });
}

export async function POST(req: NextRequest) {
  const guard = await requireDeckApi(req, "teacher");
  if (guard.errorResponse) return guard.errorResponse;

  let body: { submissionId?: string; mentorNotes?: string } = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const store = getStore();
  const essay = store.essays.find((e) => e.id === body.submissionId);
  if (!essay) {
    return NextResponse.json({ error: "Submission not found." }, { status: 404 });
  }

  essay.mentorNotes = (body.mentorNotes || "").trim();
  essay.status = "Review Completed";
  saveStore();
  logAudit({
    actorId: guard.user.id,
    actorUsername: guard.user.username,
    action: "TEACHER_REVIEW_COMPLETED",
    target: essay.id,
  });

  return NextResponse.json({ success: true, submission: essay });
}
