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
  FileText, 
  BookOpen, 
  Users, 
  Compass,
  ArrowRight
} from 'lucide-react';

export default function Footer() {
  return (
    <footer className="bg-[#24040A] text-white border-t-2 border-[#D4AF37]/40 relative overflow-hidden">
      {/* Decorative top border bar with Indian Saffron accent */}
      <div className="h-1.5 w-full bg-gradient-to-r from-[#D4AF37] via-[#FF7722] to-[#D4AF37]" />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
        
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-10">
          
          {/* Column 1: Brand & Ethos */}
          <div className="lg:col-span-2 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-full overflow-hidden border-2 border-[#D4AF37] bg-black">
                <Image 
                  src="/images/nxt-ias-logo.jpg" 
                  alt="NXT IAS Logo" 
                  width={48} 
                  height={48} 
                  className="object-cover"
                />
              </div>
              <div>
                <span className="text-2xl font-black tracking-wider text-[#D4AF37] font-serif block">
                  NXT IAS ACADEMY
                </span>
                <span className="text-[11px] text-[#F4EBD8] uppercase tracking-widest font-medium">
                  Learn • Lead • Serve
                </span>
              </div>
            </div>

            <p className="text-xs text-gray-300 leading-relaxed max-w-sm">
              India's premier civil services academy blending AI Pilot cognitive intelligence with seasoned ex-bureaucrats and senior UPSC teachers. Prepared according to the highest standards of Indian pedagogical integrity.
            </p>

            <div className="pt-2 flex items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded bg-[#35060F] border border-[#D4AF37]/40 text-[#D4AF37]">
                <ShieldCheck className="w-3.5 h-3.5 text-[#FF7722]" /> DPDPA 2023 Compliant
              </span>
            </div>
          </div>

          {/* Column 2: Navigation Links */}
          <div className="space-y-3">
            <h4 className="text-sm font-bold text-[#D4AF37] font-serif uppercase tracking-wider">
              Academy Portals
            </h4>
            <ul className="space-y-2.5 text-xs text-gray-300">
              <li>
                <Link href="/" className="hover:text-[#D4AF37] transition flex items-center gap-1.5">
                  <ArrowRight className="w-3 h-3 text-[#FF7722]" />
                  <span>Home</span>
                </Link>
              </li>
              <li>
                <Link href="/ai-pilot" className="hover:text-[#D4AF37] transition flex items-center gap-1.5">
                  <Compass className="w-3 h-3 text-[#FF7722]" />
                  <span>Prelims AI Pilot</span>
                </Link>
              </li>
              <li>
                <Link href="/human-intervention" className="hover:text-[#D4AF37] transition flex items-center gap-1.5">
                  <FileText className="w-3 h-3 text-[#FF7722]" />
                  <span>Mains & Essay Writing</span>
                </Link>
              </li>
              <li>
                <Link href="/human-intervention#interview-board" className="hover:text-[#D4AF37] transition flex items-center gap-1.5">
                  <Users className="w-3 h-3 text-[#FF7722]" />
                  <span>Interview Round (AI & Human)</span>
                </Link>
              </li>
              <li>
                <Link href="/login" className="hover:text-[#D4AF37] transition flex items-center gap-1.5">
                  <ShieldCheck className="w-3 h-3 text-[#FF7722]" />
                  <span>Aspirant Login / Register</span>
                </Link>
              </li>
            </ul>
          </div>

          {/* Column 3: Indian Law & Governance */}
          <div className="space-y-3">
            <h4 className="text-sm font-bold text-[#D4AF37] font-serif uppercase tracking-wider">
              Legal & Compliance
            </h4>
            <ul className="space-y-2 text-xs text-gray-300">
              <li className="flex items-start gap-1.5">
                <Scale className="w-3.5 h-3.5 text-[#D4AF37] shrink-0 mt-0.5" />
                <span>Digital Personal Data Protection Act, 2023 (DPDPA)</span>
              </li>
              <li className="flex items-start gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#D4AF37] shrink-0 mt-0.5" />
                <span>Information Technology Rules, 2021</span>
              </li>
              <li className="text-gray-400">
                Grievance Officer: Adv. R. C. Mathur<br/>
                <span className="font-mono text-[#D4AF37]">grievance@nxtias.in</span>
              </li>
            </ul>
          </div>

          {/* Column 4: Offline Centers */}
          <div className="space-y-3">
            <h4 className="text-sm font-bold text-[#D4AF37] font-serif uppercase tracking-wider">
              Delhi Campuses
            </h4>
            <div className="space-y-2.5 text-xs text-gray-300">
              <div className="flex items-start gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#FF7722] shrink-0 mt-0.5" />
                <div>
                  <strong>Old Rajinder Nagar:</strong><br />
                  B-14, Commercial Complex, Near Karol Bagh Metro, New Delhi - 110060
                </div>
              </div>
              <div className="flex items-start gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#FF7722] shrink-0 mt-0.5" />
                <div>
                  <strong>Mukherjee Nagar:</strong><br />
                  Vikas Surya Complex, Banda Bahadur Marg, Delhi - 110009
                </div>
              </div>
              <div className="flex items-center gap-1.5 pt-1 text-[#D4AF37]">
                <Phone className="w-3.5 h-3.5 text-[#FF7722]" />
                <span className="font-mono">+91 11 4982 7700</span>
              </div>
            </div>
          </div>

        </div>

        {/* Bottom Bar: Copyright */}
        <div className="mt-12 pt-6 border-t border-[#D4AF37]/20 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-gray-400">
          <div>
            © {new Date().getFullYear()} NXT IAS Academy (Futurenxt Edutech Pvt. Ltd.). All rights reserved across India.
          </div>

          <div className="flex items-center gap-4">
            <span className="text-[#D4AF37]">National Civil Services Academy Portal</span>
            <span className="text-gray-600">|</span>
            <Link href="/login" className="text-gray-300 hover:text-[#D4AF37]">Candidate Verification</Link>
          </div>
        </div>

      </div>
    </footer>
  );
}
