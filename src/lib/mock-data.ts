import { PrelimsQuestion, EssaySubmission } from './types';

export const SAMPLE_PRELIMS_QUESTIONS: PrelimsQuestion[] = [
  {
    id: 'pq-1',
    subject: 'Indian Polity & Governance',
    topic: 'Basic Structure Doctrine & Judicial Review',
    yearReference: 'UPSC CSE Pattern 2024-2025',
    difficulty: 'UPSC Tough',
    question: 'With reference to the Constitution of India and judicial pronouncements, consider the following statements:\n1. The concept of "Basic Structure" is explicitly defined under Article 368 of the Constitution.\n2. In the Kesavananda Bharati case (1973), the Supreme Court ruled that Article 368 does not enable Parliament to alter the basic structure or framework of the Constitution.\n3. The power of Judicial Review over constitutional amendments was held to be part of the Basic Structure in the Minerva Mills case (1980).\n\nHow many of the statements given above are correct?',
    options: [
      { key: 'A', text: 'Only one' },
      { key: 'B', text: 'Only two' },
      { key: 'C', text: 'All three' },
      { key: 'D', text: 'None' },
    ],
    correctAnswer: 'B',
    aiPilotAnalysis: {
      coreConcept: 'The Basic Structure doctrine was judicially evolved in Kesavananda Bharati v. State of Kerala (1973) to protect the soul of the Constitution from arbitrary amendment under Article 368.',
      eliminationStrategy: 'Statement 1 is definitely FALSE because "Basic Structure" is not defined anywhere in the Constitution text; it is an organic judicial invention. Statements 2 and 3 are historically validated landmark rulings. Therefore, exactly two statements are correct.',
      commonTrap: 'UPSC frequently tests whether terms like "Basic Structure", "Martial Law", or "Cabinet" are explicitly defined in the original text. Watch out for the word "explicitly defined".',
      standardReference: 'M. Laxmikanth (Polity) - Chapter on Basic Structure of the Constitution; D.D. Basu, Introduction to the Constitution of India.',
      keyTakeaway: 'Always distinguish between constitutional text and judicial interpretations when facing "explicitly mentioned" phrasing.'
    }
  },
  {
    id: 'pq-2',
    subject: 'Economy & Sustainable Development',
    topic: 'Monetary Policy Framework & Liquidity Management',
    yearReference: 'UPSC CSE 2023 Trend',
    difficulty: 'Moderate',
    question: 'In the context of the Reserve Bank of India’s liquidity operations, what is the primary operational target of the Monetary Policy Committee (MPC)?',
    options: [
      { key: 'A', text: 'Securities and Exchange Yield Curve on 10-year G-Secs' },
      { key: 'B', text: 'Weighted Average Call Money Rate (WACR)' },
      { key: 'C', text: 'Real Effective Exchange Rate (REER) against 40 trading partners' },
      { key: 'D', text: 'Gross Non-Performing Assets ratio of Scheduled Commercial Banks' },
    ],
    correctAnswer: 'B',
    aiPilotAnalysis: {
      coreConcept: 'Under the Flexible Inflation Targeting (FIT) framework, the MPC sets the policy repo rate, while the operational target for day-to-day liquidity management is keeping the Weighted Average Call Money Rate (WACR) aligned with the policy repo rate within the liquidity corridor.',
      eliminationStrategy: 'G-Sec yield curves and REER are macro financial indicators, not the day-to-day operational target of monetary transmission. The overnight interbank call money rate (WACR) is directly anchored by the repo rate and Standing Deposit Facility (SDF).',
      commonTrap: 'Confusing the ultimate goal (Headline CPI Inflation at 4% +/- 2%) with the operational instrument/target (WACR).',
      standardReference: 'Economic Survey 2024-25; RBI Monetary Policy Report; Ramesh Singh Chapter on Banking & Monetary Policy.',
      keyTakeaway: 'MPC target: CPI 4% (ultimate); repo rate (instrument); WACR (operational target).'
    }
  },
  {
    id: 'pq-3',
    subject: 'Environment & Ecology',
    topic: 'Biodiversity Hotspots & Conservation Reserves',
    yearReference: 'UPSC CSE High-Yield',
    difficulty: 'UPSC Tough',
    question: 'Consider the following biogeographic regions:\n1. Western Ghats\n2. Eastern Himalayas\n3. Indo-Burma region\n4. Nicobar Islands (Sundaland)\n\nWhich of the above are recognized as Global Biodiversity Hotspots covering parts of Indian territory?',
    options: [
      { key: 'A', text: '1 and 2 only' },
      { key: 'B', text: '1, 2 and 3 only' },
      { key: 'C', text: '2, 3 and 4 only' },
      { key: 'D', text: '1, 2, 3 and 4' },
    ],
    correctAnswer: 'D',
    aiPilotAnalysis: {
      coreConcept: 'Norman Myers designated 36 global biodiversity hotspots. India hosts parts of four hotspots: Himalayas, Indo-Burma, Western Ghats & Sri Lanka, and Sundaland (which encompasses the Andaman & Nicobar group, specifically the Nicobar islands).',
      eliminationStrategy: 'Aspirants often overlook that the Nicobar islands belong to Sundaland and the Northeast hill states fall into Indo-Burma. All four regions represent Indian territory within recognized global hotspots.',
      commonTrap: 'Thinking India only has 2 hotspots (Himalayas and Western Ghats). Remember the 4 total hotspots in Indian jurisdiction.',
      standardReference: 'Shankar IAS Environment (Chapter on Biodiversity); Conservation International Hotspots Registry.',
      keyTakeaway: 'Hotspots must meet two strict criteria: at least 1,500 species of vascular plants as endemics and loss of at least 70% of primary vegetation.'
    }
  }
];

