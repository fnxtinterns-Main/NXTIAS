import { NextRequest, NextResponse } from "next/server";
import { requireDeckApi } from "@/lib/auth";
import { SAMPLE_PRELIMS_QUESTIONS } from "@/lib/mock-data";
import { getStore } from "@/lib/store";

export async function GET(req: NextRequest) {
  const guard = await requireDeckApi(req, "student");
  if (guard.errorResponse) return guard.errorResponse;

  const store = getStore();
  const myEssays = store.essays.filter(
    (e) => e.studentId === guard.user.id || e.studentId === "demo-student"
  );
  return NextResponse.json({
    user: guard.user,
    session_key: guard.sessionKey,
    prelims_count: SAMPLE_PRELIMS_QUESTIONS.length,
    essays: myEssays,
  });
}

export async function POST(req: NextRequest) {
  const guard = await requireDeckApi(req, "student");
  if (guard.errorResponse) return guard.errorResponse;

  let body: { topic?: string; paperType?: string; transcription?: string } = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const text = (body.transcription || "").trim();
  if (!text) {
    return NextResponse.json({ error: "Answer text is required." }, { status: 400 });
  }

  const store = getStore();
  const sub = {
    id: `sub-${Date.now()}`,
    studentId: guard.user.id,
    studentName: guard.user.fullName,
    topic: (body.topic || "Digital Public Infrastructure (DPI)").trim(),
    paperType: (body.paperType || "GS-2").trim(),
    wordCount: text.split(/\s+/).length,
    transcription: text,
    status: "Awaiting mentor review" as const,
    mentorNotes: "",
    aiReport: {
      overallScore: 9.8,
      maxScore: 15,
      grade: "A (Interview Call Range)",
      dimensionScores: {
        structureIntroConclusion: 20,
        contentDepthAndDiversity: 20,
        constitutionalAndFactualAccuracy: 21,
        flowAndPresentation: 19,
      },
      strengths: ["Crisp structure with clear constitutional framing."],
      improvements: ["Add a margin flowchart and one Supreme Court precedent."],
    },
    createdAt: new Date().toISOString(),
  };
  store.essays.unshift(sub);
  return NextResponse.json({ success: true, submission: sub }, { status: 201 });
}
