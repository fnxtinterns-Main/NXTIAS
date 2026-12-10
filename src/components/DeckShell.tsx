"use client";

import React, { useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogOut, ShieldCheck } from "lucide-react";

interface DeckShellProps {
  title: string;
  roleLabel: string;
  expectedRole: "student" | "teacher" | "admin";
  username: string;
  children: React.ReactNode;
}

export default function DeckShell({
  title,
  roleLabel,
  expectedRole,
  username,
  children,
}: DeckShellProps) {
  const router = useRouter();

  useEffect(() => {
    const onPageShow = (e: PageTransitionEvent) => {
      if (!e.persisted) return;
      fetch("/api/auth/session", { credentials: "same-origin" })
        .then((res) => {
          if (res.status === 401) {
            window.location.assign("/login");
            return null;
          }
          return res.json();
        })
        .then((data) => {
          if (data && data.role && data.role !== expectedRole && data.deck_url) {
            window.location.assign(data.deck_url);
          }
        })
        .catch(() => {});
    };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, [expectedRole]);

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#faf7f2]">
      <header className="bg-[#35060F] text-white border-b border-[#D4AF37]/40 px-4 sm:px-8 h-16 flex items-center justify-between">
        <Link href="/" className="flex items-center gap-2.5">
          <Image
            src="/images/nxt-ias-logo.jpg"
            alt="NXT IAS"
            width={36}
            height={36}
            className="rounded-full border border-[#D4AF37]"
          />
          <div>
            <span className="font-black text-[#D4AF37] font-serif">{title}</span>
            <span className="ml-2 text-[10px] px-2 py-0.5 rounded bg-[#FF7722] text-white font-bold uppercase">
              {roleLabel}
            </span>
          </div>
        </Link>

        <div className="flex items-center gap-4 text-xs">
          <span className="hidden sm:inline-flex items-center gap-1 text-[#D4AF37]">
            <ShieldCheck className="w-3.5 h-3.5 text-[#FF7722]" /> {username}
          </span>
          <button
            onClick={handleLogout}
            className="px-3 py-1.5 rounded-lg bg-[#D4AF37] text-[#35060F] font-bold flex items-center gap-1.5 hover:brightness-105"
          >
            <LogOut className="w-3.5 h-3.5" /> Sign Out
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {children}
      </main>
    </div>
  );
}
