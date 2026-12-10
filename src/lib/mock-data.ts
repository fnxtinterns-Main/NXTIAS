import type { PrelimsQuestion } from "./types";

export const SAMPLE_PRELIMS_QUESTIONS: PrelimsQuestion[] = [
  {
    id: "pq-1",
    subject: "Indian Polity & Governance",
    topic: "Basic Structure Doctrine & Judicial Review",
    yearReference: "UPSC CSE Pattern",
    difficulty: "UPSC Tough",
    question:
      'With reference to the Constitution of India and judicial pronouncements, consider:\n1. The concept of "Basic Structure" is explicitly defined under Article 368.\n2. In Kesavananda Bharati (1973), the Supreme Court held Parliament cannot alter the Basic Structure.\n3. Judicial Review over constitutional amendments is part of the Basic Structure.\n\nHow many of the statements above are correct?',
    options: [
      { key: "A", text: "Only one" },
      { key: "B", text: "Only two" },
      { key: "C", text: "All three" },
      { key: "D", text: "None" },
    ],
    correctAnswer: "B",
    aiPilotAnalysis: {
      coreConcept:
        "The Basic Structure doctrine was judicially evolved in Kesavananda Bharati v. State of Kerala (1973) to protect constitutional identity under Article 368.",
      eliminationStrategy:
        "Statement 1 is FALSE because 'Basic Structure' is not defined in the constitutional text. Statements 2 and 3 are established rulings.",
      commonTrap:
        "Watch out for phrases like 'explicitly defined in the Constitution' when the concept is judicial.",
      standardReference: "M. Laxmikanth — Chapter on Basic Structure; Minerva Mills (1980).",
    },
  },
  {
    id: "pq-2",
    subject: "Economy & Sustainable Development",
    topic: "Monetary Policy Framework & Liquidity",
    yearReference: "UPSC CSE Trend",
    difficulty: "Moderate",
    question:
      "In the context of the Reserve Bank of India’s liquidity operations, what is the primary operational target of the Monetary Policy Committee (MPC)?",
    options: [
      { key: "A", text: "10-year G-Sec Yield Curve" },
      { key: "B", text: "Weighted Average Call Money Rate (WACR)" },
      { key: "C", text: "Real Effective Exchange Rate (REER)" },
      { key: "D", text: "Gross NPA Ratio of Commercial Banks" },
    ],
    correctAnswer: "B",
    aiPilotAnalysis: {
      coreConcept:
        "Under Flexible Inflation Targeting, the MPC sets the repo rate while keeping the overnight Weighted Average Call Money Rate (WACR) aligned with it.",
      eliminationStrategy:
        "G-Sec yields and REER are macro indicators, not the daily operational target anchored by the LAF corridor.",
      commonTrap:
        "Confusing the ultimate CPI inflation goal (4% +/- 2%) with the operational target (WACR).",
      standardReference: "Economic Survey & RBI Monetary Policy Report.",
    },
  },
];

export const HUMAN_MENTORS = [
  {
    name: "Dr. V. K. Ramanathan, IAS (Retd.)",
    cadre: "Tamil Nadu Cadre (1988 Batch)",
    role: "Chief Mentor — Essay & Ethics (GS-4)",
    experience: "32 years in Public Policy & 8 years mentoring UPSC Toppers",
    specialty: "Philosophical essays, ethical dilemmas, and DAF personality grilling.",
  },
  {
    name: "Smt. Priya Sen, IFS (Retd.)",
    cadre: "Indian Foreign Service (1995 Batch)",
    role: "Lead Mentor — International Relations & Interview Board",
    experience: "Former Ambassador & UN representative",
    specialty: "GS-2 International Relations, multilateral treaties, and mock interview boards.",
  },
];
