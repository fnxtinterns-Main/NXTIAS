"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import DeckShell from "@/components/DeckShell";
import { deckFetch } from "@/lib/client-fetch";
import type { EssaySubmission, PublicUser } from "@/lib/types";
import { FileText, Send } from "lucide-react";

export default function StudentDashboardPage() {
  const router = useRouter();
  const [user, setUser] = useState<PublicUser | null>(null);
  const [essays, setEssays] = useState<EssaySubmission[]>([]);
  const [topic, setTopic] = useState("Digital Public Infrastructure (DPI) & Inclusive Governance");
  const [transcription, setTranscription] = useState("");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    deckFetch("/api/student/dashboard")
      .then(async (res) => {
        if (res.status === 401) {
          router.replace("/login?next=/student/dashboard");
          return null;
        }
        const data = await res.json();
        if (res.status === 403) {
          router.replace(data.redirect_to || "/login");
          return null;
        }
        return data;
      })
      .then((data) => {
        if (data) {
          setUser(data.user);
          setEssays(data.essays || []);
        }
      });
  }, [router]);

  const submitEssay = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg("");
    const res = await deckFetch("/api/student/dashboard", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ topic, paperType: "GS-2", transcription }),
    });
    const data = await res.json();
    if (res.ok && data.submission) {
      setEssays((prev) => [data.submission, ...prev]);
      setTranscription("");
      setMsg("Answer submitted and AI rubric report generated.");
    } else {
      setMsg(data.error || "Submission failed.");
    }
  };

  if (!user) {
    return <div className="p-10 text-center text-sm text-gray-600">Verifying Student Deck session...</div>;
  }

  return (
    <DeckShell title="NXT IAS" roleLabel="Student Deck" expectedRole="student" username={user.username}>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form onSubmit={submitEssay} className="lg:col-span-5 bg-white rounded-2xl border-2 border-[#D4AF37]/40 p-6 shadow space-y-4">
          <h1 className="text-xl font-black text-[#520d1b] font-serif flex items-center gap-2">
            <FileText className="w-5 h-5 text-[#FF7722]" /> Submit Mains Answer
          </h1>
          {msg && <p className="text-xs font-semibold text-emerald-700 bg-emerald-50 p-2 rounded">{msg}</p>}
          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">Topic</label>
            <input
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-gray-300 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">Answer Draft</label>
            <textarea
              required
              rows={5}
              value={transcription}
              onChange={(e) => setTranscription(e.target.value)}
              placeholder="Write your UPSC Mains answer here..."
              className="w-full px-3 py-2 rounded-lg border border-gray-300 text-xs"
            />
          </div>
          <button
            type="submit"
            className="w-full py-2.5 rounded-lg bg-[#520d1b] text-[#D4AF37] font-bold text-xs flex items-center justify-center gap-1.5"
          >
            <Send className="w-3.5 h-3.5 text-[#FF7722]" /> Evaluate with AI Pilot
          </button>
        </form>

        <div className="lg:col-span-7 space-y-4">
          <h2 className="text-lg font-black text-[#520d1b] font-serif">My Mains Submissions</h2>
          {essays.map((es) => (
            <div key={es.id} className="bg-white rounded-xl border border-[#D4AF37]/40 p-4 shadow-sm space-y-2 text-xs">
              <div className="flex justify-between font-bold text-[#520d1b]">
                <span>{es.topic}</span>
                <span className="text-[#FF7722]">
                  {es.aiReport.overallScore} / {es.aiReport.maxScore}
                </span>
              </div>
              <p className="text-gray-600">Status: {es.status}</p>
              {es.mentorNotes && (
                <p className="p-2 rounded bg-[#faf7f2] border-l-2 border-[#FF7722] text-gray-800">
                  Mentor: {es.mentorNotes}
                </p>
              )}
            </div>
          ))}
        </div>
      </div>
    </DeckShell>
  );
}
