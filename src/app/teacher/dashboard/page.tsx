"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import DeckShell from "@/components/DeckShell";
import { deckFetch } from "@/lib/client-fetch";
import type { EssaySubmission, PublicUser } from "@/lib/types";

export default function TeacherDashboardPage() {
  const router = useRouter();
  const [user, setUser] = useState<PublicUser | null>(null);
  const [essays, setEssays] = useState<EssaySubmission[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});

  useEffect(() => {
    deckFetch("/api/teacher/dashboard")
      .then(async (res) => {
        if (res.status === 401) {
          router.replace("/login?next=/teacher/dashboard");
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

  const submitReview = async (submissionId: string) => {
    const res = await deckFetch("/api/teacher/dashboard", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ submissionId, mentorNotes: notes[submissionId] || "" }),
    });
    const data = await res.json();
    if (res.ok && data.submission) {
      setEssays((prev) => prev.map((e) => (e.id === submissionId ? data.submission : e)));
    }
  };

  if (!user) {
    return <div className="p-10 text-center text-sm text-gray-600">Verifying Teacher Deck session...</div>;
  }

  return (
    <DeckShell title="NXT IAS" roleLabel="Teacher Deck" expectedRole="teacher" username={user.username}>
      <div className="space-y-6">
        <h1 className="text-2xl font-black text-[#520d1b] font-serif">
          Faculty Mains Review Queue
        </h1>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {essays.map((es) => (
            <div key={es.id} className="bg-white rounded-2xl border-2 border-[#D4AF37]/40 p-5 shadow space-y-3 text-xs">
              <div className="flex justify-between font-bold text-[#520d1b]">
                <span>{es.studentName}</span>
                <span className="text-[#FF7722]">{es.status}</span>
              </div>
              <div className="font-semibold text-gray-800">{es.topic}</div>
              <p className="text-gray-600 line-clamp-3">{es.transcription}</p>
              <textarea
                rows={2}
                value={notes[es.id] ?? es.mentorNotes}
                onChange={(e) => setNotes((prev) => ({ ...prev, [es.id]: e.target.value }))}
                placeholder="Enter faculty mentor feedback..."
                className="w-full px-3 py-2 rounded-lg border border-gray-300"
              />
              <button
                onClick={() => submitReview(es.id)}
                className="px-4 py-2 rounded-lg bg-[#520d1b] text-[#D4AF37] font-bold"
              >
                Save Faculty Review
              </button>
            </div>
          ))}
        </div>
      </div>
    </DeckShell>
  );
}
