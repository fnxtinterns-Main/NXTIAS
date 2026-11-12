export interface PrelimsQuestion {
  id: string;
  subject: string;
  topic: string;
  yearReference?: string;
  difficulty: 'Foundation' | 'Moderate' | 'UPSC Tough';
  question: string;
  options: {
    key: 'A' | 'B' | 'C' | 'D';
    text: string;
  }[];
  correctAnswer: 'A' | 'B' | 'C' | 'D';
  aiPilotAnalysis: {
    coreConcept: string;
    eliminationStrategy: string;
    commonTrap: string;
    standardReference: string;
    keyTakeaway: string;
  };
}

export interface EssaySubmission {
  id: string;
  topic: string;
  paperType: 'GS-1' | 'GS-2' | 'GS-3' | 'GS-4 Ethics' | 'Essay';
  studentName: string;
  submittedAt: string;
  wordCount: number;
  imageUrl?: string;
  transcription?: string;
  aiReport: {
    overallScore: number;
    maxScore: number;
    grade: string;
    dimensionScores: {
      structureIntroConclusion: number; // /25
      contentDepthAndDiversity: number; // /25 (PESTLE framework)
      constitutionalAndFactualAccuracy: number; // /25
      flowAndPresentation: number; // /25
    };
    strengths: string[];
    improvements: string[];
    missingDimensions: string[];
    suggestedDiagrams: string;
    modelIntroductionSnippet: string;
    modelConclusionSnippet: string;
  };
  humanTeacherReview: {
    assignedMentor: string;
    mentorDesignation: string;
    mentorNotes?: string;
    availableSlots: string[];
    status: 'AI Evaluated' | 'Mentor Assigned' | '1-on-1 Call Scheduled' | 'Review Completed';
  };
}

export interface InterviewSession {
  id: string;
  candidateName: string;
  dafDetails: {
    graduation: string;
    homeState: string;
    cadrePreference: string;
    hobbies: string;
    optionalSubject: string;
  };
  aiBoardRounds: {
    stage: string;
    question: string;
    context: string;
    suggestedDiplomaticApproach: string;
  }[];
  humanMentors: {
    name: string;
    background: string;
    experience: string;
    specialization: string;
    rating: number;
    nextAvailableDate: string;
  }[];
}
