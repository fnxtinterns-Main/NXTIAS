"use client";

import React, { useState } from "react";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { SAMPLE_PRELIMS_QUESTIONS } from "@/lib/mock-data";
import { AlertCircle, BookMarked, Check, Sparkles, Zap } from "lucide-react";

export default function AiPilotPage() {
  const [idx, setIdx] = useState(0);
  const [selected, setSelected] = useState<Record<string, string>>({});
  const [showInsight, setShowInsight] = useState(false);

  const q = SAMPLE_PRELIMS_QUESTIONS[idx];
  const ans = selected[q.id];

  return (
    <div className="min-h-screen flex flex-col bg-[#faf7f2]">
      <Navbar />
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
        <div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#520d1b] text-[#D4AF37] text-xs font-bold uppercase mb-2">
            <Sparkles className="w-3.5 h-3.5 text-[#FF7722]" /> Prelims AI Pilot
          </span>
          <h1 className="text-3xl font-black text-[#520d1b] font-serif">
            Conceptual Prelims Practice &amp; Elimination Engine
          </h1>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-7 bg-white rounded-2xl border-2 border-[#D4AF37]/40 p-6 shadow-lg space-y-6">
            <div className="flex items-center justify-between text-xs border-b border-gray-100 pb-3">
              <span className="font-bold text-[#520d1b]">
                Question {idx + 1} of {SAMPLE_PRELIMS_QUESTIONS.length} • {q.subject}
              </span>
              <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 font-bold">
                {q.difficulty}
              </span>
            </div>

            <p className="text-base font-medium text-gray-900 whitespace-pre-line font-serif">
              {q.question}
            </p>

            <div className="space-y-2.5">
              {q.options.map((opt) => {
                const isSel = ans === opt.key;
                const isCorr = opt.key === q.correctAnswer;
                let cls = "border-gray-200 hover:border-[#D4AF37]";
                if (showInsight && isCorr) cls = "border-emerald-600 bg-emerald-50 font-semibold";
                else if (showInsight && isSel && !isCorr) cls = "border-rose-500 bg-rose-50";
                else if (isSel) cls = "border-[#520d1b] bg-[#520d1b]/5 font-bold";

                return (
                  <button
                    key={opt.key}
                    onClick={() => setSelected((prev) => ({ ...prev, [q.id]: opt.key }))}
                    className={`w-full text-left p-3.5 rounded-xl border-2 flex items-center gap-3 transition ${cls}`}
                  >
                    <span className="w-7 h-7 rounded-full bg-[#520d1b] text-white text-xs font-bold flex items-center justify-center shrink-0">
                      {opt.key}
                    </span>
                    <span className="text-sm">{opt.text}</span>
                    {showInsight && isCorr && <Check className="w-4 h-4 text-emerald-600 ml-auto" />}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-gray-100">
              <div className="flex gap-2">
                <button
                  onClick={() => {
                    setIdx((i) => Math.max(0, i - 1));
                    setShowInsight(false);
                  }}
                  disabled={idx === 0}
                  className="px-3 py-1.5 rounded border text-xs font-semibold disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  onClick={() => {
                    setIdx((i) => Math.min(SAMPLE_PRELIMS_QUESTIONS.length - 1, i + 1));
                    setShowInsight(false);
                  }}
                  disabled={idx === SAMPLE_PRELIMS_QUESTIONS.length - 1}
                  className="px-3 py-1.5 rounded border text-xs font-semibold disabled:opacity-40"
                >
                  Next
                </button>
              </div>

              <button
                onClick={() => setShowInsight(true)}
                className="px-4 py-2 rounded-lg bg-[#520d1b] text-[#D4AF37] font-bold text-xs flex items-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#FF7722]" /> Explain with AI Pilot
              </button>
            </div>
          </div>

          <div className="lg:col-span-5 bg-[#35060F] text-white rounded-2xl border-2 border-[#D4AF37] p-6 shadow-xl space-y-4">
            <h2 className="text-lg font-bold text-[#D4AF37] font-serif">AI Pilot Breakdown</h2>
            {!showInsight ? (
              <p className="text-xs text-gray-300 py-8">
                Select an option and click &quot;Explain with AI Pilot&quot; to inspect the concept, elimination strategy, and UPSC trap alert.
              </p>
            ) : (
              <div className="space-y-3 text-xs">
                <div className="p-3 rounded-lg bg-[#24040A] border border-[#D4AF37]/30">
                  <div className="font-bold text-[#D4AF37] flex items-center gap-1.5 mb-1">
                    <BookMarked className="w-3.5 h-3.5 text-[#FF7722]" /> Core Concept
                  </div>
                  <p className="text-gray-200">{q.aiPilotAnalysis.coreConcept}</p>
                </div>
                <div className="p-3 rounded-lg bg-[#24040A] border border-[#D4AF37]/30">
                  <div className="font-bold text-[#D4AF37] flex items-center gap-1.5 mb-1">
                    <Zap className="w-3.5 h-3.5 text-[#FF7722]" /> Elimination Strategy
                  </div>
                  <p className="text-gray-200">{q.aiPilotAnalysis.eliminationStrategy}</p>
                </div>
                <div className="p-3 rounded-lg bg-[#24040A] border border-rose-900/60">
                  <div className="font-bold text-rose-300 flex items-center gap-1.5 mb-1">
                    <AlertCircle className="w-3.5 h-3.5 text-rose-400" /> Trap Alert
                  </div>
                  <p className="text-gray-200">{q.aiPilotAnalysis.commonTrap}</p>
                </div>
                <div className="text-[11px] text-[#D4AF37] font-mono">
                  Reference: {q.aiPilotAnalysis.standardReference}
                </div>
              </div>
            )}
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
