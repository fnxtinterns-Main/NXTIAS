import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import Image from 'next/image';
import Navbar from '@/components/Navbar';
import HeroBanner from '@/components/HeroBanner';
import Footer from '@/components/Footer';
import { 
  Sparkles, 
  BookOpen, 
  FileText, 
  Users, 
  Compass, 
  Award, 
  CheckCircle2, 
  ArrowRight, 
  ShieldCheck, 
  MapPin, 
  Clock, 
  Building2,
  GraduationCap
} from 'lucide-react';
import { HUMAN_MENTORS } from '@/lib/mock-data';

export const metadata: Metadata = {
  title: 'NXT IAS | India\'s Premier Civil Services Academy (UPSC CSE)',
  description: 'Elite UPSC CSE preparation platform featuring Prelims AI Pilot, AI-assisted Mains & Essay writing evaluation with human teacher mentorship, and Mock Interview boards with retired IAS/IPS/IFS officers.',
};

export default function HomePage() {
  const testimonials = [
    {
      name: 'Aditya Srivastava',
      rank: 'AIR 1, UPSC CSE',
      quote: 'The dual model of AI diagnostic analysis combined with seasoned bureaucrat debriefs gives you an unshakeable edge in Mains answer writing and interview composure.',
      service: 'IAS (Uttar Pradesh Cadre)'
    },
    {
      name: 'Ananya Sharma',
      rank: 'AIR 11, UPSC CSE',
      quote: 'Prelims AI Pilot trained me to systematically eliminate misleading distractors and spot examiner traps in complex Polity and Economy questions.',
      service: 'IAS (AGMUT Cadre)'
    },
    {
      name: 'Kunal Singhania',
      rank: 'AIR 27, UPSC CSE',
      quote: 'The 1-on-1 interview grilling with retired Additional Chief Secretaries prepared me for every spontaneous crisis question at Dholpur House.',
      service: 'IFS (Indian Foreign Service)'
    }
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF7F2]">
      {/* Navigation Bar */}
      <Navbar />

      <main className="flex-1">
        {/* Hero Section with Newly Generated IAS Model Banner */}
        <HeroBanner />

        {/* The 3 Core Pillars in Depth Section */}
        <section className="py-20 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
          <div className="text-center max-w-3xl mx-auto mb-16">
            <span className="text-xs font-bold text-[#FF7722] uppercase tracking-widest block mb-2">
              Structured Hybrid Pedagogy
            </span>
            <h2 className="text-3xl sm:text-4xl font-black text-[#520d1b] font-serif tracking-tight">
              Three Pillars Designed for Single-Digit Ranks
            </h2>
            <p className="mt-3 text-sm sm:text-base text-gray-700 leading-relaxed">
              Every phase of the Civil Services Examination demands specialized cognitive training. Explore our dedicated portals below:
            </p>
          </div>

          <div className="space-y-12">
            
            {/* Component 1: Prelims with AI Pilot */}
            <div className="bg-white rounded-3xl border-2 border-[#D4AF37]/40 shadow-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 transition hover:shadow-2xl">
              <div className="lg:col-span-7 p-8 sm:p-12 flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-2 mb-4">
                    <span className="px-3 py-1 rounded-full bg-[#520d1b] text-white text-xs font-bold uppercase tracking-wider">
                      Stage 1: Prelims
                    </span>
                    <span className="text-xs font-bold text-[#FF7722]">
                      AI Pilot Understanding Engine
                    </span>
                  </div>
                  
                  <h3 className="text-2xl sm:text-3xl font-black text-[#520d1b] font-serif">
                    Prelims AI Pilot: Cognitive Concept Navigator
                  </h3>
                  
                  <p className="mt-4 text-sm sm:text-base text-gray-700 leading-relaxed">
                    In Prelims, the AI Pilot will help you understand the root logic behind every statement. Rather than rote memorization, it breaks down constitutional doctrines, macroeconomic mechanisms, and ecological niches with standard source citations.
                  </p>

                  <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-gray-800">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-[#D4AF37] shrink-0" />
                      <span>AIR 1–50 Elimination Heuristics</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-[#D4AF37] shrink-0" />
                      <span>Examiner Distractor & Trap Warnings</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-[#D4AF37] shrink-0" />
                      <span>NCERT & Laxmikanth Instant Citations</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-[#D4AF37] shrink-0" />
                      <span>Full GS-1 & CSAT Simulator</span>
                    </div>
                  </div>
                </div>

                <div className="mt-8 pt-6 border-t border-gray-100 flex items-center justify-between">
                  <Link
                    href="/ai-pilot"
                    className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#520d1b] hover:bg-[#35060F] text-[#D4AF37] font-bold text-sm tracking-wide shadow transition"
                  >
                    <Compass className="w-4 h-4 text-[#FF7722]" />
                    <span>Enter Prelims AI Pilot Page</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                </div>
              </div>

              <div className="lg:col-span-5 bg-gradient-to-br from-[#35060F] to-[#24040A] p-8 text-white flex flex-col justify-center border-t lg:border-t-0 lg:border-l border-[#D4AF37]/30">
                <div className="border border-[#D4AF37]/30 rounded-2xl p-6 bg-[#1E0409]">
                  <span className="text-[10px] font-bold text-[#FF7722] uppercase tracking-widest block mb-2">
                    Sample AI Pilot Breakdown
                  </span>
                  <h4 className="font-bold text-white text-sm font-serif mb-2">
                    "Is Basic Structure explicitly mentioned in Art. 368?"
                  </h4>
                  <p className="text-xs text-gray-300 italic mb-4 leading-relaxed">
                    AI Pilot Alert: FALSE. "Basic Structure" is nowhere in the text; it is an organic judicial invention from Kesavananda Bharati (1973). Look out for the word 'explicitly defined'.
                  </p>
                  <div className="text-[11px] text-[#D4AF37] font-mono bg-black/40 p-2.5 rounded border border-[#D4AF37]/20">
                    Source: Laxmikanth Ch. 11 • D.D. Basu
                  </div>
                </div>
              </div>
            </div>

            {/* Component 2: Mains & Essay Writing Help */}
            <div className="bg-white rounded-3xl border-2 border-[#D4AF37]/40 shadow-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 transition hover:shadow-2xl">
              <div className="lg:col-span-7 p-8 sm:p-12 flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-2 mb-4">
                    <span className="px-3 py-1 rounded-full bg-[#D4AF37] text-[#35060F] text-xs font-bold uppercase tracking-wider">
                      Stage 2: Mains & Essay
                    </span>
                    <span className="text-xs font-bold text-[#FF7722]">
                      AI Rubrics + Human Teacher Review
                    </span>
                  </div>
                  
                  <h3 className="text-2xl sm:text-3xl font-black text-[#520d1b] font-serif">
                    Mains & Essay Writing: Dual AI & Human Guidance
                  </h3>
                  
                  <p className="mt-4 text-sm sm:text-base text-gray-700 leading-relaxed">
                    Upload photos of your handwritten answer sheet. The AI Evaluator generates an immediate 4-pillar rubric report (Structure, PESTLE breadth, Constitutional facts, Presentation), while a senior human teacher reviews your margins and guides you 1-on-1.
                  </p>

                  <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-gray-800">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-[#FF7722] shrink-0" />
                      <span>Handwritten Sheet Photo / PDF Upload</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-[#FF7722] shrink-0" />
                      <span>PESTLE Diversity & Multi-Dimensionality</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-[#FF7722] shrink-0" />
                      <span>Ex-IAS Mentor Handwritten Notes</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-[#FF7722] shrink-0" />
                      <span>1-on-1 Audio/Video Call Booking</span>
                    </div>
                  </div>
                </div>

                <div className="mt-8 pt-6 border-t border-gray-100 flex items-center justify-between">
                  <Link
                    href="/human-intervention#mains-section"
                    className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#C49A26] text-[#35060F] font-bold text-sm tracking-wide shadow transition"
                  >
                    <FileText className="w-4 h-4" />
                    <span>Upload Answer & Review Studio</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                </div>
              </div>

              <div className="lg:col-span-5 bg-gradient-to-br from-[#35060F] to-[#24040A] p-8 text-white flex flex-col justify-center border-t lg:border-t-0 lg:border-l border-[#D4AF37]/30">
                <div className="border border-[#D4AF37]/30 rounded-2xl p-6 bg-[#1E0409]">
                  <span className="text-[10px] font-bold text-[#D4AF37] uppercase tracking-widest block mb-2">
                    Assigned Senior Mentor
                  </span>
                  <h4 className="font-bold text-white text-base font-serif">
                    Dr. V. K. Ramanathan, IAS (Retd.)
                  </h4>
                  <p className="text-xs text-[#D4AF37] mb-3">
                    Former Addl. Chief Secretary • 32 Years Public Administration
                  </p>
                  <p className="text-xs text-gray-300 italic border-l-2 border-[#FF7722] pl-3 py-1">
                    "Solid analytical grip. Add a 3-tier pyramid diagram in the margin and cite Article 39(b) for an extra 1.5 marks."
                  </p>
                </div>
              </div>
            </div>

            {/* Component 3: Interview Round with AI & Human Board */}
            <div className="bg-white rounded-3xl border-2 border-[#D4AF37]/40 shadow-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 transition hover:shadow-2xl">
              <div className="lg:col-span-7 p-8 sm:p-12 flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-2 mb-4">
                    <span className="px-3 py-1 rounded-full bg-[#520d1b] text-white text-xs font-bold uppercase tracking-wider">
                      Stage 3: Interview
                    </span>
                    <span className="text-xs font-bold text-[#FF7722]">
                      Personality Test (275 Marks)
                    </span>
                  </div>
                  
                  <h3 className="text-2xl sm:text-3xl font-black text-[#520d1b] font-serif">
                    Interview Round: AI Board Simulation & Ex-Bureaucrat Panels
                  </h3>
                  
                  <p className="mt-4 text-sm sm:text-base text-gray-700 leading-relaxed">
                    Prepare your DAF (Detailed Application Form) with AI-guided situational grilling, followed by offline mock board panels in New Delhi (Old Rajinder Nagar & Mukherjee Nagar) with retired Ambassadors, Police Chiefs, and IAS officers.
                  </p>

                  <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-gray-800">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-[#D4AF37] shrink-0" />
                      <span>DAF-Tailored Questions on Hobbies & Cadres</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-[#D4AF37] shrink-0" />
                      <span>Ethical Dilemma & Law Enforcement Grilling</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-[#D4AF37] shrink-0" />
                      <span>Offline Delhi Panels & Encrypted HD Online</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-[#D4AF37] shrink-0" />
                      <span>Full 4K Video Recording & Tone Analysis</span>
                    </div>
                  </div>
                </div>

                <div className="mt-8 pt-6 border-t border-gray-100 flex items-center justify-between">
                  <Link
                    href="/human-intervention#interview-board"
                    className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#520d1b] hover:bg-[#35060F] text-[#D4AF37] font-bold text-sm tracking-wide shadow transition"
                  >
                    <Users className="w-4 h-4 text-[#FF7722]" />
                    <span>Schedule Interview Board</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                </div>
              </div>

              <div className="lg:col-span-5 bg-gradient-to-br from-[#35060F] to-[#24040A] p-8 text-white flex flex-col justify-center border-t lg:border-t-0 lg:border-l border-[#D4AF37]/30">
                <div className="border border-[#D4AF37]/30 rounded-2xl p-6 bg-[#1E0409]">
                  <span className="text-[10px] font-bold text-[#FF7722] uppercase tracking-widest block mb-2">
                    Delhi Mock Board Centers
                  </span>
                  <div className="space-y-3 text-xs">
                    <div className="flex items-start gap-2">
                      <MapPin className="w-4 h-4 text-[#D4AF37] shrink-0 mt-0.5" />
                      <div>
                        <strong>Old Rajinder Nagar Center:</strong><br />
                        B-14 Commercial Complex, Near Karol Bagh Metro
                      </div>
                    </div>
                    <div className="flex items-start gap-2">
                      <MapPin className="w-4 h-4 text-[#D4AF37] shrink-0 mt-0.5" />
                      <div>
                        <strong>Mukherjee Nagar Center:</strong><br />
                        Vikas Surya Complex, Banda Bahadur Marg
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

          </div>
        </section>

        {/* Results & Testimonials */}
        <section className="py-16 bg-[#F4EDE1] border-y border-[#D4AF37]/30">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="text-center max-w-2xl mx-auto mb-12">
              <span className="text-xs font-bold text-[#FF7722] uppercase tracking-widest block mb-2">
                Proven Track Record
              </span>
              <h2 className="text-2xl sm:text-3xl font-black text-[#520d1b] font-serif">
                Guided by the Best. Proven at Dholpur House.
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {testimonials.map((t, idx) => (
                <div key={idx} className="bg-white p-7 rounded-2xl border-2 border-[#D4AF37]/30 shadow-md flex flex-col justify-between">
                  <p className="text-xs sm:text-sm text-gray-700 italic leading-relaxed mb-6 font-serif">
                    "{t.quote}"
                  </p>
                  <div className="pt-4 border-t border-gray-100 flex items-center justify-between">
                    <div>
                      <h4 className="font-bold text-[#520d1b] text-sm">{t.name}</h4>
                      <p className="text-[11px] text-gray-500">{t.service}</p>
                    </div>
                    <span className="px-2.5 py-1 rounded bg-[#520d1b] text-[#D4AF37] text-xs font-bold font-mono">
                      {t.rank}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

      </main>

      {/* Footer */}
      <Footer />
    </div>
  );
}
