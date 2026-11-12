import React from 'react';
import type { Metadata } from 'next';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import PrelimsSection from '@/components/PrelimsSection';
import { Sparkles, Compass, Target, Brain, BookOpen, Layers, CheckCircle2 } from 'lucide-react';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Prelims AI Pilot | NXT IAS Academy',
  description: 'Deconstruct complex UPSC Prelims questions, master elimination heuristics, and navigate high-yield GS-1 and CSAT topics with the NXT IAS AI Pilot.',
};

export default function AiPilotPage() {
  return (
    <div className="min-h-screen flex flex-col bg-[#FAF7F2]">
      <Navbar />

      <main className="flex-1">
        {/* Dedicated Page Hero Banner */}
        <section className="bg-gradient-to-b from-[#35060F] via-[#4A0A16] to-[#FAF7F2] text-white py-14 px-4 sm:px-6 lg:px-8 relative overflow-hidden">
          <div className="absolute top-0 right-1/4 w-96 h-96 bg-[#D4AF37]/10 rounded-full blur-3xl pointer-events-none" />
          
          <div className="max-w-7xl mx-auto relative z-10">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#24040A] border border-[#D4AF37]/40 text-xs font-bold uppercase tracking-wider text-[#D4AF37] mb-4">
              <Sparkles className="w-3.5 h-3.5 text-[#FF7722]" />
              <span>AI Cognitive Engine for Prelims</span>
            </div>

            <h1 className="text-3xl sm:text-5xl font-black text-[#D4AF37] font-serif tracking-tight">
              Prelims AI Pilot
            </h1>
            
            <p className="mt-4 text-base sm:text-lg text-[#F5EBD4] max-w-3xl leading-relaxed">
              In Prelims, the AI Pilot will help you truly understand the concepts behind every question. Rather than rote memorization, it trains your cognitive reflexes to spot subtle examiner traps, utilize AIR 1–50 elimination heuristics, and master standard sources with pinpoint accuracy.
            </p>

            {/* 3 AI Pilot Capabilities Ribbon */}
            <div className="mt-8 grid grid-cols-1 sm:grid-cols-3 gap-4 max-w-4xl">
              <div className="p-4 rounded-xl bg-[#24040A]/80 border border-[#D4AF37]/30 flex items-start gap-3">
                <Brain className="w-5 h-5 text-[#FF7722] shrink-0 mt-0.5" />
                <div>
                  <h4 className="text-xs font-bold text-[#D4AF37] uppercase">Concept Deconstruction</h4>
                  <p className="text-xs text-gray-300 mt-1">Breaks down constitutional, economic, and ecological principles behind statements.</p>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-[#24040A]/80 border border-[#D4AF37]/30 flex items-start gap-3">
                <Target className="w-5 h-5 text-[#FF7722] shrink-0 mt-0.5" />
                <div>
                  <h4 className="text-xs font-bold text-[#D4AF37] uppercase">Elimination Heuristics</h4>
                  <p className="text-xs text-gray-300 mt-1">Identifies extreme qualifiers and logical contradictions to narrow down options.</p>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-[#24040A]/80 border border-[#D4AF37]/30 flex items-start gap-3">
                <BookOpen className="w-5 h-5 text-[#FF7722] shrink-0 mt-0.5" />
                <div>
                  <h4 className="text-xs font-bold text-[#D4AF37] uppercase">Standard Citations</h4>
                  <p className="text-xs text-gray-300 mt-1">Instant references to NCERTs, Laxmikanth, Economic Survey, and court rulings.</p>
                </div>
              </div>
            </div>

          </div>
        </section>

        {/* Live Interactive Prelims Simulator Section */}
        <PrelimsSection />

        {/* Transition CTA to Mains & Essay */}
        <section className="py-12 bg-white border-t border-[#D4AF37]/30">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="p-8 rounded-2xl bg-gradient-to-r from-[#35060F] to-[#4A0A16] border-2 border-[#D4AF37] text-white flex flex-col md:flex-row items-center justify-between gap-6 shadow-2xl">
              <div>
                <span className="text-[11px] font-bold text-[#FF7722] uppercase tracking-widest block mb-1">
                  Ready for the Next Stage?
                </span>
                <h3 className="text-2xl font-bold font-serif text-[#D4AF37]">
                  Master Mains & Essay Writing with AI + Human Teacher Guidance
                </h3>
                <p className="text-xs sm:text-sm text-gray-300 mt-2 max-w-xl">
                  Upload your handwritten answer sheets for multi-dimensional AI scoring and schedule 1-on-1 feedback sessions with retired civil servants.
                </p>
              </div>

              <Link
                href="/human-intervention"
                className="px-6 py-3 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#C49A26] text-[#35060F] font-bold text-sm tracking-wide shadow-lg hover:brightness-105 transition whitespace-nowrap"
              >
                Go to Human Intervention Studio →
              </Link>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
