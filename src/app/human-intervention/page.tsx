import React from 'react';
import type { Metadata } from 'next';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import MainsSection from '@/components/MainsSection';
import InterviewSection from '@/components/InterviewSection';
import { UserCheck, Award, FileText, Users, ShieldCheck, HeartHandshake } from 'lucide-react';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Human Intervention & Mentorship | NXT IAS Academy',
  description: 'Handwritten Mains & Essay evaluation with AI reports and 1-on-1 guidance from retired IAS, IPS, and IFS officers and senior UPSC faculty.',
};

export default function HumanInterventionPage() {
  return (
    <div className="min-h-screen flex flex-col bg-[#FAF7F2]">
      <Navbar />

      <main className="flex-1">
        {/* Dedicated Page Hero Banner */}
        <section className="bg-gradient-to-b from-[#35060F] via-[#4A0A16] to-[#FAF7F2] text-white py-14 px-4 sm:px-6 lg:px-8 relative overflow-hidden">
          <div className="absolute top-0 right-1/4 w-96 h-96 bg-[#D4AF37]/10 rounded-full blur-3xl pointer-events-none" />
          
          <div className="max-w-7xl mx-auto relative z-10">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#24040A] border border-[#D4AF37]/40 text-xs font-bold uppercase tracking-wider text-[#D4AF37] mb-4">
              <UserCheck className="w-3.5 h-3.5 text-[#FF7722]" />
              <span>Senior Bureaucratic Faculty & Mentors</span>
            </div>

            <h1 className="text-3xl sm:text-5xl font-black text-[#D4AF37] font-serif tracking-tight">
              Human Intervention & Mentorship
            </h1>
            
            <p className="mt-4 text-base sm:text-lg text-[#F5EBD4] max-w-3xl leading-relaxed">
              AI provides rapid diagnostic reports and multi-parameter rubrics, but the nuanced wisdom of civil governance comes from seasoned civil servants. Here, retired Additional Chief Secretaries, Ambassadors, and senior evaluators personally review your handwritten answer sheets and conduct realistic UPSC interview boards.
            </p>

            {/* Quick jump links */}
            <div className="mt-8 flex flex-wrap gap-4">
              <a
                href="#mains-section"
                className="px-5 py-2.5 rounded-xl bg-[#520d1b] border-2 border-[#D4AF37] text-white text-xs sm:text-sm font-bold hover:bg-[#380f1a] transition flex items-center gap-2 shadow"
              >
                <FileText className="w-4 h-4 text-[#FF7722]" />
                <span>Mains & Essay Writing Studio</span>
              </a>
              <a
                href="#interview-board"
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#C49A26] text-[#35060F] text-xs sm:text-sm font-bold hover:brightness-105 transition flex items-center gap-2 shadow"
              >
                <Users className="w-4 h-4 text-[#35060F]" />
                <span>Interview Round & Mock Boards</span>
              </a>
            </div>

          </div>
        </section>

        {/* Section 1: Mains & Essay Writing Help with AI Report + Teacher Guidance */}
        <MainsSection />

        {/* Section 2: Interview Round with AI & Human Board */}
        <div id="interview-board">
          <InterviewSection />
        </div>

      </main>

      <Footer />
    </div>
  );
}
