import React from "react";
import Link from "next/link";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";

export default function ForbiddenPage({
  searchParams,
}: {
  searchParams: { deck?: string };
}) {
  const ownDeck =
    searchParams.deck && searchParams.deck.startsWith("/") && !searchParams.deck.startsWith("//")
      ? searchParams.deck
      : "/login";

  return (
    <div className="min-h-screen flex flex-col bg-[#faf7f2]">
      <meta httpEquiv="refresh" content={`2;url=${ownDeck}`} />
      <Navbar />
      <main className="flex-1 flex items-center justify-center px-4 py-16">
        <div className="max-w-lg w-full bg-white rounded-2xl border-2 border-[#D4AF37] p-8 text-center shadow-xl space-y-4">
          <span className="inline-block px-3 py-1 rounded-full bg-[#520d1b] text-[#D4AF37] text-xs font-bold uppercase">
            403 • Access Restricted
          </span>
          <h1 className="text-2xl font-black text-[#520d1b] font-serif">
            You don&apos;t have permission to view this deck
          </h1>
          <p className="text-xs text-gray-600">
            This portal is strictly locked by role. Redirecting you to your authorized deck...
          </p>
          <div className="pt-2 flex justify-center gap-3">
            <Link href="/" className="px-4 py-2 rounded-lg border border-gray-300 text-xs font-bold text-gray-700">
              Home
            </Link>
            <Link href={ownDeck} className="px-4 py-2 rounded-lg bg-[#520d1b] text-[#D4AF37] text-xs font-bold">
              Return to My Deck
            </Link>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
