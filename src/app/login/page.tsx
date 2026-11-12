'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import { 
  ShieldCheck, 
  Phone, 
  Mail, 
  CheckCircle2, 
  Scale, 
  ArrowRight,
  Lock,
  Landmark
} from 'lucide-react';

export default function LoginPage() {
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [method, setMethod] = useState<'phone' | 'email'>('phone');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpValue, setOtpValue] = useState('');
  const [isSuccess, setIsSuccess] = useState(false);
  const [consentDpdp, setConsentDpdp] = useState(false);
  const [consentAge, setConsentAge] = useState(false);
  const [consentComm, setConsentComm] = useState(true);
  const [showLegalDetails, setShowLegalDetails] = useState(false);

  const handleSendOtp = (e: React.FormEvent) => {
    e.preventDefault();
    if (authMode === 'signup' && (!consentDpdp || !consentAge)) {
      alert('Under Indian law (DPDPA 2023), please provide mandatory consent for data processing and confirm age eligibility.');
      return;
    }
    setOtpSent(true);
  };

  const handleVerifyOtp = (e: React.FormEvent) => {
    e.preventDefault();
    setIsSuccess(true);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF7F2]">
      <Navbar />

      <main className="flex-1 py-14 px-4 sm:px-6 lg:px-8 flex items-center justify-center">
        <div className="max-w-md w-full bg-white rounded-2xl border-2 border-[#D4AF37] p-8 shadow-2xl relative overflow-hidden">
          
          {/* Logo & Header */}
          <div className="text-center mb-6">
            <div className="w-16 h-16 rounded-full border-2 border-[#D4AF37] bg-black mx-auto overflow-hidden shadow-md mb-3 flex items-center justify-center">
              <Image
                src="/images/nxt-ias-logo.jpg"
                alt="NXT IAS Emblem"
                width={64}
                height={64}
                className="object-cover"
              />
            </div>
            <h1 className="text-2xl font-black text-[#520d1b] font-serif">
              NXT IAS Aspirant Portal
            </h1>
            <p className="text-xs text-gray-600 mt-1">
              Compliant with Digital Personal Data Protection Act (DPDPA), 2023
            </p>
          </div>

          {/* Mode Switcher */}
          <div className="flex border-b border-gray-200 mb-6 text-sm font-bold">
            <button
              onClick={() => { setAuthMode('login'); setOtpSent(false); }}
              className={`flex-1 pb-2.5 text-center transition ${
                authMode === 'login'
                  ? 'border-b-2 border-[#520d1b] text-[#520d1b]'
                  : 'text-gray-400 hover:text-gray-700'
              }`}
            >
              Aspirant Login
            </button>
            <button
              onClick={() => { setAuthMode('signup'); setOtpSent(false); }}
              className={`flex-1 pb-2.5 text-center transition ${
                authMode === 'signup'
                  ? 'border-b-2 border-[#520d1b] text-[#520d1b]'
                  : 'text-gray-400 hover:text-gray-700'
              }`}
            >
              New Registration
            </button>
          </div>

          {isSuccess ? (
            <div className="py-8 text-center space-y-4 animate-fadeIn">
              <div className="w-16 h-16 bg-emerald-100 text-emerald-700 rounded-full flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-9 h-9" />
              </div>
              <h4 className="text-xl font-bold text-gray-900 font-serif">
                Verification Successful!
              </h4>
              <p className="text-xs text-gray-600">
                You are now authenticated. Access your Prelims AI Pilot and Human Intervention studio below:
              </p>
              <div className="pt-4 flex flex-col gap-2">
                <Link
                  href="/ai-pilot"
                  className="w-full py-2.5 rounded-lg bg-[#520d1b] text-[#D4AF37] font-bold text-xs"
                >
                  Go to Prelims AI Pilot →
                </Link>
                <Link
                  href="/human-intervention"
                  className="w-full py-2.5 rounded-lg bg-gradient-to-r from-[#D4AF37] to-[#C49A26] text-[#35060F] font-bold text-xs"
                >
                  Go to Human Intervention Studio →
                </Link>
              </div>
            </div>
          ) : (
            <div>
              {/* Method Toggle: Mobile (+91) vs Email */}
              <div className="flex items-center gap-2 mb-4">
                <button
                  type="button"
                  onClick={() => { setMethod('phone'); setOtpSent(false); }}
                  className={`flex-1 py-2 text-xs font-semibold rounded-lg border flex items-center justify-center gap-1.5 transition ${
                    method === 'phone'
                      ? 'bg-[#520d1b] text-[#D4AF37] border-[#520d1b]'
                      : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                  }`}
                >
                  <Phone className="w-3.5 h-3.5" />
                  <span>+91 Mobile OTP</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setMethod('email'); setOtpSent(false); }}
                  className={`flex-1 py-2 text-xs font-semibold rounded-lg border flex items-center justify-center gap-1.5 transition ${
                    method === 'email'
                      ? 'bg-[#520d1b] text-[#D4AF37] border-[#520d1b]'
                      : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                  }`}
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>Email Authentication</span>
                </button>
              </div>

              {!otpSent ? (
                <form onSubmit={handleSendOtp} className="space-y-4">
                  {authMode === 'signup' && (
                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1">
                        Full Legal Name (as per Matriculation Certificate):
                      </label>
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="e.g. Aarav Sharma"
                        className="w-full text-xs sm:text-sm p-3 bg-white border border-gray-300 rounded-lg focus:border-[#520d1b] outline-none text-gray-800"
                      />
                    </div>
                  )}

                  {method === 'phone' ? (
                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1">
                        Indian Mobile Number:
                      </label>
                      <div className="flex">
                        <span className="inline-flex items-center px-3 text-xs font-bold text-gray-700 bg-gray-100 border border-r-0 border-gray-300 rounded-l-lg">
                          +91
                        </span>
                        <input
                          type="tel"
                          required
                          pattern="[6-9][0-9]{9}"
                          maxLength={10}
                          value={phoneNumber}
                          onChange={(e) => setPhoneNumber(e.target.value)}
                          placeholder="9876543210"
                          className="w-full text-xs sm:text-sm p-3 bg-white border border-gray-300 rounded-r-lg focus:border-[#520d1b] outline-none text-gray-800 font-mono"
                        />
                      </div>
                      <p className="text-[10px] text-gray-500 mt-1">
                        TRAI & DLT verified OTP will be dispatched via SMS.
                      </p>
                    </div>
                  ) : (
                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1">
                        Email Address:
                      </label>
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="aspirant@nxtias.in"
                        className="w-full text-xs sm:text-sm p-3 bg-white border border-gray-300 rounded-lg focus:border-[#520d1b] outline-none text-gray-800"
                      />
                    </div>
                  )}

                  {/* Indian Statutory Consent Checkboxes (DPDPA 2023) */}
                  {authMode === 'signup' && (
                    <div className="p-3.5 bg-[#FAF7F2] rounded-xl border border-gray-200 space-y-2 text-[11px] text-gray-700">
                      <label className="flex items-start gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={consentDpdp}
                          onChange={(e) => setConsentDpdp(e.target.checked)}
                          className="mt-0.5 rounded text-[#520d1b] focus:ring-[#520d1b]"
                          required
                        />
                        <span>
                          <strong>Consent under DPDPA, 2023:</strong> I grant unconditional consent to NXT IAS to process my contact details, test answers, and academic records solely for UPSC preparation, AI rubric grading, and mentor guidance.
                        </span>
                      </label>

                      <label className="flex items-start gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={consentAge}
                          onChange={(e) => setConsentAge(e.target.checked)}
                          className="mt-0.5 rounded text-[#520d1b] focus:ring-[#520d1b]"
                          required
                        />
                        <span>
                          <strong>Age Eligibility:</strong> I confirm I am 18 years of age or older, eligible to contract under the Indian Contract Act, 1872.
                        </span>
                      </label>

                      <label className="flex items-start gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={consentComm}
                          onChange={(e) => setConsentComm(e.target.checked)}
                          className="mt-0.5 rounded text-[#520d1b] focus:ring-[#520d1b]"
                        />
                        <span className="text-gray-500">
                          Optional: Receive UPSC CSE official notifications, answer writing tips, and seminar alerts via WhatsApp / SMS.
                        </span>
                      </label>
                    </div>
                  )}

                  <button
                    type="submit"
                    className="w-full py-3 rounded-lg bg-gradient-to-r from-[#D4AF37] via-[#F3EBD4] to-[#C49A26] text-[#35060F] font-bold text-sm tracking-wide shadow-md hover:brightness-105 transition flex items-center justify-center gap-2 border border-[#D4AF37]"
                  >
                    <span>{authMode === 'login' ? 'Send OTP for Instant Login' : 'Proceed to OTP Verification'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>
              ) : (
                <form onSubmit={handleVerifyOtp} className="space-y-4">
                  <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 flex items-center justify-between">
                    <span>
                      OTP sent to <strong>{method === 'phone' ? `+91 ${phoneNumber || '9876543210'}` : email}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => setOtpSent(false)}
                      className="text-xs text-[#520d1b] underline font-bold"
                    >
                      Change
                    </button>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">
                      Enter 6-Digit OTP:
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={6}
                      value={otpValue}
                      onChange={(e) => setOtpValue(e.target.value)}
                      placeholder="Enter 123456"
                      className="w-full text-center tracking-[0.5em] text-lg font-bold p-3 bg-white border border-gray-300 rounded-lg focus:border-[#520d1b] outline-none text-gray-800 font-mono"
                    />
                    <p className="text-[10px] text-gray-500 text-center mt-1">
                      (Demo: Enter any 6 digits to verify)
                    </p>
                  </div>

                  <button
                    type="submit"
                    className="w-full py-3 rounded-lg bg-[#520d1b] text-[#D4AF37] font-bold text-sm tracking-wide shadow hover:bg-[#380f1a] transition"
                  >
                    Verify & Access Academy Portal
                  </button>
                </form>
              )}

              {/* Legal Disclosures */}
              <div className="mt-6 pt-4 border-t border-gray-200">
                <button
                  type="button"
                  onClick={() => setShowLegalDetails(!showLegalDetails)}
                  className="w-full flex items-center justify-between text-[11px] text-[#520d1b] font-semibold hover:underline"
                >
                  <span className="flex items-center gap-1.5">
                    <Scale className="w-3.5 h-3.5 text-[#D4AF37]" />
                    Indian Legal & Data Protection Compliance Disclosures
                  </span>
                  <span>{showLegalDetails ? '▲' : '▼'}</span>
                </button>

                {showLegalDetails && (
                  <div className="mt-3 p-3 bg-[#FAF7F2] rounded-lg border border-gray-200 text-[10px] text-gray-600 space-y-1.5 leading-relaxed">
                    <p><strong>1. Data Fiduciary:</strong> Futurenxt Edutech Pvt. Ltd. (NXT IAS Academy), New Delhi, India.</p>
                    <p><strong>2. Grievance Redressal Officer (IT Rules, 2021 & DPDPA, 2023):</strong> Advocate R. C. Mathur, Legal Cell, Old Rajinder Nagar, New Delhi - 110060. Email: <code>grievance@nxtias.in</code>.</p>
                    <p><strong>3. Right to Correction / Erasure:</strong> Registered aspirants may request data rectification or complete account deletion within 72 hours under Section 12 of the DPDPA 2023.</p>
                  </div>
                )}
              </div>

            </div>
          )}

        </div>
      </main>

      <Footer />
    </div>
  );
}
