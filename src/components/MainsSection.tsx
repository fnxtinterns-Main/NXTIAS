'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import { 
  FileText, 
  Upload, 
  Sparkles, 
  UserCheck, 
  CheckCircle, 
  AlertTriangle, 
  Calendar, 
  Download, 
  Layers, 
  Award, 
  ArrowRight,
  Clock,
  Send
} from 'lucide-react';
import { SAMPLE_ESSAY_TOPICS, INITIAL_ESSAY_EVALUATION } from '@/lib/mock-data';
import { EssaySubmission } from '@/lib/types';

export default function MainsSection() {
  const [selectedTopic, setSelectedTopic] = useState(SAMPLE_ESSAY_TOPICS[1]);
  const [essayText, setEssayText] = useState(INITIAL_ESSAY_EVALUATION.transcription || '');
  const [uploadedImagePreview, setUploadedImagePreview] = useState<string | null>('/images/wreath-nib.jpg');
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [submission, setSubmission] = useState<EssaySubmission>(INITIAL_ESSAY_EVALUATION);
  const [bookingConfirmed, setBookingConfirmed] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState(submission.humanTeacherReview.availableSlots[0]);

  // Handle Image Upload Simulation
  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const url = URL.createObjectURL(file);
      setUploadedImagePreview(url);
    }
  };

  // Trigger AI Evaluation
  const handleEvaluate = async () => {
    setIsEvaluating(true);
    try {
      const res = await fetch('/api/ai-evaluate-essay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: selectedTopic.title,
          essayText: essayText,
          paperType: selectedTopic.paper.includes('Essay') ? 'Essay' : 'GS-2',
          studentName: 'Civil Services Aspirant'
        })
      });
      const data = await res.json();
      if (data.success && data.submission) {
        setSubmission(data.submission);
        setSelectedSlot(data.submission.humanTeacherReview.availableSlots[0]);
        setBookingConfirmed(false);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setIsEvaluating(false);
    }
  };

  const handleBookMentorSlot = () => {
    setBookingConfirmed(true);
  };

  return (
    <section id="mains-section" className="py-16 bg-[#faf7f2] text-[#241416] border-b border-[#d4af37]/30">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        
        {/* Section Header */}
        <div className="mb-10 pb-6 border-b border-[#d4af37]/30">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#520d1b] text-white text-xs font-bold uppercase tracking-wider mb-3">
            <FileText className="w-3.5 h-3.5 text-[#ff7722]" />
            <span>Pillar 2: Mains & Essay Writing</span>
          </div>
          <h2 className="text-3xl sm:text-4xl font-black text-[#520d1b] font-serif">
            Mains & Essay Writing with AI Report + Human Teacher Guidance
          </h2>
          <p className="mt-2 text-sm sm:text-base text-gray-700 max-w-3xl">
            Upload your handwritten answer sheet image or draft directly. Our AI Evaluator assesses your answer across standard UPSC Mains rubrics, followed by personalized feedback and 1-on-1 mentorship from experienced senior teachers and ex-bureaucrats.
          </p>
        </div>

        {/* 2-Column Workflow: Input on Left, Evaluation & Teacher on Right */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          
          {/* Left Column: Essay Topic & Upload / Writing Studio */}
          <div className="lg:col-span-6 space-y-6">
            
            {/* Topic Picker */}
            <div className="bg-white rounded-2xl border-2 border-[#d4af37]/40 shadow-lg p-6">
              <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-3">
                1. Select Mains / Essay Topic:
              </label>
              <div className="space-y-2">
                {SAMPLE_ESSAY_TOPICS.map((topic) => (
                  <div
                    key={topic.id}
                    onClick={() => setSelectedTopic(topic)}
                    className={`p-3.5 rounded-xl border-2 cursor-pointer transition text-xs sm:text-sm ${
                      selectedTopic.id === topic.id
                        ? 'border-[#520d1b] bg-[#520d1b]/5 font-semibold text-[#520d1b] ring-1 ring-[#520d1b]/20'
                        : 'border-gray-200 hover:border-[#d4af37] text-gray-700'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px] text-gray-500 mb-1">
                      <span className="font-bold text-[#ff7722]">{topic.paper}</span>
                      <span>{topic.expectedWordCount}</span>
                    </div>
                    <p className="line-clamp-2">{topic.title}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Answer Upload & Editor Container */}
            <div className="bg-white rounded-2xl border-2 border-[#d4af37]/40 shadow-lg p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                <span className="text-xs font-bold text-gray-500 uppercase tracking-wider">
                  2. Upload Handwritten Sheet (or Type):
                </span>
                <span className="text-[11px] text-[#520d1b] font-medium bg-[#f4ede1] px-2 py-0.5 rounded">
                  OCR Vision AI Ready
                </span>
              </div>

              {/* Image Upload Zone */}
              <div className="border-2 border-dashed border-[#d4af37] rounded-xl p-4 bg-[#faf7f2] flex flex-col items-center justify-center text-center relative overflow-hidden group">
                {uploadedImagePreview ? (
                  <div className="relative w-full h-44 rounded-lg overflow-hidden border border-gray-300">
                    <Image
                      src={uploadedImagePreview}
                      alt="Uploaded Answer Sheet"
                      fill
                      className="object-cover"
                    />
                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition flex items-center justify-center gap-2">
                      <label className="cursor-pointer px-3 py-1.5 rounded-md bg-[#520d1b] text-[#d4af37] text-xs font-bold shadow hover:bg-[#380f1a]">
                        Replace Image
                        <input 
                          type="file" 
                          accept="image/*,.pdf" 
                          onChange={handleImageChange} 
                          className="hidden" 
                        />
                      </label>
                    </div>
                    <div className="absolute bottom-2 left-2 bg-[#290812]/90 text-white text-[10px] px-2 py-0.5 rounded border border-[#d4af37]/40">
                      Handwritten Page 1 Preview
                    </div>
                  </div>
                ) : (
                  <div className="py-6">
                    <Upload className="w-8 h-8 text-[#520d1b] mb-2 mx-auto" />
                    <p className="text-xs font-bold text-gray-700">
                      Upload photos of your handwritten answer sheet (JPG, PNG, PDF)
                    </p>
                    <p className="text-[11px] text-gray-400 mt-1">
                      Our OCR extracts handwriting and structure before AI rubric analysis
                    </p>
                    <label className="mt-3 inline-block cursor-pointer px-4 py-1.5 rounded-lg bg-[#520d1b] text-[#d4af37] text-xs font-bold hover:bg-[#380f1a] transition">
                      Select Answer Sheet
                      <input 
                        type="file" 
                        accept="image/*,.pdf" 
                        onChange={handleImageChange} 
                        className="hidden" 
                      />
                    </label>
                  </div>
                )}
              </div>

              {/* Text Input / Transcribed Content */}
              <div>
                <label className="block text-xs font-bold text-gray-600 mb-1.5 flex justify-between">
                  <span>Transcribed / Typed Answer Draft:</span>
                  <span className="text-[11px] text-gray-400 font-mono">
                    {essayText.trim().split(/\s+/).filter(Boolean).length} Words
                  </span>
                </label>
                <textarea
                  value={essayText}
                  onChange={(e) => setEssayText(e.target.value)}
                  rows={6}
                  placeholder="Type your answer, or review the OCR extracted text from your handwritten pages..."
                  className="w-full text-xs sm:text-sm p-3.5 rounded-xl border border-gray-300 focus:border-[#520d1b] focus:ring-1 focus:ring-[#520d1b] outline-none text-gray-800 leading-relaxed font-serif"
                />
              </div>

              {/* Evaluate Button */}
              <button
                onClick={handleEvaluate}
                disabled={isEvaluating}
                className="w-full py-3.5 rounded-xl bg-gradient-to-r from-[#520d1b] via-[#380f1a] to-[#520d1b] text-[#d4af37] font-bold text-sm tracking-wide shadow-xl hover:shadow-[#520d1b]/20 hover:scale-[1.01] active:scale-[0.99] transition flex items-center justify-center gap-2 border border-[#d4af37]/60"
              >
                {isEvaluating ? (
                  <>
                    <Sparkles className="w-4 h-4 text-[#ff7722] animate-spin" />
                    <span>AI Evaluator Analyzing Rubrics...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4 text-[#ff7722]" />
                    <span>Generate AI Rubric Report & Assign Human Teacher</span>
                  </>
                )}
              </button>
            </div>

          </div>

          {/* Right Column: AI Report & Human Teacher Review Studio */}
          <div className="lg:col-span-6 space-y-6">
            
            {/* The AI Evaluator Report Card */}
            <div className="bg-white rounded-2xl border-2 border-[#d4af37] shadow-xl p-6 sm:p-7 relative overflow-hidden">
              <div className="absolute top-0 right-0 w-32 h-32 bg-[#d4af37]/5 rounded-bl-full pointer-events-none" />

              {/* Report Title & Overall Score */}
              <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-gray-200">
                <div>
                  <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-[#520d1b] text-white tracking-widest">
                    Official AI Rubric Report
                  </span>
                  <h3 className="text-xl font-bold text-[#520d1b] font-serif mt-1">
                    Evaluation Matrix (UPSC Standard)
                  </h3>
                  <p className="text-xs text-gray-500">
                    Topic: {submission.topic}
                  </p>
                </div>

                <div className="text-center bg-[#faf7f2] border-2 border-[#d4af37] px-4 py-2 rounded-xl">
                  <div className="text-2xl font-black text-[#520d1b] font-serif">
                    {submission.aiReport.overallScore} <span className="text-sm font-normal text-gray-500">/ {submission.aiReport.maxScore}</span>
                  </div>
                  <div className="text-[10px] font-bold text-[#ff7722] uppercase tracking-wider">
                    {submission.aiReport.grade}
                  </div>
                </div>
              </div>

              {/* 4 Dimension Scoring Bars */}
              <div className="my-6 space-y-3">
                <h4 className="text-xs font-bold text-gray-500 uppercase tracking-wider">
                  Dimension Breakdown:
                </h4>

                {/* Dimension 1: Structure */}
                <div>
                  <div className="flex justify-between text-xs font-semibold mb-1">
                    <span className="text-gray-700">1. Structure, Intro & Conclusion:</span>
                    <span className="text-[#520d1b] font-mono">{submission.aiReport.dimensionScores.structureIntroConclusion} / 25</span>
                  </div>
                  <div className="w-full bg-gray-100 h-2 rounded-full overflow-hidden">
                    <div 
                      className="bg-[#520d1b] h-full rounded-full transition-all duration-500" 
                      style={{ width: `${(submission.aiReport.dimensionScores.structureIntroConclusion / 25) * 100}%` }}
                    />
                  </div>
                </div>

                {/* Dimension 2: Content Depth */}
                <div>
                  <div className="flex justify-between text-xs font-semibold mb-1">
                    <span className="text-gray-700">2. Content Depth & PESTLE Diversity:</span>
                    <span className="text-[#520d1b] font-mono">{submission.aiReport.dimensionScores.contentDepthAndDiversity} / 25</span>
                  </div>
                  <div className="w-full bg-gray-100 h-2 rounded-full overflow-hidden">
                    <div 
                      className="bg-[#d4af37] h-full rounded-full transition-all duration-500" 
                      style={{ width: `${(submission.aiReport.dimensionScores.contentDepthAndDiversity / 25) * 100}%` }}
                    />
                  </div>
                </div>

                {/* Dimension 3: Constitutional & Factual */}
                <div>
                  <div className="flex justify-between text-xs font-semibold mb-1">
                    <span className="text-gray-700">3. Constitutional & Factual Accuracy:</span>
                    <span className="text-[#520d1b] font-mono">{submission.aiReport.dimensionScores.constitutionalAndFactualAccuracy} / 25</span>
                  </div>
                  <div className="w-full bg-gray-100 h-2 rounded-full overflow-hidden">
                    <div 
                      className="bg-[#ff7722] h-full rounded-full transition-all duration-500" 
                      style={{ width: `${(submission.aiReport.dimensionScores.constitutionalAndFactualAccuracy / 25) * 100}%` }}
                    />
                  </div>
                </div>

                {/* Dimension 4: Flow & Presentation */}
                <div>
                  <div className="flex justify-between text-xs font-semibold mb-1">
                    <span className="text-gray-700">4. Presentation & Flow:</span>
                    <span className="text-[#520d1b] font-mono">{submission.aiReport.dimensionScores.flowAndPresentation} / 25</span>
                  </div>
                  <div className="w-full bg-gray-100 h-2 rounded-full overflow-hidden">
                    <div 
                      className="bg-emerald-600 h-full rounded-full transition-all duration-500" 
                      style={{ width: `${(submission.aiReport.dimensionScores.flowAndPresentation / 25) * 100}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Strengths & Value Additions */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs mb-5">
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl">
                  <span className="font-bold text-emerald-800 flex items-center gap-1 mb-1.5">
                    <CheckCircle className="w-3.5 h-3.5" /> High-Scoring Strengths
                  </span>
                  <ul className="list-disc list-inside space-y-1 text-emerald-950">
                    {submission.aiReport.strengths.map((str, idx) => (
                      <li key={idx} className="line-clamp-2">{str}</li>
                    ))}
                  </ul>
                </div>

                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl">
                  <span className="font-bold text-amber-800 flex items-center gap-1 mb-1.5">
                    <AlertTriangle className="w-3.5 h-3.5" /> Critical Value Additions
                  </span>
                  <ul className="list-disc list-inside space-y-1 text-amber-950">
                    {submission.aiReport.improvements.map((imp, idx) => (
                      <li key={idx} className="line-clamp-2">{imp}</li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Suggested Diagram Snippet */}
              <div className="p-3 bg-[#faf7f2] rounded-xl border border-[#d4af37]/40 text-xs">
                <span className="font-bold text-[#520d1b] flex items-center gap-1.5 mb-1">
                  <Layers className="w-3.5 h-3.5 text-[#ff7722]" /> Recommended Margin Diagram:
                </span>
                <p className="text-gray-700 italic">
                  "{submission.aiReport.suggestedDiagrams}"
                </p>
              </div>
            </div>

            {/* Human Teacher & Ex-Bureaucrat Guidance Card */}
            <div className="bg-gradient-to-b from-[#380f1a] to-[#24060e] text-white rounded-2xl border-2 border-[#d4af37] p-6 shadow-xl relative overflow-hidden">
              <div className="flex items-center justify-between pb-4 border-b border-[#d4af37]/30 mb-4">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-full bg-[#d4af37] text-[#380f1a] flex items-center justify-center font-bold">
                    <UserCheck className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="font-bold text-[#d4af37] text-base font-serif">
                      Human Teacher Intervention
                    </h4>
                    <p className="text-[11px] text-gray-300">
                      Personalized 1-on-1 Guidance & Answer Mentorship
                    </p>
                  </div>
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-600 text-white uppercase tracking-wider">
                  Teacher Assigned
                </span>
              </div>

              {/* Assigned Teacher Profile */}
              <div className="p-3.5 rounded-xl bg-[#1e050c] border border-[#d4af37]/30 mb-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h5 className="font-bold text-white text-sm">
                      {submission.humanTeacherReview.assignedMentor}
                    </h5>
                    <p className="text-xs text-[#d4af37]">
                      {submission.humanTeacherReview.mentorDesignation}
                    </p>
                  </div>
                  <span className="text-[11px] px-2 py-1 rounded bg-[#520d1b] text-white font-mono">
                    32 Yrs Service
                  </span>
                </div>
                
                <p className="mt-3 text-xs text-gray-200 italic border-l-2 border-[#ff7722] pl-3 py-0.5">
                  "{submission.humanTeacherReview.mentorNotes}"
                </p>
              </div>

              {/* Schedule 1-on-1 Debrief Call */}
              <div className="space-y-3">
                <label className="block text-xs font-semibold text-gray-300">
                  Select 1-on-1 Live Feedback Slot with Teacher:
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {submission.humanTeacherReview.availableSlots.map((slot, idx) => (
                    <button
                      key={idx}
                      onClick={() => setSelectedSlot(slot)}
                      className={`p-2 rounded-lg text-xs font-medium border text-center transition ${
                        selectedSlot === slot
                          ? 'bg-[#d4af37] text-[#380f1a] font-bold border-[#d4af37]'
                          : 'bg-[#1e050c] text-gray-200 border-[#d4af37]/30 hover:border-[#d4af37]'
                      }`}
                    >
                      {slot}
                    </button>
                  ))}
                </div>

                {bookingConfirmed ? (
                  <div className="p-3 rounded-xl bg-emerald-950/80 border border-emerald-500/60 text-emerald-200 text-xs flex items-center justify-between animate-fadeIn">
                    <div className="flex items-center gap-2">
                      <CheckCircle className="w-4 h-4 text-emerald-400" />
                      <span>
                        <strong>Call Confirmed:</strong> Mentorship scheduled for {selectedSlot}. Calendar invite sent.
                      </span>
                    </div>
                  </div>
                ) : (
                  <button
                    onClick={handleBookMentorSlot}
                    className="w-full py-2.5 rounded-lg bg-gradient-to-r from-[#ff7722] to-[#ea580c] hover:brightness-110 text-white font-bold text-xs sm:text-sm transition flex items-center justify-center gap-2 shadow"
                  >
                    <Calendar className="w-4 h-4" />
                    <span>Confirm 1-on-1 Mentorship Session ({selectedSlot})</span>
                  </button>
                )}
              </div>

            </div>

          </div>

        </div>

      </div>
    </section>
  );
}