export const SAMPLE_ESSAY_TOPICS = [
  {
    id: 'essay-1',
    paper: 'UPSC CSE Essay (Section A - Philosophical)',
    title: 'Wisdom finds truth in the clash of differing opinions, not in uniform silence.',
    category: 'Philosophical / Democratic Discourse',
    expectedWordCount: '1000 - 1200 words',
    pastYearRelevance: 'Model Question based on UPSC 2023-2024 Essay themes'
  },
  {
    id: 'essay-2',
    paper: 'General Studies Paper II (Governance & Polity)',
    title: 'Evaluate the role of Digital Public Infrastructure (DPI) in transforming service delivery and federal cooperation in India.',
    category: 'Governance & Technology',
    expectedWordCount: '250 words / 15 Marks',
    pastYearRelevance: 'High Probability for Mains 2026/2027'
  },
  {
    id: 'essay-3',
    paper: 'General Studies Paper IV (Ethics, Integrity & Aptitude)',
    title: 'Case Study: Balancing environmental conservation of tribal sacred groves against critical strategic infrastructure development.',
    category: 'Ethics in Governance',
    expectedWordCount: '250 words / 20 Marks',
    pastYearRelevance: 'Core Ethics Case Study'
  }
];

export const INITIAL_ESSAY_EVALUATION: EssaySubmission = {
  id: 'sub-2026-091',
  topic: 'Digital Public Infrastructure (DPI) & Inclusive Governance in India',
  paperType: 'GS-2',
  studentName: 'Aarav Sharma (Roll: 1048291)',
  submittedAt: 'Today, 11:20 AM IST',
  wordCount: 238,
  imageUrl: '/images/wreath-nib.jpg',
  transcription: `Digital Public Infrastructure (DPI) often referred to as the 'India Stack' has democratized citizen access to identity, payments, and document validation through Aadhaar, UPI, and DigiLocker. This rail-road architecture has reduced leakage in Direct Benefit Transfers (DBT) by over ₹2.7 lakh crore as reported in recent Union Budgets.\n\nHowever, true inclusion requires bridging the digital divide in rural panchayats where internet teledensity and vernacular interfaces remain nascent. Furthermore, data dignity must be anchored in the Digital Personal Data Protection Act 2023. Cooperative federalism must ensure state governments are co-creators of open protocols rather than passive consumers.`,
  aiReport: {
    overallScore: 9.5,
    maxScore: 15,
    grade: 'A- (High First Quartile)',
    dimensionScores: {
      structureIntroConclusion: 21,
      contentDepthAndDiversity: 19,
      constitutionalAndFactualAccuracy: 23,
      flowAndPresentation: 18,
    },
    strengths: [
      'Strong quantitative anchor: Mention of ₹2.7 lakh crore DBT savings shows empirical rigor.',
      'Comprehensive multi-tier coverage: Touched identity (Aadhaar), finance (UPI), and document verification (DigiLocker).',
      'Constitutional alignment: Brought out Federalism and DPDPA 2023 statutory framing.',
    ],
    improvements: [
      'Incorporate the G20 New Delhi Declaration consensus on DPI principles for international context.',
      'Draw a schematic diagram of the "India Stack 3-Layer Architecture" (Identity -> Payments -> Data Empowerment) in the answer sheet margins.',
      'Explicitly cite Article 38 and Article 39 (DPSPs) regarding state duty to reduce economic inequalities.',
    ],
    missingDimensions: [
      'Agristack / Unified Health Interface (ABDM) integration as real-time sectorial expansion.',
      'Cybersecurity posture (CERT-In mandate) and telecom resilience in Tier-3 towns.',
    ],
    suggestedDiagrams: '3-Tier India Stack Pyramid (Base: Aadhaar; Middle: UPI/NPCI rails; Peak: Account Aggregator / ONDC protocols).',
    modelIntroductionSnippet: 'Digital Public Infrastructure (DPI) is the foundational 21st-century equivalent of physical roads and railways, representing open-access public rails built on interoperable protocols that spur private innovation and sovereign public delivery.',
    modelConclusionSnippet: 'By anchoring DPI within the constitutional ethos of transformative constitutionalism (Justice K.S. Puttaswamy judgment), India can emerge not just as a global south champion, but as the normative pioneer of ethical technology.'
  },
  humanTeacherReview: {
    assignedMentor: 'Dr. V. K. Ramanathan, IAS (Retd.)',
    mentorDesignation: 'Former Addl. Chief Secretary & Senior UPSC Evaluator',
    mentorNotes: 'Solid analytical grip. aarav has clear clarity on data points. Pay attention to margin formatting and add the suggested triangular flow diagram for an extra 1.5 marks. Book a slot below for a 15-minute 1-on-1 audio debrief.',
    availableSlots: ['Tomorrow, 3:30 PM - 4:00 PM IST', 'Tomorrow, 5:00 PM - 5:30 PM IST', 'Friday, 11:00 AM - 11:30 AM IST'],
    status: 'Mentor Assigned'
  }
};

