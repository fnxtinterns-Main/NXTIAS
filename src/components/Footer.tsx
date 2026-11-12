'use client';

import React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { 
  ShieldCheck, 
  MapPin, 
  Phone, 
  Mail, 
  Scale, 
  Server, 
  FileText, 
  BookOpen, 
  Users, 
  GitBranch,
  ExternalLink
} from 'lucide-react';

interface FooterProps {
  openAuthModal: () => void;
  openAwsModal: () => void;
}

export default function Footer({ openAuthModal, openAwsModal }: FooterProps) {
  return (
    <footer className="bg-[#24060e] text-white border-t-2 border-[#d4af37]/40 relative overflow-hidden">
      {/* Decorative top border bar with Indian Saffron accent */}
      <div className="h-1.5 w-full bg-gradient-to-r from-[#d4af37] via-[#ff7722] to-[#d4af37]" />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
        
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-10">
          
          {/* Column 1: Brand & Ethos */}
          <div className="lg:col-span-2 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-full overflow-hidden border-2 border-[#d4af37] bg-black">
                <Image 
                  src="/images/nxt-ias-logo.jpg" 
                  alt="NXT IAS Logo" 
                  width={48} 
                  height={48} 
                  className="object-cover"
                />
              </div>
              <div>
                <span className="text-2xl font-black tracking-wider text-[#d4af37] font-serif block">
                  NXT IAS ACADEMY
                </span>
                <span className="text-[11px] text-[#f4ebd8] uppercase tracking-widest font-medium">
                  Learn • Lead • Serve
                </span>
              </div>
            </div>

            <p className="text-xs text-gray-300 leading-relaxed max-w-sm">
              India's premier hybrid civil services academy combining high-accuracy AI Pilot intelligence with seasoned ex-bureaucrats and senior UPSC teachers. Prepared according to the highest standards of Indian pedagogical integrity.
            </p>

            <div className="pt-2 flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded bg-[#380f1a] border border-[#d4af37]/40 text-[#d4af37]">
                <ShieldCheck className="w-3.5 h-3.5 text-[#ff7722]" /> DPDPA 2023 Compliant
              </span>
              <button 
                onClick={openAwsModal}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded bg-[#380f1a] border border-[#d4af37]/40 text-gray-200 hover:text-[#d4af37] transition"
              >
                <Server className="w-3.5 h-3.5 text-[#ff7722]" /> AWS SQS CBT Buffer
              </button>
            </div>
          </div>

          {/* Column 2: UPSC Pillars */}
          <div className="space-y-3">
            <h4 className="text-sm font-bold text-[#d4af37] font-serif uppercase tracking-wider">
              UPSC CSE Pillars
            </h4>
            <ul className="space-y-2 text-xs text-gray-300">
              <li>
                <a href="#ai-pilot" className="hover:text-[#d4af37] transition flex items-center gap-1.5">
                  <BookOpen className="w-3.5 h-3.5 text-[#ff7722]" />
                  <span>Prelims AI Pilot</span>
                </a>
              </li>
              <li>
                <a href="#mains-section" className="hover:text-[#d4af37] transition flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-[#ff7722]" />
                  <span>Mains Answer Evaluator</span>
                </a>
              </li>
              <li>
                <a href="#mains-section" className="hover:text-[#d4af37] transition flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-[#ff7722]" />
                  <span>Essay Writing Mentorship</span>
                </a>
              </li>
              <li>
                <a href="#human-intervention" className="hover:text-[#d4af37] transition flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-[#ff7722]" />
                  <span>Interview Board Panels</span>
                </a>
              </li>
              <li>
                <button onClick={openAwsModal} className="hover:text-[#d4af37] text-left transition flex items-center gap-1.5 text-[#d4af37]">
                  <Server className="w-3.5 h-3.5 text-[#ff7722]" />
                  <span>52k CBT Queue Benchmark</span>
                </button>
              </li>
            </ul>
          </div>

          {/* Column 3: Indian Law & Governance */}
          <div className="space-y-3">
            <h4 className="text-sm font-bold text-[#d4af37] font-serif uppercase tracking-wider">
              Indian Law & Compliance
            </h4>
            <ul className="space-y-2 text-xs text-gray-300">
              <li className="flex items-start gap-1.5">
                <Scale className="w-3.5 h-3.5 text-[#d4af37] shrink-0 mt-0.5" />
                <span>Digital Personal Data Protection Act, 2023 (DPDPA)</span>
              </li>
              <li className="flex items-start gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#d4af37] shrink-0 mt-0.5" />
                <span>Information Technology Rules, 2021 Compliant</span>
              </li>
              <li className="text-gray-400">
                Grievance Officer: Adv. R. C. Mathur<br/>
                <span className="font-mono text-[#d4af37]">grievance@nxtias.in</span>
              </li>
              <li>
                <button 
                  onClick={openAuthModal}
                  className="text-xs text-[#ff7722] hover:underline font-semibold"
                >
                  Verify Candidate Credentials
                </button>
              </li>
            </ul>
          </div>

          {/* Column 4: Offline Centers & Hubs */}
          <div className="space-y-3">
            <h4 className="text-sm font-bold text-[#d4af37] font-serif uppercase tracking-wider">
              Delhi Campuses
            </h4>
            <div className="space-y-2.5 text-xs text-gray-300">
              <div className="flex items-start gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#ff7722] shrink-0 mt-0.5" />
                <div>
                  <strong>Old Rajinder Nagar:</strong><br />
                  B-14, Commercial Complex, Near Karol Bagh Metro, New Delhi - 110060
                </div>
              </div>
              <div className="flex items-start gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#ff7722] shrink-0 mt-0.5" />
                <div>
                  <strong>Mukherjee Nagar:</strong><br />
                  Vikas Surya Complex, Banda Bahadur Marg, Delhi - 110009
                </div>
              </div>
              <div className="flex items-center gap-1.5 pt-1 text-[#d4af37]">
                <Phone className="w-3.5 h-3.5 text-[#ff7722]" />
                <span className="font-mono">+91 11 4982 7700</span>
              </div>
            </div>
          </div>

        </div>

        {/* Bottom Bar: Copyright, Hostinger & GitHub */}
        <div className="mt-12 pt-6 border-t border-[#d4af37]/20 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-gray-400">
          <div>
            © {new Date().getFullYear()} NXT IAS Academy (Futurenxt Edutech Pvt. Ltd.). All rights reserved across India.
          </div>

          <div className="flex items-center gap-4">
            <a 
              href="https://github.com/fnxtinterns-Main/NXTIAS.git" 
              target="_blank" 
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 text-gray-300 hover:text-[#d4af37] transition font-mono"
            >
              <GitBranch className="w-3.5 h-3.5 text-[#ff7722]" />
              <span>GitHub: fnxtinterns-Main/NXTIAS</span>
              <ExternalLink className="w-3 h-3" />
            </a>
            <span className="text-gray-600">|</span>
            <span className="text-[#d4af37]">Deployable to Hostinger Web App</span>
          </div>
        </div>

      </div>
    </footer>
  );
}
