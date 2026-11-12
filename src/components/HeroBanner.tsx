'use client';

import React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { 
  Sparkles, 
  Award, 
  BookOpen, 
  FileText, 
  Users, 
  CheckCircle2, 
  ArrowRight, 
  ShieldCheck,
  Calendar,
  Compass
} from 'lucide-react';

export default function HeroBanner() {
  return (
    <section className="relative overflow-hidden pt-8 pb-16 bg-gradient-to-b from-[#35060F] via-[#4A0A16] to-[#FAF7F2] text-white">
      {/* Decorative Gold & Maroon ambient glows */}
      <div className="absolute top-0 left-1/4 w-96 h-96 bg-[#D4AF37]/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute top-1/3 right-1/4 w-96 h-96 bg-[#FF7722]/10 rounded-full blur-3xl pointer-events-none" />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        
        {/* Top Tagline with Saffron pop */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#24040A]/90 border border-[#D4AF37]/50 shadow-sm text-xs font-semibold text-[#F5EBD4]">
            <span className="w-2.5 h-2.5 rounded-full bg-[#FF7722] animate-ping" />
            <span className="text-[#FF7722] font-bold">UPSC CSE 2026–2027</span>
            <span className="text-gray-400">|</span>
            <span>Comprehensive Prelims AI Pilot • Mains Answer Rubrics • Ex-Bureaucrat Boards</span>
          </div>

          <div className="flex items-center gap-3 text-xs text-[#F5EBD4]">
            <span className="inline-flex items-center gap-1.5 text-[#D4AF37] font-semibold">
              <Award className="w-3.5 h-3.5 text-[#FF7722]" />
              <span>Mentored 140+ Officers in Top 100 Ranks</span>
            </span>
          </div>
        </div>

        {/* The Official IAS Academy Banner Graphic */}
        <div className="relative rounded-2xl overflow-hidden border-2 border-[#D4AF37] shadow-2xl bg-black mb-12">
          <div className="relative aspect-[16/9] w-full max-h-[580px] bg-black">
            <Image
              src="/images/nxt-ias-hero-banner.jpg"
              alt="NXT IAS Academy Official Visual - Crack IAS Today with Top Ranks"
              fill
              className="object-cover object-center"
              priority
            />

            {/* Bottom floating dock linking to the separate pages */}
            <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-[#24040A] via-[#35060F]/90 to-transparent p-4 sm:p-6 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-full border-2 border-[#D4AF37] bg-black/80 flex items-center justify-center p-1 shrink-0">
                  <Image 
                    src="/images/nxt-ias-logo.jpg" 
                    alt="Logo" 
                    width={36} 
                    height={36} 
                    className="rounded-full"
                  />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-[#D4AF37] font-serif">
                    NXT IAS ACADEMY — LEARN • LEAD • SERVE
                  </h3>
                  <p className="text-[11px] sm:text-xs text-gray-200">
                    Discipline • Practice • Consistency • Success • Premier Civil Services Mentorship
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Link
                  href="/ai-pilot"
                  className="px-4 py-2 rounded-lg bg-[#FF7722] hover:bg-[#EA580C] text-white text-xs sm:text-sm font-bold transition flex items-center gap-1.5 shadow"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Launch AI Pilot</span>
                </Link>
                <Link
                  href="/human-intervention"
                  className="px-4 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#C59A26] text-[#35060F] text-xs sm:text-sm font-bold transition flex items-center gap-1.5 shadow"
                >
                  <Users className="w-3.5 h-3.5 text-[#35060F]" />
                  <span>Human Intervention</span>
                </Link>
              </div>
            </div>
          </div>
        </div>

        {/* 3 Core Pillars Section with deep links to their own dedicated pages */}
        <div className="text-center max-w-3xl mx-auto mb-10">
          <h2 className="text-2xl sm:text-4xl font-extrabold text-[#D4AF37] font-serif tracking-tight">
            The Three Pillars of Your Civil Services Victory
          </h2>
          <p className="mt-2.5 text-sm sm:text-base text-[#F5EBD4]/90">
            Click on any pillar to access its dedicated studio and comprehensive preparation engine.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          
          {/* Pillar 1: Prelims AI Pilot */}
          <Link
            href="/ai-pilot"
            className="group rounded-2xl bg-gradient-to-b from-[#35060F] to-[#24040A] border-2 border-[#D4AF37]/50 hover:border-[#D4AF37] p-7 shadow-xl transition-all duration-300 hover:-translate-y-1.5 hover:shadow-[#D4AF37]/25 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between mb-5">
                <span className="w-12 h-12 rounded-xl bg-[#4A0A16] border border-[#D4AF37] flex items-center justify-center text-[#D4AF37]">
                  <Compass className="w-6 h-6" />
                </span>
                <span className="px-3 py-1 rounded text-[11px] font-extrabold bg-[#FF7722] text-white uppercase tracking-wider">
                  Dedicated Page
                </span>
              </div>
              <h3 className="text-xl font-bold text-white group-hover:text-[#D4AF37] transition font-serif">
                Pillar 1: Prelims AI Pilot
              </h3>
              <p className="mt-3 text-xs sm:text-sm text-[#E6DED5] leading-relaxed">
                In Prelims, our smart AI Pilot helps you deeply understand high-yield GS-1 and CSAT concepts, teaches intelligent elimination tactics, and highlights standard NCERT/Laxmikanth traps.
              </p>
              
              <ul className="mt-5 space-y-2.5 text-xs text-gray-300">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#D4AF37] shrink-0" />
                  <span>Interactive MCQ practice with concept deconstruction</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#D4AF37] shrink-0" />
                  <span>AIR 1–50 elimination heuristics & distractor warnings</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#D4AF37] shrink-0" />
                  <span>Subject filters: Polity, Economy, Geography, Ecology</span>
                </li>
              </ul>
            </div>

            <div className="mt-6 pt-4 border-t border-[#D4AF37]/25 flex items-center justify-between text-xs font-bold text-[#D4AF37]">
              <span>Open Prelims AI Pilot Page</span>
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1.5 transition" />
            </div>
          </Link>

          {/* Pillar 2: Mains & Essay Writing Help */}
          <Link
            href="/human-intervention"
            className="group rounded-2xl bg-gradient-to-b from-[#35060F] to-[#24040A] border-2 border-[#D4AF37] p-7 shadow-xl transition-all duration-300 hover:-translate-y-1.5 hover:shadow-[#D4AF37]/35 flex flex-col justify-between relative overflow-hidden"
          >
            <div className="absolute top-0 right-0 bg-[#FF7722] text-white text-[10px] font-extrabold uppercase px-3 py-1 rounded-bl-lg shadow">
              Dual Evaluator Model
            </div>
            <div>
              <div className="flex items-center justify-between mb-5">
                <span className="w-12 h-12 rounded-xl bg-[#4A0A16] border border-[#D4AF37] flex items-center justify-center text-[#D4AF37]">
                  <FileText className="w-6 h-6" />
                </span>
                <span className="px-3 py-1 rounded text-[11px] font-extrabold bg-[#D4AF37] text-[#35060F] uppercase tracking-wider">
                  Dedicated Page
                </span>
              </div>
              <h3 className="text-xl font-bold text-white group-hover:text-[#D4AF37] transition font-serif">
                Pillar 2: Mains & Essay Writing Help
              </h3>
              <p className="mt-3 text-xs sm:text-sm text-[#E6DED5] leading-relaxed">
                Upload handwritten answer sheet images and get instant support from AI through a 4-pillar rubric report, coupled with personalized guidance and 1-on-1 debriefs from senior human teachers.
              </p>

              <ul className="mt-5 space-y-2.5 text-xs text-gray-300">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#FF7722] shrink-0" />
                  <span>Handwritten answer sheet upload & AI vision analysis</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#FF7722] shrink-0" />
                  <span>PESTLE multi-dimensionality & diagram recommendations</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#FF7722] shrink-0" />
                  <span>Ex-IAS officer personalized margin reviews</span>
                </li>
              </ul>
            </div>

            <div className="mt-6 pt-4 border-t border-[#D4AF37]/25 flex items-center justify-between text-xs font-bold text-[#D4AF37]">
              <span>Open Mains & Essay Studio</span>
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1.5 transition" />
            </div>
          </Link>

          {/* Pillar 3: Interview Round with AI & Human Board */}
          <Link
            href="/human-intervention#interview-board"
            className="group rounded-2xl bg-gradient-to-b from-[#35060F] to-[#24040A] border-2 border-[#D4AF37]/50 hover:border-[#D4AF37] p-7 shadow-xl transition-all duration-300 hover:-translate-y-1.5 hover:shadow-[#D4AF37]/25 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between mb-5">
                <span className="w-12 h-12 rounded-xl bg-[#4A0A16] border border-[#D4AF37] flex items-center justify-center text-[#D4AF37]">
                  <Users className="w-6 h-6" />
                </span>
                <span className="px-3 py-1 rounded text-[11px] font-extrabold bg-[#FF7722] text-white uppercase tracking-wider">
                  Dedicated Page
                </span>
              </div>
              <h3 className="text-xl font-bold text-white group-hover:text-[#D4AF37] transition font-serif">
                Pillar 3: Interview Round (AI & Human Board)
              </h3>
              <p className="mt-3 text-xs sm:text-sm text-[#E6DED5] leading-relaxed">
                Personality test preparation engineered for top marks. Practice with our DAF-trained AI Interviewer for situational grilling, followed by mock boards with retired IAS/IPS/IFS officers.
              </p>

              <ul className="mt-5 space-y-2.5 text-xs text-gray-300">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#D4AF37] shrink-0" />
                  <span>DAF-specific situational crisis management questions</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#D4AF37] shrink-0" />
                  <span>Offline panels in Old Rajinder Nagar & Mukherjee Nagar</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#D4AF37] shrink-0" />
                  <span>HD encrypted online live board option</span>
                </li>
              </ul>
            </div>

            <div className="mt-6 pt-4 border-t border-[#D4AF37]/25 flex items-center justify-between text-xs font-bold text-[#D4AF37]">
              <span>Schedule Interview Board</span>
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1.5 transition" />
            </div>
          </Link>

        </div>

      </div>
    </section>
  );
}
