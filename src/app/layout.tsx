import type { Metadata, Viewport } from "next";
import "./globals.css";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
};

export const metadata: Metadata = {
  title: "NXT IAS | India's Premier Civil Services Academy (UPSC CSE)",
  description:
    "UPSC CSE preparation platform featuring Prelims AI Pilot, AI-assisted Mains & Essay evaluation with human teacher mentorship, and Interview Mock Boards.",
  icons: {
    icon: "/images/nxt-ias-logo.jpg",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="scroll-smooth">
      <body className="antialiased min-h-screen flex flex-col bg-[#faf7f2] text-[#241416]">
        {children}
      </body>
    </html>
  );
}
