export type UserRole = "student" | "teacher" | "admin";

export interface UserRecord {
  id: string;
  username: string;
  email: string;
  fullName: string;
  role: UserRole;
  passwordHash: string;
  isActive: boolean;
  emailVerified: boolean;
  createdAt: string;
}

export interface PublicUser {
  id: string;
  username: string;
  email: string;
  fullName: string;
  role: UserRole;
  emailVerified: boolean;
  deckUrl: string;
}

export interface SessionRecord {
  sessionKey: string;
  userId: string;
  role: UserRole;
  authMethod: string;
  createdAt: number;
  expiresAt: number;
}

export interface AuditLogEntry {
  id: string;
  actorId: string | null;
  actorUsername: string;
  action: string;
  target: string;
  ip: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface PrelimsQuestion {
  id: string;
  subject: string;
  topic: string;
  yearReference: string;
  difficulty: "Foundation" | "Moderate" | "UPSC Tough";
  question: string;
  options: { key: "A" | "B" | "C" | "D"; text: string }[];
  correctAnswer: "A" | "B" | "C" | "D";
  aiPilotAnalysis: {
    coreConcept: string;
    eliminationStrategy: string;
    commonTrap: string;
    standardReference: string;
  };
}

export interface EssaySubmission {
  id: string;
  studentId: string;
  studentName: string;
  topic: string;
  paperType: string;
  wordCount: number;
  transcription: string;
  status: "Pending" | "Awaiting mentor review" | "Review Completed";
  mentorNotes: string;
  aiReport: {
    overallScore: number;
    maxScore: number;
    grade: string;
    dimensionScores: {
      structureIntroConclusion: number;
      contentDepthAndDiversity: number;
      constitutionalAndFactualAccuracy: number;
      flowAndPresentation: number;
    };
    strengths: string[];
    improvements: string[];
  };
  createdAt: string;
}
