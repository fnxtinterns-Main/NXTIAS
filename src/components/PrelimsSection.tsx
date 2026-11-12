'use client';

import React, { useState } from 'react';
import { 
  Sparkles, 
  HelpCircle, 
  Check, 
  AlertCircle, 
  BookMarked, 
  Compass, 
  Zap, 
  ChevronRight, 
  RotateCcw,
  Server
} from 'lucide-react';
import { SAMPLE_PRELIMS_QUESTIONS } from '@/lib/mock-data';
import { PrelimsQuestion } from '@/lib/types';

interface PrelimsSectionProps {
  openAwsModal: () => void;
}

export default function PrelimsSection({ openAwsModal }: PrelimsSectionProps) {
  const [questions, setQuestions] = useState<PrelimsQuestion[]>(SAMPLE_PRELIMS_QUESTIONS);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, 'A' | 'B' | 'C' | 'D'>>({});
  const [showAiAnalysis, setShowAiAnalysis] = useState(false);
  const [cbtSubmitLoading, setCbtSubmitLoading] = useState(false);
  const [cbtResult, setCbtResult] = useState<any>(null);
  const [activeSubject, setActiveSubject] = useState('All');

  const currentQ = questions[currentIdx];
  const selectedAns = selectedAnswers[currentQ?.id];
  const isAnswered = !!selectedAns;
  const isCorrect = isAnswered && selectedAns === currentQ.correctAnswer;

  const handleSelectOption = (key: 'A' | 'B' | 'C' | 'D') => {
    setSelectedAnswers(prev => ({ ...prev, [currentQ.id]: key }));
  };

  const handleNext = () => {
    if (currentIdx < questions.length - 1) {
      setCurrentIdx(prev => prev + 1);
      setShowAiAnalysis(false);
      setCbtResult(null);
    }
  };

  const handlePrev = () => {
    if (currentIdx > 0) {
      setCurrentIdx(prev => prev - 1);
      setShowAiAnalysis(false);
      setCbtResult(null);
    }
  };

  // Submit via the AWS SQS CBT Buffer API
  const handleCbtBufferSubmit = async () => {
    setCbtSubmitLoading(true);
    setCbtResult(null);
    try {
      const res = await fetch('/api/cbt-buffer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          examId: 'UPSC-PRELIMS-2026-MOCK-GS1',
          answers: selectedAnswers,
        })
      });
      const data = await res.json();
      setCbtResult(data);
      setShowAiAnalysis(true);
    } catch (err) {
      console.error(err);
    } finally {
      setCbtSubmitLoading(false);
    }
  };

  const subjects = ['All', 'Polity & Governance', 'Economy', 'Environment & Ecology'];

  const filteredQuestions = activeSubject === 'All' 
    ? SAMPLE_PRELIMS_QUESTIONS 
    : SAMPLE_PRELIMS_QUESTIONS.filter(q => q.subject.toLowerCase().includes(activeSubject.toLowerCase().split(' ')[0]));

  const changeSubject = (sub: string) => {
    setActiveSubject(sub);
    const newQs = sub === 'All' 
      ? SAMPLE_PRELIMS_QUESTIONS 
      : SAMPLE_PRELIMS_QUESTIONS.filter(q => q.subject.toLowerCase().includes(sub.toLowerCase().split(' ')[0]));
    setQuestions(newQs.length > 0 ? newQs : SAMPLE_PRELIMS_QUESTIONS);
    setCurrentIdx(0);
    setShowAiAnalysis(false);
    setCbtResult(null);
  };

  return (
    <section id="ai-pilot" className="py-16 bg-[#faf7f2] text-[#241416] border-b border-[#d4af37]/30">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        
        {/* Section Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between mb-10 pb-6 border-b border-[#d4af37]/30">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#520d1b] text-white text-xs font-bold uppercase tracking-wider mb-3">
              <Sparkles className="w-3.5 h-3.5 text-[#ff7722]" />
              <span>Pillar 1: Prelims Mastery</span>
            </div>
            <h2 className="text-3xl sm:text-4xl font-black text-[#520d1b] font-serif">
              Prelims AI Pilot
            </h2>
            <p className="mt-2 text-sm sm:text-base text-gray-700 max-w-2xl">
              Don't just memorize — let the AI Pilot deconstruct UPSC's complex phrasing, reveal the elimination heuristics used by AIR 1-50, and inoculate you against tricky distractors.
            </p>
          </div>

          <div className="mt-4 md:mt-0 flex items-center gap-2">
            <button
              onClick={openAwsModal}
              className="px-3 py-1.5 rounded-lg border border-[#d4af37] bg-white text-xs font-semibold text-[#520d1b] hover:bg-[#faf7f2] flex items-center gap-1.5 shadow-sm"
            >
              <Server className="w-3.5 h-3.5 text-[#ff7722]" />
              <span>AWS SQS CBT Buffer Live</span>
            </button>
          </div>
        </div>

        {/* Subject Filter Pills */}
        <div className="flex items-center gap-2 overflow-x-auto pb-4 mb-6">
          <span className="text-xs font-bold text-gray-500 uppercase tracking-wider mr-2">Subject:</span>
          {subjects.map((sub) => (
            <button
              key={sub}
              onClick={() => changeSubject(sub)}
              className={`px-4 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all ${
                activeSubject === sub
                  ? 'bg-[#520d1b] text-[#d4af37] shadow'
                  : 'bg-white text-gray-700 hover:bg-gray-100 border border-gray-200'
              }`}
            >
              {sub}
            </button>
          ))}
        </div>

        {/* Question & AI Pilot Simulator Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          
          {/* Left Column: Interactive UPSC Question Card */}
          <div className="lg:col-span-7 bg-white rounded-2xl border-2 border-[#d4af37]/40 shadow-xl p-6 sm:p-8 flex flex-col justify-between">
            <div>
              {/* Question Meta Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-gray-100 mb-6">
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-1 rounded bg-[#f4ede1] text-[#520d1b] font-bold text-xs">
                    Question {currentIdx + 1} of {questions.length}
                  </span>
                  <span className="text-xs text-gray-500 font-medium">
                    {currentQ.subject}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`text-[11px] font-bold px-2 py-0.5 rounded ${
                    currentQ.difficulty === 'UPSC Tough' 
                      ? 'bg-red-50 text-red-700 border border-red-200' 
                      : 'bg-amber-50 text-amber-800 border border-amber-200'
                  }`}>
                    {currentQ.difficulty}
                  </span>
                  <span className="text-[11px] text-gray-400 bg-gray-50 px-2 py-0.5 rounded">
                    {currentQ.yearReference}
                  </span>
                </div>
              </div>

              {/* Question Text */}
              <div className="text-base sm:text-lg font-medium text-gray-900 leading-relaxed whitespace-pre-line mb-8 font-serif">
                {currentQ.question}
              </div>

              {/* Options */}
              <div className="space-y-3 mb-8">
                {currentQ.options.map((opt) => {
                  const isSelected = selectedAns === opt.key;
                  const isThisCorrect = opt.key === currentQ.correctAnswer;
                  
                  let optionStyle = 'border-gray-200 bg-[#fffdfa] hover:border-[#d4af37] text-gray-800';
                  
                  if (showAiAnalysis) {
                    if (isThisCorrect) {
                      optionStyle = 'border-emerald-600 bg-emerald-50 text-emerald-950 font-semibold ring-2 ring-emerald-500/20';
                    } else if (isSelected && !isThisCorrect) {
                      optionStyle = 'border-rose-500 bg-rose-50 text-rose-950 font-semibold';
                    }
                  } else if (isSelected) {
                    optionStyle = 'border-[#520d1b] bg-[#520d1b]/5 text-[#520d1b] font-bold ring-2 ring-[#520d1b]/20';
                  }

                  return (
                    <button
                      key={opt.key}
                      onClick={() => handleSelectOption(opt.key)}
                      className={`w-full text-left p-4 rounded-xl border-2 transition-all flex items-start gap-3.5 ${optionStyle}`}
                    >
                      <span className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                        isSelected 
                          ? 'bg-[#520d1b] text-white' 
                          : 'bg-gray-100 text-gray-700'
                      }`}>
                        {opt.key}
                      </span>
                      <span className="text-sm sm:text-base pt-0.5 leading-snug">
                        {opt.text}
                      </span>
                      {showAiAnalysis && isThisCorrect && (
                        <Check className="w-5 h-5 text-emerald-600 ml-auto shrink-0 mt-0.5" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Bottom Actions Bar */}
            <div className="pt-6 border-t border-gray-100 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <button
                  onClick={handlePrev}
                  disabled={currentIdx === 0}
                  className="px-3 py-1.5 rounded-lg border border-gray-300 text-xs font-semibold disabled:opacity-40 disabled:cursor-not-allowed hover:bg-gray-50"
                >
                  Previous
                </button>
                <button
                  onClick={handleNext}
                  disabled={currentIdx === questions.length - 1}
                  className="px-3 py-1.5 rounded-lg border border-gray-300 text-xs font-semibold disabled:opacity-40 disabled:cursor-not-allowed hover:bg-gray-50"
                >
                  Next
                </button>
              </div>

              <div className="flex items-center gap-2">
                {isAnswered && !showAiAnalysis && (
                  <button
                    onClick={() => setShowAiAnalysis(true)}
                    className="px-4 py-2 rounded-lg bg-[#520d1b] text-[#d4af37] font-bold text-xs sm:text-sm hover:bg-[#380f1a] transition flex items-center gap-1.5 shadow"
                  >
                    <Sparkles className="w-4 h-4 text-[#ff7722]" />
                    <span>Explain with AI Pilot</span>
                  </button>
                )}

                <button
                  onClick={handleCbtBufferSubmit}
                  disabled={!isAnswered || cbtSubmitLoading}
                  className="px-4 py-2 rounded-lg bg-gradient-to-r from-[#d4af37] to-[#c49a26] text-[#380f1a] font-bold text-xs sm:text-sm hover:brightness-105 transition flex items-center gap-1.5 shadow disabled:opacity-50"
                  title="Test AWS SQS Queue Ingestion Buffer"
                >
                  <Server className="w-4 h-4" />
                  <span>{cbtSubmitLoading ? 'Pushing to AWS SQS...' : 'Submit via SQS Buffer'}</span>
                </button>
              </div>
            </div>

            {/* Live CBT Buffer Feedback Toast */}
            {cbtResult && (
              <div className="mt-4 p-3 bg-emerald-50 border border-emerald-300 rounded-lg text-xs text-emerald-900 flex items-center justify-between animate-fadeIn">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
                  <span>
                    <strong>AWS SQS Decoupled Ingestion:</strong> Enqueued message in <strong>{cbtResult.p95LatencyMs}ms</strong> (Protected Aurora Postgres DB).
                  </span>
                </div>
                <span className="text-[11px] font-mono text-emerald-700 bg-white px-2 py-0.5 rounded border border-emerald-200">
                  Queue Depth: {cbtResult.queueDepth}
                </span>
              </div>
            )}
          </div>

          {/* Right Column: AI Pilot Breakdown Console */}
          <div className="lg:col-span-5 flex flex-col">
            <div className="bg-gradient-to-b from-[#380f1a] to-[#24060e] text-white rounded-2xl border-2 border-[#d4af37] p-6 shadow-2xl flex-1 flex flex-col justify-between">
              
              <div>
                <div className="flex items-center justify-between pb-4 border-b border-[#d4af37]/30 mb-6">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-lg bg-[#520d1b] border border-[#d4af37] flex items-center justify-center">
                      <Sparkles className="w-5 h-5 text-[#ff7722]" />
                    </div>
                    <div>
                      <h4 className="font-bold text-[#d4af37] text-base font-serif">
                        AI Pilot Insights & Reasoning
                      </h4>
                      <p className="text-[11px] text-gray-300">
                        Civil Services Cognitive Analysis Engine
                      </p>
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#ff7722] text-white uppercase tracking-wider">
                    Prelims AI
                  </span>
                </div>

                {!showAiAnalysis ? (
                  <div className="py-12 px-4 text-center">
                    <Compass className="w-12 h-12 text-[#d4af37]/40 mx-auto mb-4 animate-spin-slow" />
                    <h5 className="font-bold text-gray-200 text-sm">
                      Select an option and click "Explain with AI Pilot"
                    </h5>
                    <p className="text-xs text-gray-400 mt-2 max-w-xs mx-auto">
                      The AI Pilot will analyze the question's premise, expose the examiner's trap words, and reveal the fast elimination path.
                    </p>
                    <button
                      onClick={() => setShowAiAnalysis(true)}
                      className="mt-6 px-4 py-2 rounded-lg bg-[#520d1b] border border-[#d4af37]/60 text-xs font-semibold text-[#d4af37] hover:bg-[#380f1a] transition"
                    >
                      Peek at AI Pilot Strategy
                    </button>
                  </div>
                ) : (
                  <div className="space-y-4 animate-fadeIn text-xs sm:text-sm">
                    
                    {/* Status Pill */}
                    <div className={`p-3 rounded-lg border flex items-center gap-2 ${
                      isCorrect 
                        ? 'bg-emerald-950/60 border-emerald-500/50 text-emerald-200' 
                        : 'bg-amber-950/60 border-amber-500/50 text-amber-200'
                    }`}>
                      {isCorrect ? <Check className="w-4 h-4 text-emerald-400" /> : <AlertCircle className="w-4 h-4 text-amber-400" />}
                      <span className="font-semibold">
                        {isCorrect 
                          ? 'Spot on! Correct answer is Option ' + currentQ.correctAnswer 
                          : 'Aspirant note: Correct answer is Option ' + currentQ.correctAnswer}
                      </span>
                    </div>

                    {/* 1. Core Concept */}
                    <div className="bg-[#1e050c] p-3.5 rounded-xl border border-[#d4af37]/20">
                      <div className="flex items-center gap-1.5 text-[#d4af37] font-bold mb-1.5">
                        <BookMarked className="w-3.5 h-3.5 text-[#ff7722]" />
                        <span>Core Conceptual Foundation</span>
                      </div>
                      <p className="text-gray-200 text-xs leading-relaxed">
                        {currentQ.aiPilotAnalysis.coreConcept}
                      </p>
                    </div>

                    {/* 2. Elimination Technique */}
                    <div className="bg-[#1e050c] p-3.5 rounded-xl border border-[#d4af37]/20">
                      <div className="flex items-center gap-1.5 text-[#d4af37] font-bold mb-1.5">
                        <Zap className="w-3.5 h-3.5 text-[#ff7722]" />
                        <span>AIR 1-50 Elimination Technique</span>
                      </div>
                      <p className="text-gray-200 text-xs leading-relaxed">
                        {currentQ.aiPilotAnalysis.eliminationStrategy}
                      </p>
                    </div>

                    {/* 3. UPSC Trap Alert */}
                    <div className="bg-[#1e050c] p-3.5 rounded-xl border border-rose-900/40">
                      <div className="flex items-center gap-1.5 text-rose-300 font-bold mb-1.5">
                        <AlertCircle className="w-3.5 h-3.5 text-rose-400" />
                        <span>UPSC Distractor / Trap Alert</span>
                      </div>
                      <p className="text-gray-200 text-xs leading-relaxed">
                        {currentQ.aiPilotAnalysis.commonTrap}
                      </p>
                    </div>

                    {/* 4. Standard Source */}
                    <div className="bg-[#1e050c] p-3 rounded-xl border border-[#d4af37]/20 flex items-center justify-between text-[11px] text-gray-300">
                      <span className="text-[#d4af37] font-semibold">Standard Reference:</span>
                      <span className="truncate max-w-[200px] text-right font-mono text-gray-200">
                        {currentQ.aiPilotAnalysis.standardReference}
                      </span>
                    </div>

                  </div>
                )}
              </div>

              {/* Bottom Pilot Footer */}
              <div className="mt-6 pt-4 border-t border-[#d4af37]/20 flex items-center justify-between text-[11px] text-gray-400">
                <span>NXT IAS AI Pilot Engine v4.2</span>
                <span className="text-[#d4af37] font-medium">Trained on 25 Years of UPSC PYQs</span>
              </div>

            </div>
          </div>

        </div>

      </div>
    </section>
  );
}
