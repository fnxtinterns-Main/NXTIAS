import React from "react";
import Link from "next/link";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { HUMAN_MENTORS } from "@/lib/mock-data";
import { Award, FileText, Users } from "lucide-react";

export default function HumanInterventionPage() {
  return (
    <div className="min-h-screen flex flex-col bg-[#faf7f2]">
      <Navbar />
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10">
        <div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#520d1b] text-[#D4AF37] text-xs font-bold uppercase mb-2">
            <Award className="w-3.5 h-3.5 text-[#FF7722]" /> Human Intervention
          </span>
          <h1 className="text-3xl font-black text-[#520d1b] font-serif">
            Mains Answer Mentorship &amp; Ex-Bureaucrat Interview Boards
          </h1>
          <p className="mt-2 text-sm text-gray-700 max-w-2xl">
            Combine AI diagnostic reports with 1-on-1 evaluation from retired IAS, IPS, and IFS officers. Sign in to your Student Deck to submit answers or schedule mock boards.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {HUMAN_MENTORS.map((m) => (
            <div key={m.name} className="bg-white rounded-2xl border-2 border-[#D4AF37]/40 p-6 shadow-md space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold text-[#520d1b] font-serif">{m.name}</h2>
                <span className="text-[11px] px-2 py-0.5 rounded bg-[#520d1b] text-[#D4AF37] font-bold">
                  {m.cadre}
                </span>
              </div>
              <p className="text-xs font-semibold text-[#FF7722]">{m.role}</p>
              <p className="text-xs text-gray-700">{m.experience}</p>
              <p className="text-xs text-gray-600 italic">{m.specialty}</p>
            </div>
          ))}
        </div>

        <div className="p-6 rounded-2xl bg-[#35060F] text-white border-2 border-[#D4AF37] flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-xl font-bold text-[#D4AF37] font-serif flex items-center gap-2">
              <FileText className="w-5 h-5 text-[#FF7722]" /> Ready to Submit Your Mains Essay?
            </h3>
            <p className="text-xs text-gray-300">
              Sign in to access your role-locked Student Deck or Teacher Review Deck.
            </p>
          </div>
          <Link
            href="/login"
            className="px-5 py-2.5 rounded-lg bg-[#D4AF37] text-[#35060F] font-bold text-sm flex items-center gap-2"
          >
            <Users className="w-4 h-4" /> Sign In to Continue
          </Link>
        </div>
      </main>
      <Footer />
    </div>
  );
}
