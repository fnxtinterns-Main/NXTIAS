"""Seed script: 10 courses, 20 batches, 50 class sessions, faculty, coupons, and AI data."""

from datetime import date, time, timedelta
from django.conf import settings
from django.contrib.auth.models import User
from django.core.management.base import BaseCommand, CommandError

from academy.models import (
    Attendance,
    Batch,
    ClassSession,
    Coupon,
    Course,
    CurrentAffairsArticle,
    Enrollment,
    EssaySubmission,
    Faculty,
    Notification,
    PrelimsQuestion,
    Recording,
    Test,
    TestQuestion,
    UserProfile,
)


class Command(BaseCommand):
    help = "Seed NXT IAS database (pass --demo to populate demo courses, batches, sessions, and users)."

    def add_arguments(self, parser):
        parser.add_argument("--demo", action="store_true", help="Seed demo courses, batches, sessions, and users.")

    def handle(self, *args, **options):
        if not options.get("demo"):
            self.stdout.write(self.style.WARNING("No --demo flag provided. Skipping demo data in production."))
            return
        if not settings.ALLOW_DEMO_SEED:
            raise CommandError("Demo seeding is disabled in this environment.")
        if CurrentAffairsArticle.objects.count() == 0:
            ca_items = [
                ("digital-public-infrastructure-g20", "Digital Public Infrastructure (DPI) & Global South", "Economy & Governance", "India Stack (Aadhaar, UPI, DigiLocker) recognized as a global benchmark for inclusive service delivery."),
                ("basic-structure-doctrine-review", "Constitutional Morality & Basic Structure Doctrine", "Indian Polity", "Key takeaways from landmark Supreme Court constitutional bench rulings on Article 368 and judicial review."),
                ("kunming-montreal-biodiversity", "30x30 Biodiversity Target & Indian Hotspots", "Environment", "Progress on Western Ghats, Indo-Burma, Himalayas, and Sundaland conservation corridors."),
                ("rbi-mpc-wacr-liquidity", "RBI Monetary Policy & WACR Alignment", "Economy", "How the Standing Deposit Facility (SDF) anchors overnight call money rates within the LAF corridor."),
            ]
            for idx, (slug, title, cat, summary) in enumerate(ca_items):
                CurrentAffairsArticle.objects.create(
                    slug=slug,
                    title=title,
                    category=cat,
                    summary=summary,
                    content=f"{summary}\n\nUPSC Prelims & Mains Relevance: Focus on statutory frameworks, institutional mechanisms, and way forward.",
                    published_date=date.today() - timedelta(days=idx),
                    is_published=True,
                )

        if Course.objects.count() >= 10:
            if Test.objects.count() == 0 and PrelimsQuestion.objects.exists():
                t = Test.objects.create(title="UPSC Prelims GS Mock Test 01", subject="General Studies", duration_minutes=30)
                for idx, pq in enumerate(PrelimsQuestion.objects.all(), start=1):
                    TestQuestion.objects.create(test=t, question=pq, order=idx)
            self.stdout.write(self.style.WARNING("Database already seeded."))
            return

        # 1. Users (Admin + Demo Student)
        admin_user, admin_created = User.objects.get_or_create(
            username="admin",
            defaults={"email": "admin@nxtias.in", "is_staff": True, "is_superuser": True},
        )
        if admin_created:
            admin_user.set_unusable_password()
            admin_user.save(update_fields=["password"])

        student, student_created = User.objects.get_or_create(
            username="aarav_ias",
            defaults={"first_name": "Aarav Sharma", "email": "aarav@nxtias.in"},
        )
        if student_created:
            student.set_unusable_password()
            student.save(update_fields=["password"])
        UserProfile.objects.update_or_create(
            user=student,
            defaults={"role": "student", "dpdpa_consent": True, "email_verified": True},
        )

        # 2. Faculty
        faculty_data = [
            ("Dr. V. K. Ramanathan, IAS (Retd.)", "Former Addl. Chief Secretary", "Essay, Ethics (GS-4) & Governance"),
            ("Prof. Ananya Deshmukh", "Senior Polity & Constitution Mentor", "Indian Polity, IR & Constitutional Law"),
            ("Rajeev Nambiar, IPS (Retd.)", "Former DGP & Interview Panelist", "Internal Security & DAF Mentorship"),
            ("Dr. Vikramaditya Rao", "Ph.D. Economics (DSE)", "Indian Economy, Budget & Economic Survey"),
        ]
        faculties = [
            Faculty.objects.create(name=n, designation=d, subjects=s, bio=f"{n} — {d} specializing in {s}.")
            for n, d, s in faculty_data
        ]
        if options.get("demo") and faculties:
            from django.contrib.auth.models import Group

            fac_group, _ = Group.objects.get_or_create(name="Faculty")
            fac_user, _ = User.objects.get_or_create(
                username="faculty_ramanathan",
                defaults={"first_name": "Dr. V. K. Ramanathan (Faculty)", "email": "ramanathan@nxtias.in"},
            )
            fac_user.groups.add(fac_group)
            faculties[0].user = fac_user
            faculties[0].save(update_fields=["user"])

        # 3. 10 Courses
        courses_spec = [
            ("gs-foundation-2026-integrated", "GS Foundation Integrated (Prelims + Mains) 2026", "जीएस फाउंडेशन 2026", "Foundation", "Online", "English", "12 Months", 45000, True),
            ("sankalp-hindi-foundation-2026", "Sankalp GS Foundation (Hindi Medium)", "संकल्प जीएस फाउंडेशन (हिंदी)", "Foundation", "Classroom", "Hindi", "12 Months", 42000, True),
            ("prelims-ai-pilot-test-series", "Prelims AI Pilot + 35 Mock Tests", "प्रिलिम्स AI पायलट टेस्ट सीरीज", "Prelims", "Online", "English", "6 Months", 9999, True),
            ("prelims-lakshya-crash-course", "Lakshya Prelims Rapid Revision (Hindi)", "लक्ष्य प्रिलिम्स क्रैश कोर्स", "Prelims", "Online", "Hindi", "4 Months", 12500, False),
            ("mains-answer-writing-mentorship", "Mains Answer Writing & Ex-IAS Mentorship", "मेन्स उत्तर लेखन मेंटरशिप", "Mains", "Online", "English", "5 Months", 18000, False),
            ("essay-ethics-gs4-mastery", "Essay & Ethics (GS-4) Mastery Program", "निबंध और नीतिशास्त्र (GS-4)", "Mains", "Classroom", "English", "3 Months", 14500, False),
            ("psir-optional-comprehensive", "PSIR Optional Comprehensive Batch", "राजनीति विज्ञान वैकल्पिक विषय", "Optional", "Online", "English", "5 Months", 28000, False),
            ("sociology-optional-hindi", "Sociology Optional (Hindi Medium)", "समाजशास्त्र वैकल्पिक (हिंदी)", "Optional", "Classroom", "Hindi", "5 Months", 26000, False),
            ("geography-optional-hybrid", "Geography Optional Hybrid Batch", "भूगोल वैकल्पिक हाइब्रिड बैच", "Optional", "Online", "English", "5 Months", 27000, False),
            ("personality-test-daf-board", "UPSC Personality Test & DAF Mock Board", "यूपीएससी साक्षात्कार एवं DAF बोर्ड", "Interview", "Classroom", "English", "2 Months", 5500, False),
        ]

        syllabus_sample = [
            {"module": "Module 1: Constitutional Foundations & Polity", "topics": ["Historical Underpinnings & Preamble", "Fundamental Rights, DPSPs & Basic Structure", "Parliament, Federalism & Judicial Review"]},
            {"module": "Module 2: Economy, Governance & Current Affairs", "topics": ["Monetary Policy & Banking", "Digital Public Infrastructure (DPI)", "Union Budget & Economic Survey"]},
            {"module": "Module 3: Answer Writing & AI Pilot Practice", "topics": ["PESTLE Framework & Margin Diagrams", "PYQ Elimination Heuristics"]},
        ]
        faqs_sample = [
            {"q": "Are recorded backups available for live classes?", "a": "Yes, every live session is available in your Recording Library within 2 hours."},
            {"q": "Is DPDPA 2023 data privacy followed?", "a": "Yes, all student data and test attempts are encrypted and DPDPA 2023 compliant."},
        ]

        courses = []
        for slug, title, title_hi, stage, mode, medium, duration, fee, featured in courses_spec:
            c = Course.objects.create(
                slug=slug,
                title=title,
                title_hi=title_hi,
                stage=stage,
                mode=mode,
                medium=medium,
                duration=duration,
                fee=fee,
                description=f"{title} designed for UPSC Civil Services with AI Pilot analytics and senior Ex-IAS mentorship.",
                syllabus_json=syllabus_sample,
                faqs_json=faqs_sample,
                is_featured=featured,
            )
            c.faculty.add(*faculties[:2])
            courses.append(c)

        # 4. 20 Batches (2 per course)
        batches = []
        base_date = date.today() + timedelta(days=3)
        for idx, c in enumerate(courses):
            b1 = Batch.objects.create(
                course=c,
                name=f"Batch A ({c.medium})",
                start_date=base_date + timedelta(days=idx * 2),
                timing="08:00 AM - 10:30 AM IST",
                mode=c.mode,
            )
            b2 = Batch.objects.create(
                course=c,
                name=f"Batch B (Evening)",
                start_date=base_date + timedelta(days=idx * 2 + 10),
                timing="06:00 PM - 08:30 PM IST",
                mode=c.mode,
            )
            batches.extend([b1, b2])

        # 5. 50 Class Sessions + Recordings
        subjects = ["Indian Polity", "Indian Economy", "Environment & Ecology", "Modern History", "Ethics & Governance"]
        sessions = []
        for i in range(50):
            batch = batches[i % len(batches)]
            fac = faculties[i % len(faculties)]
            subj = subjects[i % len(subjects)]
            s_date = date.today() + timedelta(days=(i % 15) - 3)
            mode = "Recorded" if s_date < date.today() else "Live"
            s = ClassSession.objects.create(
                batch=batch,
                faculty=fac,
                title=f"Lecture {i + 1}: {subj} Core Concepts & PYQ Analysis",
                subject=subj,
                session_date=s_date,
                start_time=time(9, 0),
                end_time=time(11, 0),
                mode=mode,
                notes_url="#notes-pdf",
            )
            Recording.objects.create(
                session=s,
                duration_minutes=120,
                watched_seconds=3600 if i % 3 == 0 else 0,
                completed=False,
            )
            sessions.append(s)

        # 6. Coupons
        Coupon.objects.create(code="IAS2026", discount_percent=20, max_discount=8000, is_active=True)
        Coupon.objects.create(code="EARLYBIRD", discount_percent=15, max_discount=5000, is_active=True)

        # 7. Demo Enrollment & Attendance for aarav_ias
        Enrollment.objects.create(user=student, course=courses[0], batch=batches[0], status="Active", dpdpa_consent=True)
        for s in ClassSession.objects.filter(batch=batches[0])[:3]:
            Attendance.objects.create(user=student, session=s, status="Present")

        # 8. Prelims Questions & Initial Essay
        PrelimsQuestion.objects.create(
            subject="Indian Polity & Governance",
            topic="Basic Structure Doctrine & Judicial Review",
            year_reference="UPSC CSE Pattern",
            difficulty="UPSC Tough",
            question='With reference to the Constitution of India, consider:\n1. "Basic Structure" is explicitly defined under Article 368.\n2. Kesavananda Bharati (1973) held Parliament cannot alter the Basic Structure.\nWhich is correct?',
            options_json=[{"key": "A", "text": "1 only"}, {"key": "B", "text": "2 only"}, {"key": "C", "text": "Both 1 and 2"}, {"key": "D", "text": "Neither"}],
            correct_answer="B",
            is_public=True,
            ai_analysis_json={
                "coreConcept": "Basic Structure is a judicial doctrine evolved in Kesavananda Bharati (1973).",
                "eliminationStrategy": "Statement 1 is false as Basic Structure is not defined in the Constitution text.",
                "commonTrap": "Watch out for words like 'explicitly defined'.",
                "standardReference": "M. Laxmikanth — Chapter on Basic Structure.",
            },
        )
        PrelimsQuestion.objects.create(
            subject="Economy & Sustainable Development",
            topic="Monetary Policy Operational Target",
            year_reference="UPSC CSE Trend",
            difficulty="Moderate",
            question="What is the primary operational target of the RBI Monetary Policy Committee (MPC)?",
            options_json=[{"key": "A", "text": "10-year G-Sec Yield"}, {"key": "B", "text": "Weighted Average Call Money Rate (WACR)"}, {"key": "C", "text": "REER"}, {"key": "D", "text": "Bank GNPA Ratio"}],
            correct_answer="B",
            is_public=True,
            ai_analysis_json={
                "coreConcept": "WACR is the overnight interbank rate kept aligned with the policy repo rate.",
                "eliminationStrategy": "G-Sec yield and REER are macro indicators, not the daily operational target.",
                "commonTrap": "Confusing ultimate CPI target (4%) with operational target (WACR).",
                "standardReference": "Economic Survey & RBI Monetary Policy Report.",
            },
        )
        EssaySubmission.objects.create(
            topic="Digital Public Infrastructure (DPI) & Inclusive Governance",
            paper_type="GS-2",
            student_name="Aarav Sharma",
            word_count=238,
            transcription="Digital Public Infrastructure (India Stack) has democratized identity and payments via Aadhaar and UPI.",
            ai_report_json={
                "overallScore": 9.5,
                "maxScore": 15,
                "grade": "A- (High First Quartile)",
                "dimensionScores": {
                    "structureIntroConclusion": 21,
                    "contentDepthAndDiversity": 19,
                    "constitutionalAndFactualAccuracy": 23,
                    "flowAndPresentation": 18,
                },
            },
            mentor_notes="Solid analytical grip. Add a 3-tier India Stack diagram for +1.5 marks.",
        )

        self.stdout.write(self.style.SUCCESS("Seeded 10 courses, 20 batches, 50 sessions, faculty, and coupons!"))

        if Test.objects.count() == 0 and PrelimsQuestion.objects.exists():
            t = Test.objects.create(title="UPSC Prelims GS Mock Test 01", subject="General Studies", duration_minutes=30)
            for idx, pq in enumerate(PrelimsQuestion.objects.all(), start=1):
                TestQuestion.objects.create(test=t, question=pq, order=idx)

        if CurrentAffairsArticle.objects.count() == 0:
            ca_items = [
                ("digital-public-infrastructure-g20", "Digital Public Infrastructure (DPI) & Global South", "Economy & Governance", "India Stack (Aadhaar, UPI, DigiLocker) recognized as a global benchmark for inclusive service delivery."),
                ("basic-structure-doctrine-review", "Constitutional Morality & Basic Structure Doctrine", "Indian Polity", "Key takeaways from landmark Supreme Court constitutional bench rulings on Article 368 and judicial review."),
                ("kunming-montreal-biodiversity", "30x30 Biodiversity Target & Indian Hotspots", "Environment", "Progress on Western Ghats, Indo-Burma, Himalayas, and Sundaland conservation corridors."),
                ("rbi-mpc-wacr-liquidity", "RBI Monetary Policy & WACR Alignment", "Economy", "How the Standing Deposit Facility (SDF) anchors overnight call money rates within the LAF corridor."),
            ]
            for idx, (slug, title, cat, summary) in enumerate(ca_items):
                CurrentAffairsArticle.objects.create(
                    slug=slug,
                    title=title,
                    category=cat,
                    summary=summary,
                    content=f"{summary}\n\nUPSC Prelims & Mains Relevance: Focus on statutory frameworks, institutional mechanisms, and way forward.",
                    published_date=date.today() - timedelta(days=idx),
                    is_published=True,
                )
