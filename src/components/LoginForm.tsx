"use client";

import React, { useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { ArrowRight, Lock, ShieldCheck } from "lucide-react";

interface LoginFormProps {
  adminOnly?: boolean;
  oauthEnabled?: boolean;
  initialError?: string;
  nextPath?: string;
}

export default function LoginForm({
  adminOnly = false,
  oauthEnabled = false,
  initialError = "",
  nextPath = "",
}: LoginFormProps) {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(initialError);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password, next: nextPath, adminOnly }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Sign in failed.");
        return;
      }
      router.push(data.redirect_url || data.deck_url || "/");
      router.refresh();
    } catch {
      setError("Network error while signing in.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-md w-full mx-auto bg-white rounded-2xl border-2 border-[#D4AF37] p-8 shadow-2xl space-y-5">
      <div className="text-center space-y-2">
        <div className="w-16 h-16 rounded-full border-2 border-[#D4AF37] bg-black mx-auto overflow-hidden">
          <Image src="/images/nxt-ias-logo.jpg" alt="NXT IAS" width={64} height={64} />
        </div>
        <h1 className="text-2xl font-black text-[#520d1b] font-serif">
          {adminOnly ? "Admin Deck Sign In" : "Sign in to NXT IAS"}
        </h1>
        <p className="text-xs text-gray-600">
          {adminOnly
            ? "Authorized administrator credentials required."
            : "Unified Email/User ID & OAuth 2.0 portal (DPDPA 2023 compliant)."}
        </p>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-300 text-xs font-semibold text-rose-800">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="login-username" className="block text-xs font-bold text-[#520d1b] mb-1">
            Email or User ID
          </label>
          <input
            id="login-username"
            type="text"
            required
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder={adminOnly ? "fnxt.admin@gmail.com" : "aspirant@nxtias.in"}
            autoComplete="username"
            className="w-full px-3.5 py-2.5 rounded-lg border border-gray-300 text-sm focus:border-[#520d1b] outline-none"
          />
        </div>

        <div>
          <label htmlFor="login-password" className="block text-xs font-bold text-[#520d1b] mb-1">
            Password
          </label>
          <input
            id="login-password"
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            className="w-full px-3.5 py-2.5 rounded-lg border border-gray-300 text-sm focus:border-[#520d1b] outline-none"
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full py-3 rounded-lg bg-gradient-to-r from-[#520d1b] to-[#35060F] text-[#D4AF37] font-bold text-sm flex items-center justify-center gap-2 hover:brightness-110 transition disabled:opacity-60"
        >
          <Lock className="w-4 h-4 text-[#FF7722]" />
          <span>{loading ? "Authenticating..." : "Sign In"}</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </form>

      {!adminOnly && oauthEnabled && (
        <>
          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-gray-200" />
            <span className="mx-3 text-[11px] font-semibold text-gray-400 uppercase">or</span>
            <div className="flex-grow border-t border-gray-200" />
          </div>
          <a
            href={`/api/oauth/login${nextPath ? `?next=${encodeURIComponent(nextPath)}` : ""}`}
            className="w-full py-2.5 rounded-lg border-2 border-[#D4AF37] text-[#520d1b] font-bold text-sm text-center block hover:bg-[#FAF7F2] transition"
          >
            Continue with OAuth 2.0
          </a>
        </>
      )}

      <div className="pt-2 border-t border-gray-100 text-[11px] text-gray-500 flex items-center justify-center gap-1.5">
        <ShieldCheck className="w-3.5 h-3.5 text-[#FF7722]" />
        <span>Session Key &amp; OAuth 2.0 Token Protected • DPDPA 2023</span>
      </div>
    </div>
  );
}
