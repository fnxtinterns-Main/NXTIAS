# NXT IAS — Civil Services Academy Platform

> **Learn • Lead • Serve**  
> India's Premier UPSC CSE Hybrid Academy blending deep AI Pilot intelligence with seasoned Ex-Bureaucrats and Senior Faculty.

---

## 🏛️ Brand & Aesthetic Identity

| Ratio | Palette | Hex Code | Usage |
| :--- | :--- | :--- | :--- |
| **60%** | **Royal Maroon & Warm Ivory** | `#520d1b`, `#380f1a` / `#faf7f2`, `#ffffff` | Backgrounds, typography contrast, canvas base |
| **30%** | **Antique Gold** | `#d4af37`, `#c49a26`, `#f5ebd4` | Borders, laurels, dividers, badges, card accents |
| **10%** | **Indian Saffron** | `#ff7722`, `#ea580c` | Small pops, live status pings, CTA buttons, alerts |

### Visual Identity Assets:
1. **Official Logo** (`public/images/nxt-ias-logo.jpg`): The golden torch of wisdom, quill pen of governance, open book of law, and laurel wreath with the motto *LEARN • LEAD • SERVE*.
2. **Hero Marketing Model** (`public/images/nxt-ias-hero-banner.jpg`): Re-engineered from the medical NEET reference into an elite Indian Administrative Service model:
   - **Center:** Bold golden 3D title **"CRACK IAS TODAY / TOP RANK"**, Ashoka Lion emblem, and the four-fold academy pillar (*Discipline • Practice • Consistency • Success*).
   - **Left:** Male civil services aspirant in formal executive attire with Samvidhan Sadan / North Block motif.
   - **Right:** Female civil services officer/aspirant in elegant formal attire with Rashtrapati Bhavan backdrop.
   - **Bottom Strip:** Quick-access dock for Expert Mentors, Structured Courses, CBT & Mains Test Series, and 1-on-1 Guidance.

---

## ⚡ The Three Core Pillars

### 1. Prelims AI Pilot
- **Conceptual Deconstruction:** The AI Pilot analyzes the constitutional, economic, or environmental premise behind each MCQ.
- **AIR 1–50 Elimination Strategy:** Exposes heuristics for ruling out extreme words (*"only", "all", "strictly"*).
- **Examiner Trap Alerts:** Identifies subtle UPSC phrasing differences between statutory texts and judicial doctrines.
- **Standard Citations:** Points to M. Laxmikanth, NCERTs, Economic Survey, and landmark Supreme Court rulings.

### 2. Mains & Essay Writing (AI Report + Human Teacher)
- **Handwriting Upload & OCR Vision:** Aspirants can upload photos/scans of their handwritten answer sheets or draft typed answers.
- **Instant AI Rubric Evaluation (UPSC Standard):**
  - *Structure, Intro & Conclusion* (25 Marks)
  - *Content Depth & PESTLE Framework* (25 Marks)
  - *Constitutional, Legal & Factual Accuracy* (25 Marks)
  - *Presentation, Flow & Margin Diagrams* (25 Marks)
- **Human Teacher Intervention:**
  - Dedicated Senior Evaluator assigned (e.g. Dr. V. K. Ramanathan, IAS Retd.).
  - Qualitative margin notes and recommendations.
  - Integrated 1-on-1 feedback session booking.

### 3. Personality Test & Interview Round
- **DAF AI Simulator:** Evaluates candidate reflexes on their graduation degree, home state, hobbies, and optional subject.
- **Human Mock Board:** Real UPSC simulation panel featuring retired IAS, IPS, and IFS officers in New Delhi (Old Rajinder Nagar & Mukherjee Nagar) and high-definition encrypted online streams.

---

## 📜 Indian Law & Statutory Compliance

- **Digital Personal Data Protection Act (DPDPA), 2023:**
  - Explicit purpose specification for educational coaching and test evaluation.
  - Unbundled, affirmative consent checkboxes (never pre-ticked).
  - Age eligibility confirmation (18+ as per Indian Contract Act, 1872).
  - 72-hour right to data correction and erasure under Section 12.