export const HUMAN_MENTORS = [
  {
    name: 'Dr. V. K. Ramanathan, IAS (Retd.)',
    cadre: 'Tamil Nadu Cadre (1988 Batch)',
    role: 'Chief Mentor - Essay & Ethics (GS-4)',
    image: '/images/nxt-ias-logo.jpg',
    experience: '32 years in Public Policy & 8 years guiding UPSC toppers (AIR 3, AIR 11, AIR 27)',
    specialty: 'Philosophical essays, ethical dilemma resolution, and DAF personality grilling.'
  },
  {
    name: 'Smt. Priya Sen, IFS (Retd.)',
    cadre: 'Indian Foreign Service (1995 Batch)',
    role: 'Lead Mentor - International Relations & Personality Test',
    image: '/images/nxt-ias-logo.jpg',
    experience: 'Former Ambassador & UN representative; expert on geopolitical essays and diplomacy',
    specialty: 'GS-2 International Relations, multilateral treaties, and mock interview boards.'
  },
  {
    name: 'Prof. Harishwar Verma',
    cadre: 'Ex-Visiting Faculty, LBSNAA Mussoorie',
    role: 'Senior Academic Director - GS-1 & GS-3',
    image: '/images/nxt-ias-logo.jpg',
    experience: '24 years UPSC pedagogy; authored leading standard texts on Indian Economy & Polity',
    specialty: 'Answer writing structure, diagrammatic presentation, and elimination techniques in Prelims.'
  }
];
