'use client';

import React, { useState } from 'react';
import Navbar from '@/components/Navbar';
import HeroBanner from '@/components/HeroBanner';
import PrelimsSection from '@/components/PrelimsSection';
import MainsSection from '@/components/MainsSection';
import InterviewSection from '@/components/InterviewSection';
import Footer from '@/components/Footer';
import AuthModal from '@/components/AuthModal';
import AwsArchitectureModal from '@/components/AwsArchitectureModal';

export default function HomePage() {
  const [activeTab, setActiveTab] = useState('home');
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [awsModalOpen, setAwsModalOpen] = useState(false);

  const scrollToComponent = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <div className="flex-1 flex flex-col bg-[#faf7f2]">
      {/* Navigation Bar */}
      <Navbar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        openAuthModal={() => setAuthModalOpen(true)}
        openAwsModal={() => setAwsModalOpen(true)}
      />

      {/* Hero Section with Newly Generated IAS Model Banner */}
      <main className="flex-1">
        <HeroBanner
          onSelectComponent={scrollToComponent}
          openAuthModal={() => setAuthModalOpen(true)}
          openAwsModal={() => setAwsModalOpen(true)}
        />

        {/* Pillar 1: Prelims Section with AI Pilot */}
        <PrelimsSection
          openAwsModal={() => setAwsModalOpen(true)}
        />

        {/* Pillar 2: Mains & Essay Section with AI Report + Human Teacher */}
        <MainsSection />

        {/* Pillar 3: Interview Round with AI Board + Human Panel */}
        <InterviewSection />
      </main>

      {/* Footer */}
      <Footer
        openAuthModal={() => setAuthModalOpen(true)}
        openAwsModal={() => setAwsModalOpen(true)}
      />

      {/* Indian Law Compliant Login / Sign Up Modal (DPDPA 2023) */}
      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
      />

      {/* AWS SQS CBT Ingestion Buffer & Aurora PostgreSQL Architecture Modal */}
      <AwsArchitectureModal
        isOpen={awsModalOpen}
        onClose={() => setAwsModalOpen(false)}
      />
    </div>
  );
}