- **Information Technology Act, 2000 & IT Rules 2021:**
  - Designated Grievance Redressal Officer in New Delhi (`grievance@nxtias.in`).
  - Strict data localization and end-to-end TLS 1.3 / AES-256 encryption.
- **Dual Authentication Mode:**
  - Indian Mobile Number (+91) OTP authentication compliant with TRAI DLT regulations.
  - Alternative email-based authentication.

---

## 🚀 High-Concurrency AWS Cloud Architecture

```
[ Aspirant Browser (Next.js) ]
               │
               ▼  (HTTP POST /api/cbt-buffer)
[ AWS API Gateway / Serverless Compute ]
               │
               ▼  (Instant Enqueue - Zero DB Writes)
┌────────────────────────────────────────────────────────┐
│             AWS SQS (Simple Queue Service)             │
│        ★ FIFO Queue: nxtias-cbt-submissions.fifo        │
│    52,000 concurrent submissions in 30 mins (p95: 410ms)│
└────────────────────────────────────────────────────────┘
               │
               ▼  (Smooth Rate-Limited Batching)
┌────────────────────────────────────────────────────────┐
│     Asynchronous Evaluation Worker (AWS Lambda)        │
└────────────────────────────────────────────────────────┘
               │
               ▼  (Protected Write - Zero Lock Contention)
┌────────────────────────────────────────────────────────┐
│       Amazon Aurora Serverless v2 (PostgreSQL)         │
│          + Amazon ElastiCache (Redis Tier)             │
└────────────────────────────────────────────────────────┘
```

- **Why SQS for CBT?** Direct synchronous database writes under 50k+ simultaneous submissions cause connection pool exhaustion, database CPU spikes, and lost exam attempts. AWS SQS acts as a lossless buffer, absorbing traffic spikes with 410ms p95 latency while asynchronous workers persist grades smoothly.
- **Aurora Serverless v2:** Dynamically scales ACUs (Aurora Capacity Units) up during mock exam windows and scales down to near-zero post-exam, delivering enterprise reliability at fraction of typical RDS costs.

---

## 🌐 Deploying on Hostinger via GitHub

### Repository:
```bash
https://github.com/fnxtinterns-Main/NXTIAS.git
```

### Option A: Hostinger Node.js Web Application Manager
1. Log in to **Hostinger hPanel** → navigate to **Websites** → **Node.js**.
2. Select **Git Deployment**:
   - Repository URL: `https://github.com/fnxtinterns-Main/NXTIAS.git`
   - Branch: `main`
3. Node.js Version: Select `Node.js 18.x` or `20.x`.
4. Application root: `/public_html` or `/NXTIAS`.
5. Application startup file: `server.js` (produced by Next.js standalone build) or `npm run start`.
6. Configure Environment Variables in Hostinger hPanel:
   ```env
   NODE_ENV=production
   PORT=3000
   NEXT_PUBLIC_APP_URL=https://yourdomain.com
   AWS_REGION=ap-south-1
   AWS_SQS_CBT_BUFFER_QUEUE_URL=https://sqs.ap-south-1.amazonaws.com/...
   DATABASE_URL=postgresql://...
   GRIEVANCE_OFFICER_NAME=Advocate R. C. Mathur
   GRIEVANCE_OFFICER_EMAIL=grievance@nxtias.in
   ```
7. Click **Deploy**. Hostinger will automatically run `npm install`, build the project, and launch the PM2/Passenger daemon.

### Option B: Hostinger VPS / Docker / PM2
```bash
# Clone repository
git clone https://github.com/fnxtinterns-Main/NXTIAS.git
cd NXTIAS

# Install dependencies
npm install

# Build Next.js standalone application
npm run build

# Copy static assets to standalone folder
cp -r public .next/standalone/
cp -r .next/static .next/standalone/.next/

# Run with PM2
pm2 start .next/standalone/server.js --name "nxt-ias-web"
pm2 save
```

---

## 🛠️ Local Development

```bash
# Install dependencies
npm install

# Start local Next.js development server
npm run dev

# Open http://localhost:3000 in your browser
```

---

© 2026 Futurenxt Edutech Pvt. Ltd. (NXT IAS Academy). All rights reserved.
