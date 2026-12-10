"use client";

import React, { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Cpu, Landmark, LogIn, Menu, UserCheck, X } from "lucide-react";

export default function Navbar() {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems = [
    { href: "/", label: "Home", icon: Landmark },
    { href: "/ai-pilot", label: "AI PILOT", icon: Cpu },
    { href: "/human-intervention", label: "HUMAN INTERVENTION", icon: UserCheck },
  ];

  return (
    <header className="sticky top-0 z-50 bg-[#35060F]/95 backdrop-blur-md border-b border-[#D4AF37]/30 text-white shadow-xl">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-20">
          <Link href="/" className="flex items-center gap-3 group">
            <div className="relative w-12 h-12 rounded-full overflow-hidden border-2 border-[#D4AF37] bg-black shrink-0">
              <Image
                src="/images/nxt-ias-logo.jpg"
                alt="NXT IAS Logo"
                width={48}
                height={48}
                className="object-cover"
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
              <span className="text-[10px] sm:text-[11px] text-[#F4EBD8] tracking-widest uppercase">
                Learn • Lead • Serve
              </span>
            </div>
          </Link>

          <nav className="hidden md:flex items-center space-x-3">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`px-4 py-2 rounded-lg text-sm font-bold tracking-wide transition flex items-center gap-2 ${
                    isActive
                      ? "bg-[#4A0A16] text-[#D4AF37] border border-[#D4AF37]/70"
                      : "text-[#FAF7F2] hover:text-[#D4AF37] hover:bg-[#4A0A16]/50"
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="hidden sm:flex items-center">
            <Link
              href="/login"
              className="flex items-center gap-2 px-5 py-2.5 rounded-lg bg-gradient-to-r from-[#D4AF37] via-[#F3EBD4] to-[#C49A26] text-[#35060F] font-bold text-sm shadow-lg border border-[#D4AF37] hover:brightness-105 transition"
            >
              <LogIn className="w-4 h-4" />
              <span>Login / Sign Up</span>
            </Link>
          </div>

          <button
            onClick={() => setMobileOpen(!mobileOpen)}
            className="md:hidden p-2 text-white hover:text-[#D4AF37]"
            aria-label="Toggle Menu"
          >
            {mobileOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="md:hidden bg-[#24040A] border-b border-[#D4AF37]/40 px-4 py-4 space-y-2">
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className="block px-4 py-2.5 rounded-md text-sm font-semibold text-white hover:bg-[#4A0A16]"
            >
              {item.label}
            </Link>
          ))}
          <Link
            href="/login"
            onClick={() => setMobileOpen(false)}
            className="block text-center py-2.5 bg-[#D4AF37] text-[#35060F] font-bold text-sm rounded-md"
          >
            Login / Sign Up
          </Link>
        </div>
      )}
    </header>
  );
}
