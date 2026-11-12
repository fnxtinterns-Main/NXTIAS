'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import { 
  Users, 
  Sparkles, 
  UserCheck, 
  MessageSquare, 
  CheckCircle, 
  ShieldCheck, 
  Award, 
  Calendar,
  Send,
  Volume2
} from 'lucide-react';
import { HUMAN_MENTORS } from '@/lib/mock-data';

export default function InterviewSection() {
  const [selectedState, setSelectedState] = useState('Uttar Pradesh');
  const [degree, setDegree] = useState('B.Tech in Computer Science');
  const [hobbies, setHobbies] = useState('Vipassana Meditation & Rural Heritage Preservation');
  const [optionalSubject, setOptionalSubject] = useState('Public Administration');

  const [aiQuestionIdx, setAiQuestionIdx] = useState(0);
  const [candidateResponse, setCandidateResponse] = useState('');
  const [isSubmittingResponse, setIsSubmittingResponse] = useState(false);
  const [aiBoardFeedback, setAiBoardFeedback] = useState<any>(null);
  const [selectedMentor, setSelectedMentor] = useState(HUMAN_MENTORS[0]);
  const [panelDate, setPanelDate] = useState('Saturday, 2:00 PM IST (Offline Delhi Panel)');
  const [isPanelBooked, setIsPanelBooked] = useState(false);

  const mockAiQuestions = [
    {
      boardMember: 'Board Chairperson (UPSC Panel)',
      question: `Candidate, you have a degree in ${degree} from ${selectedState}. Why do you want to switch from high-paying tech/corporate roles into the Indian Administrative Service? Is it genuine public service or the allure of administrative power?`,
      context: 'Testing sincerity, self-awareness, and public interest ethos.',
      topperApproach: 'Acknowledge the value of technology, then pivot to scale of societal impact, systemic implementation of digital public infrastructure (DPI), and constitutional mandate of the executive.'
    },
    {
      boardMember: 'Member 2 (Security & Ethics Expert)',
      question: `Suppose you are posted as District Magistrate in an communally sensitive district. A violent protest erupts demanding the arrest of a local leader without prior legal warrant. A state cabinet minister calls you and pressures you to release the agitators immediately. How do you respond within the legal framework?`,
      context: 'Testing administrative neutrality, Rule of Law (CrPC/BNSS), and political pressure resistance.',
      topperApproach: 'Politely inform the political executive of the statutory procedure, prioritize law and order maintenance under Section 144 / relevant police powers, document all orders in writing, and strictly uphold constitutional rule of law.'
    }
  ];

  const currentQ = mockAiQuestions[aiQuestionIdx];

  const handleSendResponse = () => {
    if (!candidateResponse.trim()) return;
    setIsSubmittingResponse(true);

    setTimeout(() => {
      setAiBoardFeedback({
        score: '8.5 / 10',
        tone: 'Equanimous, Diplomatic & Grounded',
        constitutionalAnchors: 'Articles 14, 21, and Separation of Powers cited effectively.',
        boardVerdict: 'High probability of scoring 185+ in actual UPSC Interview.',
        criticism: 'Maintain slightly more concise sentences. Avoid defensive phrasing when probed about career switches.'
      });
      setIsSubmittingResponse(false);
    }, 700);
  };

  return (
    <section id="human-intervention" className="py-16 bg-[#faf7f2] text-[#241416] border-b border-[#d4af37]/30">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        
        {/* Section Header */}
        <div className="mb-10 pb-6 border-b border-[#d4af37]/30">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#520d1b] text-white text-xs font-bold uppercase tracking-wider mb-3">
            <Users className="w-3.5 h-3.5 text-[#ff7722]" />
            <span>Pillar 3: Personality Test & Interview</span>
          </div>
          <h2 className="text-3xl sm:text-4xl font-black text-[#520d1b] font-serif">
            Interview Round with AI Pilot & Human Board of Ex-Bureaucrats
          </h2>
          <p className="mt-2 text-sm sm:text-base text-gray-700 max-w-3xl">
            The final 275 marks determine your rank and service allocation. Train with our DAF-personalized AI Interviewer for rapid situational reflex, followed by comprehensive offline/online mock panels with retired IAS, IPS, and IFS officers.
          </p>
        </div>

        {/* 2-Tier Grid: AI Board Simulator on Left, Human Mentors Panel on Right */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          
          {/* Left: AI DAF Interview Simulator */}
          <div className="lg:col-span-7 bg-white rounded-2xl border-2 border-[#d4af37]/40 shadow-xl p-6 sm:p-8 flex flex-col justify-between">
            <div>
              {/* DAF Quick Configuration */}
              <div className="bg-[#faf7f2] p-4 rounded-xl border border-[#d4af37]/30 mb-6">
                <span className="text-[11px] font-bold text-[#520d1b] uppercase tracking-wider block mb-2">
                  DAF Profile Configuration (Detailed Application Form):
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <label className="text-gray-500 block mb-1">Graduation:</label>
                    <input 
                      type="text" 
                      value={degree} 
                      onChange={(e) => setDegree(e.target.value)}
                      className="w-full p-2 bg-white border border-gray-300 rounded font-medium text-gray-800" 
                    />
                  </div>
                  <div>
                    <label className="text-gray-500 block mb-1">Home State:</label>
                    <input 
                      type="text" 
                      value={selectedState} 
                      onChange={(e) => setSelectedState(e.target.value)}
                      className="w-full p-2 bg-white border border-gray-300 rounded font-medium text-gray-800" 
                    />
                  </div>
                  <div>
                    <label className="text-gray-500 block mb-1">Optional Subject:</label>
                    <input 
                      type="text" 
                      value={optionalSubject} 
                      onChange={(e) => setOptionalSubject(e.target.value)}
                      className="w-full p-2 bg-white border border-gray-300 rounded font-medium text-gray-800" 
                    />
                  </div>
                </div>
              </div>

              {/* AI Board Stage & Question */}
              <div className="border-2 border-[#520d1b] rounded-xl p-5 bg-[#380f1a] text-white shadow-inner mb-6">
                <div className="flex items-center justify-between pb-3 border-b border-[#d4af37]/30 mb-3">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#ff7722] animate-pulse"></span>
                    <span className="text-xs font-bold text-[#d4af37] font-serif uppercase tracking-wider">
                      {currentQ.boardMember}
                    </span>
                  </div>
                  <span className="text-[10px] bg-[#520d1b] px-2 py-0.5 rounded text-gray-300 border border-[#d4af37]/30">
                    Round {aiQuestionIdx + 1} of {mockAiQuestions.length}
                  </span>
                </div>

                <p className="text-sm sm:text-base font-medium text-white leading-relaxed font-serif">
                  "{currentQ.question}"
                </p>

                <div className="mt-4 pt-3 border-t border-[#d4af37]/20 flex items-center justify-between text-[11px] text-[#f4ede1]">
                  <span className="italic text-[#d4af37]">Demand: {currentQ.context}</span>
                  <div className="flex items-center gap-1 text-[#ff7722]">
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>Audio Simulation</span>
                  </div>
                </div>
              </div>

              {/* Aspirant's Answer Box */}
              <div className="space-y-2 mb-6">
                <label className="block text-xs font-bold text-gray-600 flex justify-between">
                  <span>Your Spoken / Written Response to the Board:</span>
                  <span className="text-[11px] text-[#520d1b] font-medium">UPSC Board Evaluation Mode</span>
                </label>
                <textarea
                  value={candidateResponse}
                  onChange={(e) => setCandidateResponse(e.target.value)}
                  placeholder="Articulate your structured response here (e.g. 'Sir, my engineering background instills a data-driven systems approach to problem solving, which complements the administrative mandate of welfare delivery...')"
                  rows={4}
                  className="w-full text-xs sm:text-sm p-3.5 rounded-xl border border-gray-300 focus:border-[#520d1b] outline-none text-gray-800 leading-relaxed font-serif"
                />
              </div>

              {/* Submit to AI Board Button */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  onClick={() => {
                    setAiQuestionIdx(prev => (prev === 0 ? 1 : 0));
                    setAiBoardFeedback(null);
                    setCandidateResponse('');
                  }}
                  className="text-xs text-[#520d1b] underline font-semibold hover:text-[#380f1a]"
                >
                  Switch to Next Board Member
                </button>

                <button
                  onClick={handleSendResponse}
                  disabled={isSubmittingResponse || !candidateResponse.trim()}
                  className="px-5 py-2.5 rounded-lg bg-[#520d1b] hover:bg-[#380f1a] text-[#d4af37] font-bold text-xs sm:text-sm transition flex items-center gap-2 shadow disabled:opacity-50"
                >
                  {isSubmittingResponse ? (
                    <>
                      <Sparkles className="w-4 h-4 text-[#ff7722] animate-spin" />
                      <span>Board Deliberating...</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-4 h-4 text-[#ff7722]" />
                      <span>Submit to AI Board for Scoring</span>
                    </>
                  )}
                </button>
              </div>

              {/* Instant AI Board Feedback */}
              {aiBoardFeedback && (
                <div className="mt-6 p-4 rounded-xl bg-emerald-50 border border-emerald-300 text-xs text-emerald-950 space-y-2 animate-fadeIn">
                  <div className="flex items-center justify-between font-bold text-emerald-900 border-b border-emerald-200 pb-2">
                    <span className="flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-emerald-600" />
                      AI Board Evaluation
                    </span>
                    <span className="text-sm bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded font-mono">
                      {aiBoardFeedback.score}
                    </span>
                  </div>
                  <p><strong>Tone & Demeanor:</strong> {aiBoardFeedback.tone}</p>
                  <p><strong>Constitutional Alignment:</strong> {aiBoardFeedback.constitutionalAnchors}</p>
                  <p className="text-emerald-800 italic"><strong>Board Verdict:</strong> {aiBoardFeedback.boardVerdict}</p>
                  <p className="text-amber-800"><strong>Refinement:</strong> {aiBoardFeedback.criticism}</p>
                </div>
              )}
            </div>

            <div className="mt-6 pt-4 border-t border-gray-100 text-[11px] text-gray-400 flex items-center justify-between">
              <span>Interactive Speech-to-Text & AI Voice Enabled</span>
              <span className="text-[#520d1b] font-medium">UPSC CSE DAF Module</span>
            </div>
          </div>

          {/* Right: Human Board of Ex-Bureaucrats & Faculty */}
          <div className="lg:col-span-5 bg-gradient-to-b from-[#380f1a] to-[#24060e] text-white rounded-2xl border-2 border-[#d4af37] p-6 sm:p-7 shadow-2xl flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between pb-4 border-b border-[#d4af37]/30 mb-6">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-full bg-[#d4af37] text-[#380f1a] flex items-center justify-center font-bold">
                    <Award className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="font-bold text-[#d4af37] text-base font-serif">
                      Human Board of Ex-Bureaucrats
                    </h4>
                    <p className="text-[11px] text-gray-300">
                      Real UPSC Interview Panel Simulation
                    </p>
                  </div>
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#ff7722] text-white uppercase tracking-wider">
                  Delhi & Online
                </span>
              </div>

              {/* Mentors Selection List */}
              <div className="space-y-3 mb-6">
                <span className="text-xs font-bold text-gray-300 block">
                  Select Board Chair / Panel:
                </span>
                {HUMAN_MENTORS.map((mentor, idx) => (
                  <div
                    key={idx}
                    onClick={() => setSelectedMentor(mentor)}
                    className={`p-3.5 rounded-xl border cursor-pointer transition flex items-start gap-3 ${
                      selectedMentor.name === mentor.name
                        ? 'bg-[#520d1b] border-[#d4af37] ring-1 ring-[#d4af37]'
                        : 'bg-[#1e050c] border-[#d4af37]/20 hover:border-[#d4af37]/60'
                    }`}
                  >
                    <div className="w-10 h-10 rounded-full border border-[#d4af37] overflow-hidden shrink-0 bg-black">
                      <Image
                        src={mentor.image}
                        alt={mentor.name}
                        width={40}
                        height={40}
                        className="object-cover"
                      />
                    </div>
                    <div className="text-xs flex-1">
                      <div className="flex items-center justify-between">
                        <h5 className="font-bold text-white">{mentor.name}</h5>
                        <span className="text-[10px] text-[#ff7722] font-semibold">{mentor.cadre.split(' ')[0]}</span>
                      </div>
                      <p className="text-[#d4af37] text-[11px] mt-0.5">{mentor.role}</p>
                      <p className="text-gray-300 text-[11px] mt-1 line-clamp-2">{mentor.specialty}</p>
                    </div>
                  </div>
                ))}
              </div>

              {/* Date & Location Booking */}
              <div className="bg-[#1e050c] p-4 rounded-xl border border-[#d4af37]/30 space-y-3">
                <span className="text-xs font-semibold text-gray-300 block">
                  Select Panel Slot:
                </span>
                <select
                  value={panelDate}
                  onChange={(e) => setPanelDate(e.target.value)}
                  className="w-full p-2.5 rounded bg-[#290812] border border-[#d4af37]/40 text-xs text-white focus:outline-none focus:border-[#d4af37]"
                >
                  <option value="Saturday, 2:00 PM IST (Offline Delhi Panel)">
                    Saturday, 2:00 PM IST (Offline Panel - Old Rajinder Nagar, New Delhi)
                  </option>
                  <option value="Sunday, 11:00 AM IST (Offline Delhi Panel)">
                    Sunday, 11:00 AM IST (Offline Panel - Mukherjee Nagar, New Delhi)
                  </option>
                  <option value="Monday, 7:00 PM IST (High-Definition Online Live Board)">
                    Monday, 7:00 PM IST (High-Definition Online Live Board via Encrypted Stream)
                  </option>
                </select>

                <div className="pt-2 text-[11px] text-gray-300 space-y-1">
                  <p>✔ Includes 35-minute realistic UPSC board grilling with 4 panel members.</p>
                  <p>✔ Comprehensive body language, facial expression & voice modulation audit.</p>
                  <p>✔ Full 4K video recording provided with DAF annotations within 3 hours.</p>
                </div>
              </div>
            </div>

            {/* Booking Action */}
            <div className="mt-6 pt-4 border-t border-[#d4af37]/20">
              {isPanelBooked ? (
                <div className="p-3 bg-emerald-950/90 border border-emerald-500 rounded-xl text-xs text-emerald-200 text-center animate-fadeIn">
                  <CheckCircle className="w-5 h-5 mx-auto mb-1 text-emerald-400" />
                  <strong>Mock Board Confirmed!</strong> Verification code sent to your registered Indian mobile number.
                </div>
              ) : (
                <button
                  onClick={() => setIsPanelBooked(true)}
                  className="w-full py-3 rounded-xl bg-gradient-to-r from-[#d4af37] via-[#f5eed3] to-[#c49a26] text-[#380f1a] font-bold text-xs sm:text-sm tracking-wide shadow-xl hover:brightness-105 transition flex items-center justify-center gap-2"
                >
                  <Calendar className="w-4 h-4 text-[#380f1a]" />
                  <span>Reserve Mock Panel Slot with {selectedMentor.name.split(',')[0]}</span>
                </button>
              )}
            </div>

          </div>

        </div>

      </div>
    </section>
  );
}
