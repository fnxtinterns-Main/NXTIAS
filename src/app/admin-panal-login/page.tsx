import React from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import LoginForm from "@/components/LoginForm";
import { decodeJwtToken } from "@/lib/auth";
import { getDeckUrlForRole, isSessionActive } from "@/lib/store";

export default async function AdminLoginPage({
  searchParams,
}: {
  searchParams: { next?: string; error?: string };
}) {
  const token = cookies().get("nxtias_access_token")?.value || "";
  if (token) {
    const { payload } = await decodeJwtToken(token, "access");
    if (payload?.session_key && isSessionActive(payload.session_key, payload.sub)) {
      redirect(getDeckUrlForRole(payload.role));
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#faf7f2]">
      <Navbar />
      <main className="flex-1 py-14 px-4 flex items-center justify-center">
        <LoginForm
          adminOnly={true}
          oauthEnabled={false}
          initialError={searchParams.error || ""}
          nextPath="/manage/dashboard"
        />
      </main>
      <Footer />
    </div>
  );
}
