import React from "react";
import Image from "next/image";
import Link from "next/link";
import { ShieldCheck, Scale, MapPin, Phone } from "lucide-react";

export default function Footer() {
  return (
    <footer className="bg-[#24040A] text-white border-t-2 border-[#D4AF37]/40">
      <div className="h-1.5 w-full bg-gradient-to-r from-[#D4AF37] via-[#FF7722] to-[#D4AF37]" />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 grid grid-cols-1 md:grid-cols-4 gap-8 text-xs">
        <div className="space-y-3">
          <div className="flex items-center gap-2.5">
            <Image
              src="/images/nxt-ias-logo.jpg"
              alt="NXT IAS"
              width={40}
              height={40}
              className="rounded-full border border-[#D4AF37]"
            />
            <div>
              <div className="text-lg font-black text-[#D4AF37] font-serif">NXT IAS</div>
              <div className="text-[10px] text-[#F4EBD8] uppercase tracking-widest">Learn • Lead • Serve</div>
            </div>
          </div>
          <p className="text-gray-300 leading-relaxed">
            India&apos;s hybrid UPSC CSE coaching platform combining AI Pilot intelligence with senior retired bureaucrats.
          </p>
        </div>

        <div className="space-y-2">
          <h4 className="font-bold text-[#D4AF37] uppercase tracking-wider font-serif">Portals</h4>
          <ul className="space-y-1.5 text-gray-300">
            <li><Link href="/" className="hover:text-[#D4AF37]">Home</Link></li>
            <li><Link href="/ai-pilot" className="hover:text-[#D4AF37]">Prelims AI Pilot</Link></li>
            <li><Link href="/human-intervention" className="hover:text-[#D4AF37]">Human Intervention</Link></li>
            <li><Link href="/login" className="hover:text-[#D4AF37]">Aspirant Login</Link></li>
          </ul>
        </div>

        <div className="space-y-2">
          <h4 className="font-bold text-[#D4AF37] uppercase tracking-wider font-serif">Indian Law Compliance</h4>
          <div className="flex items-center gap-1.5 text-gray-300">
            <ShieldCheck className="w-4 h-4 text-[#FF7722]" />
            <span>DPDPA 2023 Compliant</span>
          </div>
          <div className="flex items-center gap-1.5 text-gray-300">
            <Scale className="w-4 h-4 text-[#D4AF37]" />
            <span>IT Rules 2021 • grievance@nxtias.in</span>
          </div>
        </div>

        <div className="space-y-2">
          <h4 className="font-bold text-[#D4AF37] uppercase tracking-wider font-serif">Campuses</h4>
          <div className="flex items-start gap-1.5 text-gray-300">
            <MapPin className="w-4 h-4 text-[#FF7722] shrink-0" />
            <span>Old Rajinder Nagar &amp; Mukherjee Nagar, New Delhi</span>
          </div>
          <div className="flex items-center gap-1.5 text-[#D4AF37]">
            <Phone className="w-4 h-4 text-[#FF7722]" />
            <span>+91 11 4982 7700</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
