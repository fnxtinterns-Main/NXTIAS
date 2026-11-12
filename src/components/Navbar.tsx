'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ShieldCheck, Cpu, UserCheck, LogIn, Menu, X, Landmark, Compass } from 'lucide-react';

interface NavbarProps {
  openAuthModal?: () => void;
}

export default function Navbar({ openAuthModal }: NavbarProps) {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navItems = [
    { href: '/', label: 'Home', icon: Landmark },
    { href: '/ai-pilot', label: 'AI PILOT', icon: Cpu, badge: 'Smart Prelims' },
    { href: '/human-intervention', label: 'HUMAN INTERVENTION', icon: UserCheck, badge: 'Ex-Bureaucrats' },
  ];

  return (
    <header className="sticky top-0 z-50 bg-[#35060F]/95 backdrop-blur-md border-b border-[#D4AF37]/30 text-white shadow-xl">
      {/* Top micro banner for Indian statutory compliance & academy prestige */}
      <div className="bg-[#24040A] text-[11px] py-1.5 px-4 sm:px-8 border-b border-[#D4AF37]/20 flex justify-between items-center text-[#F4EDE1]">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-[#FF7722] animate-pulse"></span>
          <span className="font-medium tracking-wide">
            NXT IAS ACADEMY — India's Premier Civil Services Mentorship (UPSC CSE 2026–2027)
          </span>
        </div>
        <div className="hidden sm:flex items-center gap-4 text-xs">
          <span className="inline-flex items-center gap-1.5 text-[#D4AF37]">
            <ShieldCheck className="w-3.5 h-3.5 text-[#FF7722]" /> DPDPA 2023 Compliant
          </span>
          <span className="text-gray-400">|</span>
          <span className="text-gray-300">New Delhi Centers: Rajinder Nagar & Mukherjee Nagar</span>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-20">
          
          {/* Left: Brand Logo & Title */}
          <div className="flex items-center gap-3">
            <Link href="/" className="flex items-center gap-3 group">
              <div className="relative w-12 h-12 rounded-full overflow-hidden border-2 border-[#D4AF37] shadow-lg bg-black shrink-0">
                <Image 
                  src="/images/nxt-ias-logo.jpg" 
                  alt="NXT IAS Logo" 
                  width={48} 
                  height={48} 
                  className="object-cover group-hover:scale-105 transition duration-300"
                  priority
                />
              </div>
              <div className="flex flex-col">
                <div className="flex items-center gap-1.5">
                  <span className="text-xl sm:text-2xl font-black tracking-wider text-[#D4AF37] font-serif">
                    NXT IAS
                  </span>
                  <span className="bg-[#FF7722] text-[10px] font-extrabold px-1.5 py-0.5 rounded text-white tracking-widest">
                    BHARAT
                  </span>
                </div>
                <span className="text-[10px] sm:text-[11px] text-[#F4EBD8] tracking-widest font-medium uppercase">
                  Learn • Lead • Serve
                </span>
              </div>
            </Link>
          </div>

          {/* Center 3 Nav Items: Home, AI PILOT, HUMAN INTERVENTION */}
          <nav className="hidden md:flex items-center space-x-2 lg:space-x-4">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`relative px-4 py-2 rounded-lg text-sm font-bold tracking-wide transition-all duration-200 flex items-center gap-2 ${
                    isActive
                      ? 'bg-[#4A0A16] text-[#D4AF37] border border-[#D4AF37]/70 shadow-md'
                      : 'text-[#FAF7F2] hover:text-[#D4AF37] hover:bg-[#4A0A16]/50'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${isActive ? 'text-[#D4AF37]' : 'text-gray-300'}`} />
                  <span>{item.label}</span>
                  {item.badge && (
                    <span className="hidden lg:inline text-[9px] uppercase px-1.5 py-0.5 rounded bg-[#D4AF37]/20 text-[#D4AF37] border border-[#D4AF37]/40">
                      {item.badge}
                    </span>
                  )}
                  {isActive && (
                    <span className="absolute bottom-0 left-1/2 transform -translate-x-1/2 w-8 h-0.5 bg-[#D4AF37] rounded-full"></span>
                  )}
                </Link>
              );
            })}
          </nav>

          {/* Right Side: Login / Sign Up according to Indian Law */}
          <div className="hidden sm:flex items-center gap-3">
            <Link
              href="/login"
              className="flex items-center gap-2 px-5 py-2.5 rounded-lg bg-gradient-to-r from-[#D4AF37] via-[#F3EBD4] to-[#C49A26] text-[#35060F] font-bold text-sm tracking-wide shadow-lg hover:shadow-[#D4AF37]/20 hover:scale-[1.02] transition active:scale-[0.98] border border-[#D4AF37]"
            >
              <LogIn className="w-4 h-4 text-[#35060F]" />
              <span>Login / Sign Up</span>
            </Link>
          </div>

          {/* Mobile Hamburger Button */}
          <div className="flex md:hidden items-center gap-2">
            <Link
              href="/login"
              className="px-3 py-1.5 text-xs rounded bg-[#D4AF37] text-[#35060F] font-bold"
            >
              Login
            </Link>
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-2 text-white hover:text-[#D4AF37] focus:outline-none"
              aria-label="Toggle Navigation Menu"
            >
              {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>

        </div>
      </div>

      {/* Mobile Menu Dropdown */}
      {mobileMenuOpen && (
        <div className="md:hidden bg-[#24040A] border-b border-[#D4AF37]/40 px-4 pt-3 pb-5 space-y-2 animate-fadeIn">
          {navItems.map((item) => {
            const isActive = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileMenuOpen(false)}
                className={`w-full text-left px-4 py-3 rounded-md text-sm font-semibold flex items-center justify-between ${
                  isActive 
                    ? 'bg-[#4A0A16] text-[#D4AF37] border border-[#D4AF37]' 
                    : 'text-white hover:bg-[#35060F]'
                }`}
              >
                <span>{item.label}</span>
                {item.badge && (
                  <span className="text-[10px] bg-[#D4AF37]/20 text-[#D4AF37] px-2 py-0.5 rounded border border-[#D4AF37]/40">
                    {item.badge}
                  </span>
                )}
              </Link>
            );
          })}
          <div className="pt-2 border-t border-[#D4AF37]/20">
            <Link
              href="/login"
              onClick={() => setMobileMenuOpen(false)}
              className="w-full block text-center py-3 bg-gradient-to-r from-[#D4AF37] to-[#C49A26] text-[#35060F] font-bold text-sm rounded-md shadow"
            >
              Login / Sign Up (DPDPA 2023 Compliant)
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}
