import React from "react";
import Image from "next/image";
import Link from "next/link";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { ArrowRight, CheckCircle2, Compass, FileText, Users } from "lucide-react";

export default function HomePage() {
  const pillars = [
    {
      title: "Pillar 1: Prelims AI Pilot",
      badge: "Stage 1: Prelims",
      desc: "Deconstruct high-yield GS-1 & CSAT concepts, master AIR 1–50 elimination heuristics, and spot UPSC distractor traps.",
      href: "/ai-pilot",
      icon: Compass,
      cta: "Open Prelims AI Pilot",
    },
    {
      title: "Pillar 2: Mains & Essay Help",
      badge: "Stage 2: Mains & Essay",
      desc: "Upload handwritten answer sheets or drafts for instant 4-pillar AI rubric reports paired with 1-on-1 retired IAS mentor reviews.",
      href: "/human-intervention",
      icon: FileText,
      cta: "Open Mains & Essay Studio",
    },
    {
      title: "Pillar 3: Interview Board",
      badge: "Stage 3: Interview",
      desc: "DAF-tailored AI situational grilling followed by realistic UPSC mock boards with retired IAS, IPS, and IFS officers.",
      href: "/human-intervention",
      icon: Users,
      cta: "Explore Interview Board",
    },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#faf7f2]">
      <Navbar />
      <main className="flex-1">
        <section className="bg-gradient-to-b from-[#35060F] via-[#520d1b] to-[#faf7f2] text-white pt-8 pb-14 px-4 sm:px-6 lg:px-8">
          <div className="max-w-7xl mx-auto space-y-10">
            <div className="relative rounded-2xl overflow-hidden border-2 border-[#D4AF37] shadow-2xl bg-black aspect-[16/9] max-h-[540px]">
              <Image
                src="/images/nxt-ias-hero-banner.jpg"
                alt="NXT IAS Academy — Crack IAS Today"
                fill
                className="object-cover"
                priority
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {pillars.map((p) => {
                const Icon = p.icon;
                return (
                  <Link
                    key={p.title}
                    href={p.href}
                    className="group rounded-2xl bg-gradient-to-b from-[#35060F] to-[#24040A] border-2 border-[#D4AF37]/60 hover:border-[#D4AF37] p-6 shadow-xl transition hover:-translate-y-1 flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center justify-between mb-4">
                        <span className="w-11 h-11 rounded-xl bg-[#4A0A16] border border-[#D4AF37] flex items-center justify-center text-[#D4AF37]">
                          <Icon className="w-5 h-5" />
                        </span>
                        <span className="px-2.5 py-1 rounded text-[11px] font-bold bg-[#FF7722] text-white">
                          {p.badge}
                        </span>
                      </div>
                      <h2 className="text-xl font-bold text-white group-hover:text-[#D4AF37] font-serif">
                        {p.title}
                      </h2>
                      <p className="mt-2 text-xs sm:text-sm text-[#E6DED5] leading-relaxed">
                        {p.desc}
                      </p>
                      <div className="mt-4 flex items-center gap-2 text-xs text-gray-300">
                        <CheckCircle2 className="w-4 h-4 text-[#D4AF37]" />
                        <span>Role-Locked Student, Teacher &amp; Admin Decks</span>
                      </div>
                    </div>
                    <div className="mt-6 pt-4 border-t border-[#D4AF37]/25 flex items-center justify-between text-xs font-bold text-[#D4AF37]">
                      <span>{p.cta}</span>
                      <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition" />
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
