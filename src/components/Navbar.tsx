'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ShieldCheck, Cpu, UserCheck, LogIn, Server, Menu, X, Scale } from 'lucide-react';

interface NavbarProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  openAuthModal: () => void;
  openAwsModal: () => void;
}

export default function Navbar({ activeTab, setActiveTab, openAuthModal, openAwsModal }: NavbarProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navItems = [
    { id: 'home', label: 'Home', icon: Scale },
    { id: 'ai-pilot', label: 'AI PILOT', icon: Cpu, badge: 'Smart Prelims' },
    { id: 'human-intervention', label: 'HUMAN INTERVENTION', icon: UserCheck, badge: 'Ex-IAS Faculty' },
  ];

  const handleNavClick = (id: string) => {
    setActiveTab(id);
    setMobileMenuOpen(false);
    const element = document.getElementById(id);
    if (element) {
      element.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <header className="sticky top-0 z-50 bg-[#380f1a]/95 backdrop-blur-md border-b border-[#d4af37]/30 text-white shadow-xl">
      {/* Top micro banner for Indian statutory compliance & Hostinger notice */}
      <div className="bg-[#24060e] text-[11px] py-1 px-4 border-b border-[#d4af37]/20 flex justify-between items-center text-[#f4ede1]">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-[#ff7722] animate-pulse"></span>
          <span>NXT IAS Academy • Designed for Civil Services Aspirants (UPSC CSE 2026-2027)</span>
        </div>
        <div className="flex items-center gap-4">
          <span className="hidden sm:inline-flex items-center gap-1 text-[#d4af37]">
            <ShieldCheck className="w-3.5 h-3.5" /> DPDPA 2023 Compliant
          </span>
          <button 
            onClick={openAwsModal}
            className="inline-flex items-center gap-1 text-[#ff7722] hover:text-[#d4af37] transition font-medium"
          >
            <Server className="w-3 h-3" /> AWS SQS Buffer Tech
          </button>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-20">
          
          {/* Left: Brand Logo & Title */}
          <div className="flex items-center gap-3">
            <Link href="/" className="flex items-center gap-3 group">
              <div className="relative w-12 h-12 rounded-full overflow-hidden border-2 border-[#d4af37] shadow-lg bg-black">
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
                  <span className="text-xl sm:text-2xl font-black tracking-wider text-[#d4af37] font-serif">
                    NXT IAS
                  </span>
                  <span className="bg-[#ff7722] text-[10px] font-bold px-1.5 py-0.5 rounded text-white tracking-widest">
                    INDIA
                  </span>
                </div>
                <span className="text-[10px] sm:text-[11px] text-[#f4ebd8] tracking-widest font-medium uppercase">
                  Learn • Lead • Serve
                </span>
              </div>
            </Link>
          </div>

          {/* Center 3 Nav Items: Home, AI PILOT, HUMAN INTERVENTION */}
          <nav className="hidden md:flex items-center space-x-1 lg:space-x-3">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => handleNavClick(item.id)}
                  className={`relative px-4 py-2 rounded-lg text-sm font-bold tracking-wide transition-all duration-200 flex items-center gap-2 ${
                    isActive
                      ? 'bg-[#520d1b] text-[#d4af37] border border-[#d4af37]/60 shadow-inner'
                      : 'text-[#faf7f2] hover:text-[#d4af37] hover:bg-[#520d1b]/40'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${isActive ? 'text-[#d4af37]' : 'text-gray-300'}`} />
                  <span>{item.label}</span>
                  {item.badge && (
                    <span className="hidden lg:inline text-[9px] uppercase px-1.5 py-0.5 rounded bg-[#d4af37]/20 text-[#d4af37] border border-[#d4af37]/30">
                      {item.badge}
                    </span>
                  )}
                  {isActive && (
                    <span className="absolute bottom-0 left-1/2 transform -translate-x-1/2 w-8 h-0.5 bg-[#d4af37] rounded-full"></span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right Side: Login / Sign Up according to Indian Law */}
          <div className="hidden sm:flex items-center gap-3">
            <button
              onClick={openAwsModal}
              className="hidden xl:flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#d4af37]/40 bg-[#290812] text-xs text-[#d4af37] hover:bg-[#520d1b] transition"
              title="Inspect AWS SQS CBT Ingestion Buffer & Aurora PostgreSQL Architecture"
            >
              <Server className="w-3.5 h-3.5 text-[#ff7722]" />
              <span>AWS SQS Stack</span>
            </button>

            <button
              onClick={openAuthModal}
              className="flex items-center gap-2 px-5 py-2.5 rounded-lg bg-gradient-to-r from-[#d4af37] via-[#f3ebd4] to-[#c49a26] text-[#380f1a] font-bold text-sm tracking-wide shadow-lg hover:shadow-[#d4af37]/20 hover:scale-[1.02] transition active:scale-[0.98] border border-[#d4af37]"
            >
              <LogIn className="w-4 h-4 text-[#380f1a]" />
              <span>Login / Sign Up</span>
            </button>
          </div>

          {/* Mobile Hamburger Button */}
          <div className="flex md:hidden items-center gap-2">
            <button
              onClick={openAuthModal}
              className="p-2 text-xs rounded bg-[#d4af37] text-[#380f1a] font-bold"
            >
              Login
            </button>
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-2 text-white hover:text-[#d4af37] focus:outline-none"
              aria-label="Toggle Navigation Menu"
            >
              {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>

        </div>
      </div>

      {/* Mobile Menu Dropdown */}
      {mobileMenuOpen && (
        <div className="md:hidden bg-[#290812] border-b border-[#d4af37]/40 px-4 pt-3 pb-5 space-y-2 animate-fadeIn">
          {navItems.map((item) => (
            <button
              key={item.id}
              onClick={() => handleNavClick(item.id)}
              className={`w-full text-left px-4 py-3 rounded-md text-sm font-semibold flex items-center justify-between ${
                activeTab === item.id 
                  ? 'bg-[#520d1b] text-[#d4af37] border border-[#d4af37]' 
                  : 'text-white hover:bg-[#380f1a]'
              }`}
            >
              <span>{item.label}</span>
              {item.badge && (
                <span className="text-[10px] bg-[#d4af37]/20 text-[#d4af37] px-2 py-0.5 rounded border border-[#d4af37]/40">
                  {item.badge}
                </span>
              )}
            </button>
          ))}
          <div className="pt-2 border-t border-[#d4af37]/20 flex flex-col gap-2">
            <button
              onClick={() => { setMobileMenuOpen(false); openAwsModal(); }}
              className="w-full text-center py-2.5 text-xs text-[#d4af37] border border-[#d4af37]/40 rounded-md bg-[#380f1a]"
            >
              View AWS SQS Architecture Benchmark
            </button>
            <button
              onClick={() => { setMobileMenuOpen(false); openAuthModal(); }}
              className="w-full text-center py-3 bg-gradient-to-r from-[#d4af37] to-[#c49a26] text-[#380f1a] font-bold text-sm rounded-md shadow"
            >
              Login / Sign Up (DPDPA 2023 Compliant)
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
