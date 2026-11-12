'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import { 
  Sparkles, 
  Award, 
  BookOpen, 
  FileText, 
  Users, 
  CheckCircle2, 
  ArrowRight, 
  Maximize2, 
  Layers,
  ShieldAlert
} from 'lucide-react';

interface HeroBannerProps {
  onSelectComponent: (componentId: string) => void;
  openAuthModal: () => void;
  openAwsModal: () => void;
}

export default function HeroBanner({ onSelectComponent, openAuthModal, openAwsModal }: HeroBannerProps) {
  const [showImageComparison, setShowImageComparison] = useState(false);

  return (
    <section className="relative overflow-hidden pt-6 pb-12 bg-gradient-to-b from-[#380f1a] via-[#520d1b] to-[#faf7f2] text-white">
      {/* Decorative Gold & Maroon ambient glows */}
      <div className="absolute top-0 left-1/4 w-96 h-96 bg-[#d4af37]/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute top-1/3 right-1/4 w-96 h-96 bg-[#ff7722]/10 rounded-full blur-3xl pointer-events-none" />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        
        {/* Top Tagline with Saffron pop */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#24060e]/80 border border-[#d4af37]/40 shadow-sm text-xs font-semibold text-[#f5ebd4]">
            <span className="w-2.5 h-2.5 rounded-full bg-[#ff7722] animate-ping" />
            <span className="text-[#ff7722] font-bold">UPSC CSE 2026-27</span>
            <span className="text-gray-400">|</span>
            <span>Prelims AI Pilot • Mains Evaluator • Ex-IAS Panel</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowImageComparison(true)}
              className="text-xs px-3 py-1.5 rounded-md bg-[#24060e] text-[#d4af37] border border-[#d4af37]/50 hover:bg-[#380f1a] flex items-center gap-1.5 transition"
            >
              <Layers className="w-3.5 h-3.5 text-[#ff7722]" />
              <span>View Generated IAS Model vs NEET Ref</span>
            </button>
          </div>
        </div>

        {/* The Generated IAS Academy Model Banner */}
        <div className="relative group rounded-2xl overflow-hidden border-2 border-[#d4af37] shadow-2xl bg-black mb-10 transition duration-300 hover:shadow-[#d4af37]/20">
          <div className="relative aspect-[16/9] w-full max-h-[580px] bg-black">
            <Image
              src="/images/nxt-ias-hero-banner.jpg"
              alt="NXT IAS Academy Hero Banner - Crack IAS Today with Top Ranks"
              fill
              className="object-cover object-center"
              priority
            />

            {/* Subtle overlay badge for quick interactive view */}
            <div className="absolute top-4 right-4 bg-[#290812]/90 backdrop-blur-md px-3 py-1.5 rounded-lg border border-[#d4af37] text-xs font-medium text-[#f5eed3] flex items-center gap-2 shadow-lg">
              <span className="w-2 h-2 rounded-full bg-[#ff7722]"></span>
              <span>NXT IAS Academy Official Visual</span>
              <button 
                onClick={() => setShowImageComparison(true)}
                className="text-[#d4af37] hover:text-white"
                title="Expand comparison"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Bottom floating quick-jump action strip */}
            <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-[#24060e] via-[#380f1a]/90 to-transparent p-4 sm:p-6 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full border border-[#d4af37] bg-black/80 flex items-center justify-center p-1">
                  <Image 
                    src="/images/nxt-ias-logo.jpg" 
                    alt="Logo" 
                    width={32} 
                    height={32} 
                    className="rounded-full"
                  />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-[#d4af37] font-serif">
                    NXT IAS ACADEMY — LEARN • LEAD • SERVE
                  </h3>
                  <p className="text-[11px] sm:text-xs text-gray-200">
                    Discipline • Practice • Consistency • Success • Top Ranks for Civil Services
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => onSelectComponent('prelims-section')}
                  className="px-3.5 py-1.5 rounded bg-[#ff7722] hover:bg-[#ea580c] text-white text-xs font-bold transition flex items-center gap-1 shadow"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>Prelims AI</span>
                </button>
                <button
                  onClick={() => onSelectComponent('mains-section')}
                  className="px-3.5 py-1.5 rounded bg-[#d4af37] hover:bg-[#c59a26] text-[#380f1a] text-xs font-bold transition flex items-center gap-1 shadow"
                >
                  <FileText className="w-3 h-3" />
                  <span>Mains & Essay</span>
                </button>
                <button
                  onClick={() => onSelectComponent('interview-section')}
                  className="px-3.5 py-1.5 rounded bg-[#520d1b] border border-[#d4af37] hover:bg-[#380f1a] text-[#f5ebd4] text-xs font-bold transition flex items-center gap-1 shadow"
                >
                  <Users className="w-3 h-3" />
                  <span>Interview Board</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* 3 Core Pillars of UPSC Preparation Grid */}
        <div className="text-center max-w-3xl mx-auto mb-8">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-[#d4af37] font-serif tracking-tight">
            The Three Pillars of Your Civil Services Victory
          </h2>
          <p className="mt-2 text-sm text-[#f5ebd4]/90">
            Engineered with deep AI intelligence and guided by experienced ex-bureaucrats and senior UPSC teachers.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          
          {/* Card 1: Prelims */}
          <div 
            onClick={() => onSelectComponent('prelims-section')}
            className="group cursor-pointer rounded-xl bg-gradient-to-b from-[#380f1a] to-[#260710] border-2 border-[#d4af37]/40 hover:border-[#d4af37] p-6 shadow-xl transition-all duration-300 hover:-translate-y-1 hover:shadow-[#d4af37]/20 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between mb-4">
                <span className="w-12 h-12 rounded-lg bg-[#520d1b] border border-[#d4af37] flex items-center justify-center text-[#d4af37]">
                  <BookOpen className="w-6 h-6" />
                </span>
                <span className="px-2.5 py-1 rounded text-[11px] font-bold bg-[#ff7722] text-white">
                  Stage 1: Prelims
                </span>
              </div>
              <h3 className="text-xl font-bold text-white group-hover:text-[#d4af37] transition font-serif">
                Prelims AI Pilot
              </h3>
              <p className="mt-2 text-xs sm:text-sm text-[#e6ded5] leading-relaxed">
                In Prelims, our smart AI Pilot helps you deeply understand high-yield GS-1 and CSAT concepts, teaches intelligent elimination tactics, and highlights standard NCERT/Laxmikanth traps.
              </p>
              
              <ul className="mt-4 space-y-2 text-xs text-gray-300">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#d4af37]" />
                  <span>Instant conceptual clarification & elimination</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#d4af37]" />
                  <span>AWS SQS mass CBT simulator (zero lag)</span>
                </li>
              </ul>
            </div>

            <div className="mt-6 pt-4 border-t border-[#d4af37]/20 flex items-center justify-between text-xs font-bold text-[#d4af37]">
              <span>Launch AI Pilot Practice</span>
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition" />
            </div>
          </div>

          {/* Card 2: Mains & Essay */}
          <div 
            onClick={() => onSelectComponent('mains-section')}
            className="group cursor-pointer rounded-xl bg-gradient-to-b from-[#380f1a] to-[#260710] border-2 border-[#d4af37] p-6 shadow-xl transition-all duration-300 hover:-translate-y-1 hover:shadow-[#d4af37]/30 flex flex-col justify-between relative overflow-hidden"
          >
            <div className="absolute -top-3 right-4 bg-[#ff7722] text-white text-[10px] font-extrabold uppercase px-3 py-1 rounded shadow">
              Dual Evaluator Model
            </div>
            <div>
              <div className="flex items-center justify-between mb-4">
                <span className="w-12 h-12 rounded-lg bg-[#520d1b] border border-[#d4af37] flex items-center justify-center text-[#d4af37]">
                  <FileText className="w-6 h-6" />
                </span>
                <span className="px-2.5 py-1 rounded text-[11px] font-bold bg-[#d4af37] text-[#380f1a]">
                  Stage 2: Mains & Essay
                </span>
              </div>
              <h3 className="text-xl font-bold text-white group-hover:text-[#d4af37] transition font-serif">
                Mains & Essay AI + Teacher
              </h3>
              <p className="mt-2 text-xs sm:text-sm text-[#e6ded5] leading-relaxed">
                Upload handwritten answer sheet images or text. AI generates an instantaneous 4-pillar rubric report, and an expert human teacher reviews and guides you 1-on-1.
              </p>

              <ul className="mt-4 space-y-2 text-xs text-gray-300">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#ff7722]" />
                  <span>Handwritten answer sheet upload & AI report</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#ff7722]" />
                  <span>Ex-IAS / Senior faculty personalized debrief</span>
                </li>
              </ul>
            </div>

            <div className="mt-6 pt-4 border-t border-[#d4af37]/20 flex items-center justify-between text-xs font-bold text-[#d4af37]">
              <span>Upload Answer & Get Report</span>
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition" />
            </div>
          </div>

          {/* Card 3: Interview Round */}
          <div 
            onClick={() => onSelectComponent('interview-section')}
            className="group cursor-pointer rounded-xl bg-gradient-to-b from-[#380f1a] to-[#260710] border-2 border-[#d4af37]/40 hover:border-[#d4af37] p-6 shadow-xl transition-all duration-300 hover:-translate-y-1 hover:shadow-[#d4af37]/20 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between mb-4">
                <span className="w-12 h-12 rounded-lg bg-[#520d1b] border border-[#d4af37] flex items-center justify-center text-[#d4af37]">
                  <Users className="w-6 h-6" />
                </span>
                <span className="px-2.5 py-1 rounded text-[11px] font-bold bg-[#ff7722] text-white">
                  Stage 3: Interview
                </span>
              </div>
              <h3 className="text-xl font-bold text-white group-hover:text-[#d4af37] transition font-serif">
                AI + Human Interview Board
              </h3>
              <p className="mt-2 text-xs sm:text-sm text-[#e6ded5] leading-relaxed">
                Comprehensive personality test preparation. Practice with our DAF-trained AI Interviewer for situational grilling, followed by mock boards with retired IAS/IPS/IFS officers.
              </p>

              <ul className="mt-4 space-y-2 text-xs text-gray-300">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#d4af37]" />
                  <span>DAF-specific AI grilling on home state & hobbies</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#d4af37]" />
                  <span>Real UPSC-style board with ex-civil servants</span>
                </li>
              </ul>
            </div>

            <div className="mt-6 pt-4 border-t border-[#d4af37]/20 flex items-center justify-between text-xs font-bold text-[#d4af37]">
              <span>Schedule Mock Board</span>
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition" />
            </div>
          </div>

        </div>

      </div>

      {/* Comparison Modal between Original NEET visual and newly generated IAS Model */}
      {showImageComparison && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fadeIn">
          <div className="relative bg-[#290812] border-2 border-[#d4af37] rounded-2xl max-w-5xl w-full p-6 text-white max-h-[90vh] overflow-y-auto">
            
            <div className="flex items-center justify-between pb-4 border-b border-[#d4af37]/30">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-full bg-[#520d1b] border border-[#d4af37] flex items-center justify-center">
                  <Award className="w-4 h-4 text-[#d4af37]" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-[#d4af37] font-serif">
                    Visual Transformation: From NEET Reference to Elite IAS Academy Model
                  </h3>
                  <p className="text-xs text-gray-300">
                    Adaptation of layout, messaging, color palette (60% Maroon + Ivory, 30% Gold, 10% Saffron)
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowImageComparison(false)}
                className="text-gray-400 hover:text-white p-2 rounded-lg bg-black/40 hover:bg-black/60"
              >
                ✕
              </button>
            </div>

            <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-6">
              
              {/* Generated IAS Banner */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#ff7722] uppercase tracking-wider">
                    ★ Newly Generated IAS Academy Model
                  </span>
                  <span className="text-[11px] text-[#d4af37] bg-[#520d1b] px-2 py-0.5 rounded border border-[#d4af37]/40">
                    Active on Website
                  </span>
                </div>
                <div className="relative aspect-[16/9] w-full rounded-xl overflow-hidden border border-[#d4af37] bg-black">
                  <Image 
                    src="/images/nxt-ias-hero-banner.jpg" 
                    alt="Generated IAS Model" 
                    fill 
                    className="object-cover"
                  />
                </div>
                <div className="p-3 bg-[#1e050c] rounded-lg text-xs space-y-1 text-gray-300 border border-[#d4af37]/20">
                  <p><strong className="text-[#d4af37]">Centerpiece:</strong> "CRACK IAS / NXT IAS ACADEMY" with Ashoka Lion Pillar & Gold Laurels.</p>
                  <p><strong className="text-[#d4af37]">Aspirants:</strong> Formal executive attire civil services candidates flanking the central emblem.</p>
                  <p><strong className="text-[#d4af37]">Landmarks:</strong> Rashtrapati Bhavan, North Block & Mussoorie administrative motifs.</p>
                  <p><strong className="text-[#d4af37]">Palette:</strong> 60% Royal Maroon & Ivory base, 30% Antique Gold, 10% Saffron accent pops.</p>
                </div>
              </div>

              {/* Reference NEET Banner */}
              <div className="space-y-2 opacity-85 hover:opacity-100 transition">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-gray-300 uppercase tracking-wider">
                    Reference Input (Medical NEET)
                  </span>
                  <span className="text-[11px] text-gray-400 bg-gray-800 px-2 py-0.5 rounded">
                    Provided by User
                  </span>
                </div>
                <div className="relative aspect-[16/9] w-full rounded-xl overflow-hidden border border-gray-700 bg-black">
                  <Image 
                    src="/images/neet-reference.jpg" 
                    alt="Original NEET Reference" 
                    fill 
                    className="object-cover"
                  />
                </div>
                <div className="p-3 bg-[#1e050c] rounded-lg text-xs space-y-1 text-gray-400 border border-gray-700/40">
                  <p><strong>Original Layout:</strong> Left student (AIIMS), Center "CRACK NEET TODAY", Right student (JIPMER).</p>
                  <p><strong>Replaced With:</strong> IAS administrative civil services focus, high-level constitutional and governance pillars.</p>
                </div>
              </div>

            </div>

            <div className="mt-6 flex justify-end">
              <button
                onClick={() => setShowImageComparison(false)}
                className="px-5 py-2 rounded-lg bg-[#d4af37] text-[#380f1a] font-bold text-xs"
              >
                Close Comparison
              </button>
            </div>

          </div>
        </div>
      )}

    </section>
  );
}
