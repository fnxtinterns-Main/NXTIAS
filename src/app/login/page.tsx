import React from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import LoginForm from "@/components/LoginForm";
import { decodeJwtToken, resolvePostLoginRedirect } from "@/lib/auth";
import { isOAuthConfigured } from "@/lib/oauth";
import { isSessionActive } from "@/lib/store";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: { next?: string; error?: string };
}) {
  const token = cookies().get("nxtias_access_token")?.value || "";
  if (token) {
    const { payload } = await decodeJwtToken(token, "access");
    if (payload?.session_key && isSessionActive(payload.session_key, payload.sub)) {
      redirect(resolvePostLoginRedirect(payload.role, searchParams.next || ""));
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#faf7f2]">
      <Navbar />
      <main className="flex-1 py-14 px-4 flex items-center justify-center">
        <LoginForm
          adminOnly={false}
          oauthEnabled={isOAuthConfigured()}
          initialError={searchParams.error || ""}
          nextPath={searchParams.next || ""}
        />
      </main>
      <Footer />
    </div>
  );
}
