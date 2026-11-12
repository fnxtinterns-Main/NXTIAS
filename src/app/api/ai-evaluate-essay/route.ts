import { NextResponse } from 'next/server';
import { EssaySubmission } from '@/lib/types';
import { INITIAL_ESSAY_EVALUATION, HUMAN_MENTORS } from '@/lib/mock-data';

export async function POST(request: Request) {
  try {
    const data = await request.json();
    const { topic, essayText, paperType, studentName } = data;

    // Simulate sophisticated multi-parameter AI evaluation on Mains criteria
    const wordCount = essayText ? essayText.trim().split(/\s+/).length : 240;
    
    // Evaluate structure, content depth, factual accuracy, flow
    const structureIntroConclusion = Math.min(25, Math.floor(18 + Math.random() * 6));
    const contentDepthAndDiversity = Math.min(25, Math.floor(17 + Math.random() * 7));
    const constitutionalAndFactualAccuracy = Math.min(25, Math.floor(19 + Math.random() * 6));
    const flowAndPresentation = Math.min(25, Math.floor(17 + Math.random() * 6));

    const totalRaw = structureIntroConclusion + contentDepthAndDiversity + constitutionalAndFactualAccuracy + flowAndPresentation;
    const scaledScore = +( (totalRaw / 100) * 15 ).toFixed(1); // Scaled to 15 marks standard

    const evaluatedSubmission: EssaySubmission = {
      id: 'sub-' + Date.now().toString().slice(-6),
      topic: topic || 'Digital Public Infrastructure (DPI) & Inclusive Governance',
      paperType: paperType || 'GS-2',
      studentName: studentName || 'Civil Services Aspirant',
      submittedAt: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) + ' IST Today',
      wordCount,
      transcription: essayText || INITIAL_ESSAY_EVALUATION.transcription,
      imageUrl: '/images/wreath-nib.jpg',
      aiReport: {
        overallScore: scaledScore,
        maxScore: 15,
        grade: scaledScore >= 10 ? 'A+ (Elite Answer)' : scaledScore >= 8 ? 'A (Interview Call Range)' : 'B+ (Needs Value Addition)',
        dimensionScores: {
          structureIntroConclusion,
          contentDepthAndDiversity,
          constitutionalAndFactualAccuracy,
          flowAndPresentation,
        },
        strengths: [
          'Direct addressal of core question demand with crisp thematic headings.',
          'Good contextualization of constitutional articles and relevant statutory frameworks.',
          'Lucid prose with logical flow from introduction to prospective conclusion.'
        ],
        improvements: [
          'Strengthen PESTLE coverage: Ensure Environmental and International ramifications are explicitly contrasted.',
          'Incorporate 1 micro-diagram or flowchart in the margins to optimize examiner reading time.',
          'Cite recent Supreme Court constitutional bench precedents or Parliamentary committee reports for top marks.'
        ],
        missingDimensions: [
          'Budgetary allocations and ground-level execution bottlenecks at Panchayat / District collectorate level.',
          'Comparative international models (e.g. European Union or Nordic frameworks).'
        ],
        suggestedDiagrams: 'Hub-and-spoke flowchart connecting Institutional Pillars -> Technological Stack -> Citizen Welfare Outcomes.',
        modelIntroductionSnippet: 'The quest for inclusive governance in contemporary India is intrinsically anchored in technology-enabled empowerment, transforming the relationship between citizen and sovereign state.',
        modelConclusionSnippet: 'In the spirit of Antyodaya and constitutional morality, institutional accountability must evolve alongside technological innovation to fulfill the vision of an inclusive Viksit Bharat.'
      },
      humanTeacherReview: {
        assignedMentor: HUMAN_MENTORS[0].name,
        mentorDesignation: HUMAN_MENTORS[0].role,
        mentorNotes: 'Solid foundation. The argumentation is well-balanced. With value-addition diagrams and targeted legal cases, this score can comfortably touch 10.5+ in actual Mains. I recommend a 15-minute 1-on-1 walkthrough.',
        availableSlots: [
          'Tomorrow, 4:00 PM IST',
          'Tomorrow, 6:00 PM IST',
          'Saturday, 11:30 AM IST'
        ],
        status: 'Mentor Assigned'
      }
    };

    return NextResponse.json({
      success: true,
      submission: evaluatedSubmission
    });
  } catch (error: any) {
    return NextResponse.json({
      success: false,
      error: error.message || 'Evaluation failed'
    }, { status: 500 });
  }
}
