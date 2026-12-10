"""Tests for visual/UX polish, self-hosted fonts, demo-booking CRM, student dashboard, and Hindi i18n."""

from io import BytesIO
from pathlib import Path
import zipfile

from django.conf import settings
from django.contrib.auth.models import Group, User
from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.template.loader import render_to_string
from django.test import Client, TestCase, override_settings
from django.utils import timezone

from academy.models import (
    Batch,
    ClassSession,
    Coupon,
    Course,
    CurrentAffairsArticle,
    DemoBooking,
    Enrollment,
    EssaySubmission,
    Faculty,
    Notification,
    Payment,
    PrelimsQuestion,
    Recording,
    RecordingProgress,
    Refund,
    Test,
    TestAnswer,
    TestAttempt,
    Testimonial,
    UserProfile,
)
from academy.shared.notifications import verify_otp


class PolishRegressionTests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = Client()
        self.student = User.objects.create_user(username="pol_student", password="Password123!")
        UserProfile.objects.create(
            user=self.student,
            role="student",
            email_verified=True,
            dpdpa_consent_at=timezone.now(),
            dpdpa_policy_version="2026-v1",
        )
        self.admin = User.objects.create_user(username="pol_admin", password="Password123!", is_staff=True, is_superuser=True)
        UserProfile.objects.create(user=self.admin, role="admin", email_verified=True)

        self.faculty = Faculty.objects.create(
            name="Dr. Meera Sharma",
            designation="Senior Polity Mentor",
            qualification="Ph.D. Political Science, JNU",
            experience="12+ years UPSC CSE teaching",
            subjects="Polity & Governance",
        )
        self.course = Course.objects.create(
            slug="gs-polish-2026",
            title="GS Foundation 2026",
            stage="Foundation",
            mode="Online",
            medium="English",
            duration="12 Months",
            fee=45000,
            emi_info="EMI from ₹3,750/mo",
            description="Complete GS Foundation batch.",
            is_featured=True,
        )
        self.batch = Batch.objects.create(
            course=self.course,
            name="Batch A",
            start_date=timezone.localdate() + timezone.timedelta(days=10),
            timing="8:00 AM",
            seats_total=100,
            seats_filled=40,
        )

    def test_self_hosted_fonts_webp_logo_and_csp(self):
        logo_webp = Path(settings.BASE_DIR).parent / "frontend" / "static" / "images" / "nxt-ias-logo.webp"
        self.assertTrue(logo_webp.exists())
        self.assertLessEqual(logo_webp.stat().st_size, 15 * 1024)

        resp = self.client.get("/")
        self.assertEqual(resp.status_code, 200)
        html = resp.content.decode()
        self.assertNotIn("fonts.googleapis.com", html)
        self.assertNotIn("fonts.gstatic.com", html)
        self.assertIn("fonts.css", html)
        self.assertIn("nxt-ias-logo.webp", html)
        self.assertIn("nxt-ias-hero-banner.webp", html)
        self.assertIn("nxt-ias-poster-1.webp", html)
        self.assertIn("nxt-ias-poster-2.webp", html)
        self.assertIn('data-hero-carousel data-interval="3000"', html)
        self.assertIn("Payments secured by Razorpay", html)
        self.assertIn("9801506511", html)
        self.assertIn("Mahabir Tower", html)
        self.assertIn("Krishna Building", html)
        self.assertIn("https://technxtai.com", html)
        self.assertIn("technxtai-logo.webp", html)
        self.assertIn("seats left", html)
        # Check _course_card and _faculty_card render seats left, initials, qualification
        card_html = render_to_string("components/_course_card.html", {"course": self.course})
        self.assertIn("60 seats left", card_html)
        self.assertIn("EMI from", card_html)

        fac_html = render_to_string("components/_faculty_card.html", {"mentor": self.faculty})
        self.assertIn("DM", fac_html)  # Faculty initials avatar fallback
        self.assertIn("Ph.D. Political Science, JNU", fac_html)

    def test_sticky_mobile_bar_visibility(self):
        pub_html = self.client.get("/").content.decode()
        self.assertIn("WhatsApp", pub_html)
        self.assertIn("Book Demo", pub_html)

        enroll_html = self.client.get(f"/courses/{self.course.slug}/enroll/").content.decode()
        self.assertNotIn("https://wa.me/", enroll_html.split("<footer")[0])

        self.client.force_login(self.student)
        stu_html = self.client.get("/student/dashboard").content.decode()
        self.assertNotIn("md:hidden fixed bottom-0", stu_html)

    def test_student_dashboard_and_cbt_subject_chart(self):
        Enrollment.objects.create(user=self.student, course=self.course, batch=self.batch, status="Active")
        q = PrelimsQuestion.objects.create(
            subject="Polity",
            question="Sample Polity Question?",
            options_json={"A": "1", "B": "2", "C": "3", "D": "4"},
            correct_answer="A",
            is_public=False,
        )
        test = Test.objects.create(title="Polity Mini Test", subject="Polity", duration_minutes=30, is_published=True)
        attempt = TestAttempt.objects.create(
            user=self.student, test=test, score=2.0, correct_count=1, wrong_count=0, unattempted_count=0
        )
        TestAnswer.objects.create(attempt=attempt, question=q, selected_option="A", is_correct=True)

        self.client.force_login(self.student)
        dash_html = self.client.get("/student/dashboard").content.decode()
        self.assertIn("Recordings Watched", dash_html)
        self.assertIn("Study Streak", dash_html)
        self.assertIn("Today's Target", dash_html)

        res_html = self.client.get(f"/student/tests/attempt/{attempt.id}").content.decode()
        self.assertIn("Subject-Wise Accuracy (%)", res_html)
        self.assertIn("Polity", res_html)

    def test_demo_booking_flow_honeypot_and_admin_status(self):
        # Honeypot blocks bot silently without creating record
        resp = self.client.post(
            "/contact",
            {"full_name": "Bot", "phone": "9999999999", "website": "http://spam.example"},
        )
        self.assertEqual(resp.status_code, 302)
        self.assertEqual(DemoBooking.objects.count(), 0)

        # Valid submission creates New DemoBooking
        resp = self.client.post(
            "/contact",
            {
                "full_name": "Rohan Verma",
                "phone": "9876543210",
                "course_id": str(self.course.id),
                "preferred_mode": "Online",
            },
        )
        self.assertEqual(resp.status_code, 302)
        booking = DemoBooking.objects.get(full_name="Rohan Verma")
        self.assertEqual(booking.status, "New")
        self.assertEqual(booking.course_id, self.course.id)

        # Admin updates status to Called
        self.client.force_login(self.admin)
        admin_resp = self.client.post(
            "/manage/demo-bookings",
            {"booking_id": str(booking.id), "status": "Called"},
        )
        self.assertEqual(admin_resp.status_code, 302)
        booking.refresh_from_db()
        self.assertEqual(booking.status, "Called")

    def test_hindi_toggle_on_public_pages(self):
        self.client.get("/toggle-lang")
        for path in ["/", "/courses", "/contact", "/ai-pilot"]:
            resp = self.client.get(path, follow=True)
            self.assertEqual(resp.status_code, 200)
            html = resp.content.decode()
            self.assertIn('<html lang="hi">', html)
            self.assertIn("Razorpay द्वारा सुरक्षित भुगतान", html)

    def test_teacher_bulk_pipe_question_upload_visible_to_student(self):
        teacher = User.objects.create_user(username="bulk_teacher", password="Password123!")
        faculty_group, _ = Group.objects.get_or_create(name="Faculty")
        teacher.groups.add(faculty_group)
        UserProfile.objects.create(user=teacher, role="faculty", email_verified=True)

        test_obj = Test.objects.create(
            title="Current Affairs Bulk Mock",
            subject="Current Affairs",
            duration_minutes=20,
            is_published=True,
            created_by=teacher,
        )

        sample_table = (
            "| Question | Which district in Kerala became India's first e-waste-free district? |  |\n"
            "| Type | multiple_choice |  |\n"
            "| Option | Wayanad | correct |\n"
            "| Option | Kozhikode | incorrect |\n"
            "| Option | Ernakulam | incorrect |\n"
            "| Option | Kollam | incorrect |\n"
            "| Solution | Wayanad achieved 100% scientific e-waste collection. |  |\n"
            "| Marks | 1 |  |\n"
            "| Question | Which city hosted the 49th ASEAN Summit? |  |\n"
            "| Type | multiple_choice |  |\n"
            "| Option | Manila, Philippines | correct |\n"
            "| Option | Vientiane, Laos | incorrect |\n"
            "| Option | Kuala Lumpur, Malaysia | incorrect |\n"
            "| Option | Jakarta, Indonesia | incorrect |\n"
            "| Solution | Manila hosted the 49th ASEAN Summit. |  |\n"
            "| Marks | 1 |  |\n"
        )

        self.client.force_login(teacher)
        resp = self.client.post(
            "/teacher/test-builder",
            {
                "action": "bulk_upload",
                "test_id": str(test_obj.id),
                "q_subject": "Current Affairs",
                "topic": "Weekly CA",
                "bulk_text": sample_table,
            },
        )
        self.assertEqual(resp.status_code, 302)
        self.assertEqual(test_obj.test_questions.count(), 2)
        first_q = test_obj.test_questions.order_by("order").first().question
        self.assertEqual(first_q.correct_answer, "A")
        self.assertEqual(first_q.ai_analysis_json.get("coreConcept"), "Wayanad achieved 100% scientific e-waste collection.")

        # Also verify .md file upload works
        md_file = SimpleUploadedFile("questions.md", sample_table.encode("utf-8"), content_type="text/markdown")
        resp_file = self.client.post(
            "/teacher/test-builder",
            {
                "action": "bulk_upload",
                "test_id": str(test_obj.id),
                "q_subject": "Current Affairs",
                "topic": "Weekly CA File",
                "bulk_file": md_file,
            },
        )
        self.assertEqual(resp_file.status_code, 302)
        self.assertEqual(test_obj.test_questions.count(), 4)

        # Also verify creating a brand new test directly during bulk upload for any subject
        resp_new = self.client.post(
            "/teacher/test-builder",
            {
                "action": "bulk_upload",
                "test_id": "__new__",
                "new_test_title": "Mixed GS & Economy Mock",
                "q_subject": "Economy",
                "topic": "Fiscal Policy",
                "duration_minutes": "45",
                "bulk_text": sample_table,
            },
        )
        self.assertEqual(resp_new.status_code, 302)
        new_test = Test.objects.get(title="Mixed GS & Economy Mock")
        self.assertEqual(new_test.subject, "Economy")
        self.assertEqual(new_test.duration_minutes, 45)
        self.assertEqual(new_test.test_questions.count(), 2)

        # Also verify .docx Word table upload works
        doc_xml = (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:tbl>'
            '<w:tr><w:tc><w:p><w:r><w:t>Question</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Which state launched Defence Park?</w:t></w:r></w:p></w:tc><w:tc><w:p/></w:tc></w:tr>'
            '<w:tr><w:tc><w:p><w:r><w:t>Type</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>multiple_choice</w:t></w:r></w:p></w:tc><w:tc><w:p/></w:tc></w:tr>'
            '<w:tr><w:tc><w:p><w:r><w:t>Option</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Assam</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>correct</w:t></w:r></w:p></w:tc></w:tr>'
            '<w:tr><w:tc><w:p><w:r><w:t>Option</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Odisha</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>incorrect</w:t></w:r></w:p></w:tc></w:tr>'
            '<w:tr><w:tc><w:p><w:r><w:t>Solution</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Assam in Morigaon.</w:t></w:r></w:p></w:tc><w:tc><w:p/></w:tc></w:tr>'
            '<w:tr><w:tc><w:p><w:r><w:t>Marks</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>1</w:t></w:r></w:p></w:tc><w:tc><w:p/></w:tc></w:tr>'
            '</w:tbl></w:body></w:document>'
        )
        buf = BytesIO()
        with zipfile.ZipFile(buf, "w") as zf:
            zf.writestr("word/document.xml", doc_xml)
        docx_file = SimpleUploadedFile(
            "ca_questions.docx",
            buf.getvalue(),
            content_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        )
        resp_docx = self.client.post(
            "/teacher/test-builder",
            {
                "action": "bulk_upload",
                "test_id": "__new__",
                "new_test_title": "Word Upload Mock",
                "q_subject": "Geography",
                "topic": "Defence",
                "bulk_file": docx_file,
            },
        )
        self.assertEqual(resp_docx.status_code, 302)
        word_test = Test.objects.get(title="Word Upload Mock")
        self.assertEqual(word_test.test_questions.count(), 1)
        self.assertEqual(word_test.test_questions.first().question.correct_answer, "A")

        # Student sees the uploaded questions in take_test once enrolled
        Enrollment.objects.create(user=self.student, course=self.course, batch=self.batch, status="Active")
        self.client.force_login(self.student)
        stu_resp = self.client.get(f"/student/tests/{test_obj.id}/take")
        self.assertEqual(stu_resp.status_code, 200)
        self.assertIn("Which district in Kerala became", stu_resp.content.decode())

    def test_admin_can_delete_course(self):
        # Non-admin student cannot delete course
        self.client.force_login(self.student)
        deny_resp = self.client.post(
            "/manage/courses/create",
            {"action": "delete_course", "course_id": str(self.course.id)},
        )
        self.assertIn(deny_resp.status_code, (302, 403))
        self.assertTrue(Course.objects.filter(id=self.course.id).exists())

        # Admin deletes course cleanly
        self.client.force_login(self.admin)
        del_resp = self.client.post(
            "/manage/courses/create",
            {"action": "delete_course", "course_id": str(self.course.id)},
        )
        self.assertEqual(del_resp.status_code, 302)
        self.assertFalse(Course.objects.filter(id=self.course.id).exists())

    def test_refund_cancels_enrollment_and_blocks_duplicate(self):
        enr = Enrollment.objects.create(user=self.student, course=self.course, batch=self.batch, status="Active")
        pay = Payment.objects.create(
            enrollment=enr,
            razorpay_order_id="order_dev_ref1",
            razorpay_payment_id="pay_dev_ref1",
            amount=45000,
            status="Paid",
            invoice_number="NXTIAS-REF01",
        )
        self.client.force_login(self.admin)
        resp1 = self.client.post("/manage/refunds/process", {"payment_id": str(pay.id), "reason": "Duplicate"})
        self.assertEqual(resp1.status_code, 302)
        pay.refresh_from_db()
        enr.refresh_from_db()
        self.assertEqual(pay.status, "Refunded")
        self.assertEqual(enr.status, "Cancelled")
        self.assertEqual(Refund.objects.filter(payment=pay).count(), 1)

        # Second refund attempt is blocked
        resp2 = self.client.post("/manage/refunds/process", {"payment_id": str(pay.id), "reason": "Again"})
        self.assertEqual(resp2.status_code, 302)
        self.assertEqual(Refund.objects.filter(payment=pay).count(), 1)

    def test_otp_verify_invalidates_after_five_wrong_attempts(self):
        cache.set("otp_code:+919876543210", "654321", timeout=300)
        for _ in range(5):
            self.assertFalse(verify_otp("+919876543210", "000000"))
        # Correct code is now invalidated
        self.assertFalse(verify_otp("+919876543210", "654321"))

    def test_paid_course_test_requires_active_enrollment(self):
        course_test = Test.objects.create(
            title="Paid Course Test",
            course=self.course,
            subject="Polity",
            duration_minutes=30,
            is_published=True,
        )
        self.client.force_login(self.student)
        deny = self.client.get(f"/student/tests/{course_test.id}/take")
        self.assertEqual(deny.status_code, 403)

        Enrollment.objects.create(user=self.student, course=self.course, batch=self.batch, status="Active")
        allow = self.client.get(f"/student/tests/{course_test.id}/take")
        self.assertEqual(allow.status_code, 200)

    def test_stale_pending_essay_marks_failed(self):
        sub = EssaySubmission.objects.create(
            user=self.student,
            topic="Test Topic",
            paper_type="GS-2",
            student_name="Student",
            word_count=50,
            transcription="Sample text",
            status="Pending",
        )
        EssaySubmission.objects.filter(id=sub.id).update(created_at=timezone.now() - timezone.timedelta(minutes=5))
        self.client.force_login(self.student)
        resp = self.client.get(f"/human-intervention/status/{sub.id}")
        self.assertEqual(resp.status_code, 200)
        sub.refresh_from_db()
        self.assertEqual(sub.status, "Failed")

    def test_go_live_rejects_unsafe_url_scheme(self):
        teacher = User.objects.create_user(username="live_teacher", password="Password123!")
        faculty_group, _ = Group.objects.get_or_create(name="Faculty")
        teacher.groups.add(faculty_group)
        UserProfile.objects.create(user=teacher, role="faculty", email_verified=True)
        fac = Faculty.objects.create(user=teacher, name="Live Mentor", designation="Mentor", subjects="GS")
        session = ClassSession.objects.create(
            batch=self.batch,
            faculty=fac,
            title="Polity Live",
            subject="Polity",
            session_date=timezone.localdate(),
            start_time="10:00:00",
            end_time="12:00:00",
        )
        self.client.force_login(teacher)
        resp = self.client.post(
            "/teacher/go-live",
            {"session_id": str(session.id), "live_url": "javascript:alert(1)"},
        )
        self.assertEqual(resp.status_code, 302)
        session.refresh_from_db()
        self.assertFalse(session.is_live_now)

    def test_admin_role_guards_and_coupon_bounds(self):
        self.client.force_login(self.admin)
        # Reject invalid role
        self.client.post("/manage/roles/update", {"user_id": str(self.student.id), "role": "superuser"})
        self.student.profile.refresh_from_db()
        self.assertEqual(self.student.profile.role, "student")

        # Reject self-demotion
        self.client.post("/manage/roles/update", {"user_id": str(self.admin.id), "role": "student"})
        self.admin.refresh_from_db()
        self.assertTrue(self.admin.is_staff)

        # Reject out-of-range coupon percent
        self.client.post(
            "/manage/coupons/create",
            {"code": "BAD999", "discount_percent": "999", "max_discount": "5000"},
        )
        self.assertFalse(Coupon.objects.filter(code="BAD999").exists())

    def test_current_affairs_locks_after_first_two_unless_enrolled(self):
        for i in range(3):
            CurrentAffairsArticle.objects.create(
                slug=f"ca-brief-polish-{i + 1}",
                title=f"CA Brief {i + 1}",
                category="Polity",
                summary=f"Summary {i + 1}",
                content=f"SECRET_CONTENT_{i + 1}",
                published_date=timezone.localdate(),
                is_published=True,
            )
        # Anonymous user sees newest 2 unlocked (3, 2) and older ones (1) locked
        html_anon = self.client.get("/current-affairs").content.decode()
        self.assertIn("Enroll to Unlock", html_anon)
        self.assertIn("SECRET_CONTENT_3", html_anon)
        self.assertNotIn("SECRET_CONTENT_1", html_anon)

        # Non-enrolled student cannot bookmark locked article (CA Brief 1)
        locked_art = CurrentAffairsArticle.objects.get(slug="ca-brief-polish-1")
        self.client.force_login(self.student)
        bm_deny = self.client.post(f"/current-affairs/{locked_art.id}/bookmark")
        self.assertEqual(bm_deny.status_code, 403)

        # External HTTP_REFERER is ignored by safe_referer_redirect
        lang_resp = self.client.get("/toggle-lang", HTTP_REFERER="https://evil.example/phish")
        self.assertEqual(lang_resp.status_code, 302)
        self.assertEqual(lang_resp["Location"], "/")

        # Enrolled student sees all unlocked
        Enrollment.objects.create(user=self.student, course=self.course, batch=self.batch, status="Active")
        html_enr = self.client.get("/current-affairs").content.decode()
        self.assertIn("SECRET_CONTENT_1", html_enr)

    def test_in_app_live_classroom_for_cloudflare_and_vimeo(self):
        teacher = User.objects.create_user(username="stream_teacher", password="Password123!")
        faculty_group, _ = Group.objects.get_or_create(name="Faculty")
        teacher.groups.add(faculty_group)
        fac = Faculty.objects.create(user=teacher, name="Stream Mentor", designation="Mentor", subjects="GS")
        session = ClassSession.objects.create(
            batch=self.batch,
            faculty=fac,
            title="Economy Live Stream",
            subject="Economy",
            session_date=timezone.localdate(),
            start_time="10:00:00",
            end_time="12:00:00",
            mode="Live",
            is_live_now=True,
            live_url="https://iframe.videodelivery.net/cfstream123",
        )
        # Non-enrolled student gets 403
        self.client.force_login(self.student)
        self.assertEqual(self.client.get(f"/student/classes/{session.id}/join").status_code, 403)

        # Enrolled student gets In-App Live Classroom + watermark
        Enrollment.objects.create(user=self.student, course=self.course, batch=self.batch, status="Active")
        resp = self.client.get(f"/student/classes/{session.id}/join")
        self.assertEqual(resp.status_code, 200)
        html = resp.content.decode()
        self.assertIn("https://iframe.videodelivery.net/cfstream123", html)
        self.assertIn("Cloudflare Stream", html)
        self.assertIn(self.student.username, html)

        # Vimeo URL normalizes to player.vimeo.com/video/<id>
        session.live_url = "https://vimeo.com/987654321"
        session.save(update_fields=["live_url"])
        resp_vimeo = self.client.get(f"/student/classes/{session.id}/join")
        self.assertEqual(resp_vimeo.status_code, 200)
        self.assertIn("https://player.vimeo.com/video/987654321", resp_vimeo.content.decode())

        # Vimeo Live Event URL normalizes to /event/<id>/embed
        session.live_url = "https://vimeo.com/event/1234567"
        session.save(update_fields=["live_url"])
        resp_event = self.client.get(f"/student/classes/{session.id}/join")
        self.assertEqual(resp_event.status_code, 200)
        self.assertIn("https://vimeo.com/event/1234567/embed", resp_event.content.decode())

        # Ended session (is_live_now=False) redirects without marking Present
        from academy.models import Attendance

        Attendance.objects.filter(session=session, user=self.student).delete()
        session.is_live_now = False
        session.save(update_fields=["is_live_now"])
        resp_ended = self.client.get(f"/student/classes/{session.id}/join")
        self.assertEqual(resp_ended.status_code, 302)
        self.assertFalse(Attendance.objects.filter(session=session, user=self.student).exists())

    def test_admin_create_course_with_poster(self):
        self.client.force_login(self.admin)
        # Invalid fake image is rejected
        bad_img = SimpleUploadedFile("bad.png", b"NOT_A_PNG", content_type="image/png")
        self.client.post(
            "/manage/courses/create",
            {"action": "create_course", "title": "Bad Poster Course", "fee": "12000", "poster": bad_img},
        )
        self.assertFalse(Course.objects.filter(title="Bad Poster Course").exists())

        # Valid 1x1 PNG image succeeds and serves on /courses/<slug>/poster
        png_bytes = (
            b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
            b"\x08\x06\x00\x00\x00\x1f\x15c4\x00\x00\x00\nIDATx\x9cc\x00\x01\x00\x00"
            b"\x05\x00\x01\r\n-\xb4\x00\x00\x00\x00IEND\xaeB`\x82"
        )
        good_img = SimpleUploadedFile("poster.png", png_bytes, content_type="image/png")
        resp = self.client.post(
            "/manage/courses/create",
            {"action": "create_course", "title": "Poster GS Course", "fee": "18000", "poster": good_img},
        )
        self.assertEqual(resp.status_code, 302)
        created = Course.objects.get(title="Poster GS Course")
        self.assertTrue(bool(created.poster))
        self.assertEqual(created.batches.count(), 1)
        poster_resp = self.client.get(f"/courses/{created.slug}/poster")
        self.assertEqual(poster_resp.status_code, 200)
        card_html = render_to_string("components/_course_card.html", {"course": created})
        self.assertIn(f"/courses/{created.slug}/poster", card_html)

    def test_video_player_cbt_rank_and_mistake_bank(self):
        Enrollment.objects.create(user=self.student, course=self.course, batch=self.batch, status="Active")
        sess = ClassSession.objects.create(
            batch=self.batch,
            faculty=self.faculty,
            title="Polity Lecture 1",
            subject="Polity",
            session_date=timezone.localdate(),
            start_time="09:00:00",
            end_time="11:00:00",
        )
        rec = Recording.objects.create(session=sess, video_url="https://vimeo.com/11223344", duration_minutes=60)
        RecordingProgress.objects.create(user=self.student, recording=rec, watched_seconds=120)

        self.client.force_login(self.student)
        watch_resp = self.client.get(f"/student/recordings/{rec.id}/watch")
        self.assertEqual(watch_resp.status_code, 200)
        self.assertIn("https://player.vimeo.com/video/11223344", watch_resp.content.decode())

        prog_resp = self.client.post(f"/student/recordings/{rec.id}/progress", {"watched_seconds": "900"})
        self.assertEqual(prog_resp.status_code, 200)
        self.assertEqual(prog_resp.json()["progress_percent"], 25)

        # CBT Rank & Mistake Bank
        q = PrelimsQuestion.objects.create(
            subject="Economy",
            topic="Budget",
            question="Fiscal deficit question?",
            options_json=[{"key": "A", "text": "Yes"}, {"key": "B", "text": "No"}],
            correct_answer="A",
            ai_analysis_json={"coreConcept": "Fiscal deficit definition"},
        )
        test_obj = Test.objects.create(title="Econ Rank Mock", subject="Economy", duration_minutes=20, is_published=True)
        other_user = User.objects.create_user(username="topper_u", password="Password123!")
        TestAttempt.objects.create(user=other_user, test=test_obj, score=2.0, correct_count=1)
        my_attempt = TestAttempt.objects.create(user=self.student, test=test_obj, score=-0.66, wrong_count=1)
        TestAnswer.objects.create(attempt=my_attempt, question=q, selected_option="B", is_correct=False)

        result_response = self.client.get(f"/student/tests/attempt/{my_attempt.id}")
        self.assertEqual(result_response.context["rank"], 1)
        self.assertEqual(result_response.context["total_attempts"], 1)
        my_attempt.refresh_from_db()
        self.assertEqual(result_response.context["topper_score"], my_attempt.score)
        res_html = result_response.content.decode()
        self.assertIn("Topper Score", res_html)

        mistakes_html = self.client.get("/student/mistakes").content.decode()
        self.assertIn("Fiscal deficit question?", mistakes_html)
        self.assertIn("Fiscal deficit definition", mistakes_html)

    def test_admin_edit_course_batch_testimonials_and_referral(self):
        self.client.force_login(self.admin)
        self.client.post(
            "/manage/courses/create",
            {
                "action": "edit_course",
                "course_id": str(self.course.id),
                "title": "Updated GS Course",
                "fee": "49000",
                "duration": "14 Months",
            },
        )
        self.course.refresh_from_db()
        self.assertEqual(self.course.title, "Updated GS Course")
        self.assertEqual(self.course.fee, 49000)

        self.client.post(
            "/manage/batches/create",
            {
                "action": "edit_batch",
                "batch_id": str(self.batch.id),
                "name": "Batch Updated",
                "seats_total": "150",
            },
        )
        self.batch.refresh_from_db()
        self.assertEqual(self.batch.name, "Batch Updated")
        self.assertEqual(self.batch.seats_total, 150)

        self.client.post(
            "/manage/testimonials",
            {
                "action": "create_testimonial",
                "name": "Ananya AIR 42",
                "course": "GS Foundation",
                "quote": "Great mentorship!",
                "consent_confirmed": "on",
            },
        )
        self.assertTrue(Testimonial.objects.filter(name="Ananya AIR 42", consent_confirmed=True).exists())

        # Referral code stored on Payment
        self.client.force_login(self.student)
        with override_settings(DEBUG=True, RAZORPAY_KEY_ID="", RAZORPAY_KEY_SECRET=""):
            order_resp = self.client.post(
                f"/courses/{self.course.slug}/enroll/create-order",
                {"batch_id": str(self.batch.id), "referral_code": "MENTOR10", "dpdpa_consent": "on"},
            )
        self.assertEqual(order_resp.status_code, 200)
        self.assertTrue(Payment.objects.filter(referral_code="MENTOR10").exists())

    def test_teacher_checked_pdf_and_go_live_notifications(self):
        teacher = User.objects.create_user(username="mains_t", password="Password123!")
        faculty_group, _ = Group.objects.get_or_create(name="Faculty")
        teacher.groups.add(faculty_group)
        fac = Faculty.objects.create(user=teacher, name="Mains Mentor", designation="Mentor", subjects="GS")
        sub = EssaySubmission.objects.create(
            user=self.student,
            topic="DPI Governance",
            paper_type="GS-2",
            student_name="Student",
            word_count=100,
            transcription="Answer body",
            mentor_name=fac.name,
            status="Awaiting mentor review",
        )
        pdf_file = SimpleUploadedFile("checked.pdf", b"%PDF-1.4 annotated", content_type="application/pdf")
        self.client.force_login(teacher)
        self.client.post(
            "/teacher/mains-review",
            {"submission_id": str(sub.id), "mentor_notes": "Good structure", "checked_pdf": pdf_file},
        )
        sub.refresh_from_db()
        self.assertTrue(bool(sub.checked_pdf))

        self.client.force_login(self.student)
        dl = self.client.get(f"/student/mains/{sub.id}/checked-pdf")
        self.assertEqual(dl.status_code, 200)

        # Go Live notifies enrolled students
        Enrollment.objects.create(user=self.student, course=self.course, batch=self.batch, status="Active")
        sess = ClassSession.objects.create(
            batch=self.batch,
            faculty=fac,
            title="GS2 Live",
            subject="Polity",
            session_date=timezone.localdate(),
            start_time="10:00:00",
            end_time="12:00:00",
        )
        self.client.force_login(teacher)
        self.client.post(
            "/teacher/go-live",
            {"session_id": str(sess.id), "live_url": "https://vimeo.com/99887766"},
        )
        self.assertTrue(Notification.objects.filter(user=self.student, title__icontains="GS2 Live").exists())

    def test_teacher_current_affairs_single_bulk_and_docx_publish(self):
        teacher = User.objects.create_user(username="ca_teacher", password="Password123!")
        faculty_group, _ = Group.objects.get_or_create(name="Faculty")
        teacher.groups.add(faculty_group)
        UserProfile.objects.create(user=teacher, role="faculty", email_verified=True)

        # Student cannot access teacher current affairs deck
        self.client.force_login(self.student)
        self.assertEqual(self.client.get("/teacher/current-affairs").status_code, 403)

        self.client.force_login(teacher)
        # Single publish
        resp_single = self.client.post(
            "/teacher/current-affairs",
            {
                "action": "publish_single",
                "title": "Single CA Test",
                "category": "Polity",
                "summary": "Short summary",
                "content": "Detailed note",
            },
        )
        self.assertEqual(resp_single.status_code, 302)
        self.assertTrue(CurrentAffairsArticle.objects.filter(title="Single CA Test").exists())

        # Bulk paste publish
        bulk_ca = (
            "| Title | Bulk CA One |\n"
            "| Category | Economy |\n"
            "| Summary | Summary One |\n"
            "| Content | Content One |\n"
            "| Title | Bulk CA Two |\n"
            "| Category | IR |\n"
            "| Summary | Summary Two |\n"
            "| Content | Content Two |\n"
        )
        resp_bulk = self.client.post(
            "/teacher/current-affairs",
            {"action": "bulk_upload", "bulk_text": bulk_ca},
        )
        self.assertEqual(resp_bulk.status_code, 302)
        self.assertTrue(CurrentAffairsArticle.objects.filter(title="Bulk CA One").exists())
        self.assertTrue(CurrentAffairsArticle.objects.filter(title="Bulk CA Two").exists())

        # .docx Word table publish
        doc_xml = (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:tbl>'
            '<w:tr><w:tc><w:p><w:r><w:t>Title</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Word CA Article</w:t></w:r></w:p></w:tc></w:tr>'
            '<w:tr><w:tc><w:p><w:r><w:t>Category</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Science</w:t></w:r></w:p></w:tc></w:tr>'
            '<w:tr><w:tc><w:p><w:r><w:t>Summary</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Word summary text.</w:t></w:r></w:p></w:tc></w:tr>'
            '<w:tr><w:tc><w:p><w:r><w:t>Content</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Word full analysis.</w:t></w:r></w:p></w:tc></w:tr>'
            '</w:tbl></w:body></w:document>'
        )
        buf = BytesIO()
        with zipfile.ZipFile(buf, "w") as zf:
            zf.writestr("word/document.xml", doc_xml)
        docx_file = SimpleUploadedFile(
            "ca_articles.docx",
            buf.getvalue(),
            content_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        )
        resp_docx = self.client.post(
            "/teacher/current-affairs",
            {"action": "bulk_upload", "bulk_file": docx_file},
        )
        self.assertEqual(resp_docx.status_code, 302)
        self.assertTrue(CurrentAffairsArticle.objects.filter(title="Word CA Article", category="Science").exists())

    def test_teacher_current_affairs_single_and_bulk_upload(self):
        teacher = User.objects.create_user(username="ca_teacher", password="Password123!")
        faculty_group, _ = Group.objects.get_or_create(name="Faculty")
        teacher.groups.add(faculty_group)
        UserProfile.objects.create(user=teacher, role="faculty", email_verified=True)

        # Student cannot access teacher current affairs deck
        self.client.force_login(self.student)
        deny = self.client.get("/teacher/current-affairs")
        self.assertIn(deny.status_code, (302, 403))

        # Teacher publishes single + bulk pipe table + .docx
        self.client.force_login(teacher)
        r1 = self.client.post(
            "/teacher/current-affairs",
            {
                "action": "publish_single",
                "title": "Single CA Brief",
                "category": "Economy",
                "summary": "Short summary.",
                "content": "Detailed UPSC note.",
            },
        )
        self.assertEqual(r1.status_code, 302)
        self.assertTrue(CurrentAffairsArticle.objects.filter(title="Single CA Brief").exists())

        bulk_table = (
            "| Title | Bulk CA One |  |\n"
            "| Category | Polity |  |\n"
            "| Summary | First bulk summary |  |\n"
            "| Content | First bulk content |  |\n"
            "| Date | 2026-12-08 |  |\n"
            "| Title | Bulk CA Two |  |\n"
            "| Category | Environment |  |\n"
            "| Summary | Second bulk summary |  |\n"
        )
        r2 = self.client.post(
            "/teacher/current-affairs",
            {"action": "bulk_upload", "default_category": "GS", "bulk_text": bulk_table},
        )
        self.assertEqual(r2.status_code, 302)
        self.assertTrue(CurrentAffairsArticle.objects.filter(title="Bulk CA One", category="Polity").exists())
        self.assertTrue(CurrentAffairsArticle.objects.filter(title="Bulk CA Two", category="Environment").exists())

        # Also verify .docx table upload
        doc_xml = (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:tbl>'
            '<w:tr><w:tc><w:p><w:r><w:t>Title</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Word CA Brief</w:t></w:r></w:p></w:tc></w:tr>'
            '<w:tr><w:tc><w:p><w:r><w:t>Category</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Science</w:t></w:r></w:p></w:tc></w:tr>'
            '<w:tr><w:tc><w:p><w:r><w:t>Summary</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Word summary text</w:t></w:r></w:p></w:tc></w:tr>'
            '</w:tbl></w:body></w:document>'
        )
        buf = BytesIO()
        with zipfile.ZipFile(buf, "w") as zf:
            zf.writestr("word/document.xml", doc_xml)
        docx_file = SimpleUploadedFile(
            "ca_bulk.docx",
            buf.getvalue(),
            content_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        )
        r3 = self.client.post(
            "/teacher/current-affairs",
            {"action": "bulk_upload", "default_category": "GS", "bulk_file": docx_file},
        )
        self.assertEqual(r3.status_code, 302)
        self.assertTrue(CurrentAffairsArticle.objects.filter(title="Word CA Brief", category="Science").exists())

    def test_teacher_accounts_are_created_only_by_admin(self):
        registration_response = self.client.post(
            "/login",
            {
                "action": "register",
                "requested_role": "faculty",
                "full_name": "Pending Teacher",
                "username": "pend_teacher",
                "email": "pend_teacher@example.com",
                "password": "Password123!",
                "dpdpa_consent": "on",
            },
        )
        self.assertEqual(registration_response.status_code, 200)
        self.assertFalse(registration_response.wsgi_request.user.is_authenticated)
        self.assertFalse(User.objects.filter(username="pend_teacher").exists())

        account_data = {
            "action": "create_user",
            "username": "managed_teacher",
            "email": "managed_teacher@example.test",
            "first_name": "Managed Teacher",
            "role": "faculty",
            "password1": "Temporary!Teacher2027",
            "password2": "Temporary!Teacher2027",
        }
        self.client.force_login(self.student)
        forbidden = self.client.post("/manage/roles/update", account_data)
        self.assertEqual(forbidden.status_code, 403)
        self.assertFalse(User.objects.filter(username="managed_teacher").exists())

        self.client.force_login(self.admin)
        create_response = self.client.post(
            "/manage/roles/update",
            account_data,
        )
        self.assertEqual(create_response.status_code, 302)
        t_user = User.objects.get(username="managed_teacher")
        self.assertTrue(t_user.check_password("Temporary!Teacher2027"))
        self.assertNotEqual(t_user.password, "Temporary!Teacher2027")
        self.assertEqual(t_user.profile.role, "faculty")
        self.assertFalse(t_user.profile.email_verified)
        self.assertTrue(t_user.groups.filter(name="Faculty").exists())
        self.assertNotIn("Temporary!Teacher2027", create_response.content.decode())

    def test_batch_click_opens_public_detail_and_can_enroll_with_preselected_batch(self):
        detail_html = self.client.get(f"/courses/{self.course.slug}").content.decode()
        batch_url = f"/courses/{self.course.slug}/batches/{self.batch.id}"
        self.assertIn(batch_url, detail_html)
        batch_html = self.client.get(batch_url).content.decode()
        self.assertIn(self.batch.name, batch_html)
        self.assertIn(f"/courses/{self.course.slug}/enroll?batch_id={self.batch.id}", batch_html)

        self.client.force_login(self.student)
        enroll_html = self.client.get(f"/courses/{self.course.slug}/enroll?batch_id={self.batch.id}").content.decode()
        self.assertIn(f'<option value="{self.batch.id}" selected>', enroll_html)

    def test_admissions_whatsapp_referral_summary_and_course_card_coupon(self):
        from academy.models import AuditLog, Payment

        Coupon.objects.get_or_create(
            code="IAS2026",
            defaults={"discount_percent": 20, "max_discount": 10000, "is_active": True},
        )
        cache.clear()

        courses_html = self.client.get("/courses").content.decode()
        self.assertIn("Use IAS2026", courses_html)

        booking = DemoBooking.objects.create(
            full_name="Priya Verma",
            phone="9876543210",
            course=self.course,
            preferred_mode="Online",
            status="New",
        )
        enr = Enrollment.objects.create(user=self.student, course=self.course, batch=self.batch, status="Active")
        Payment.objects.create(
            enrollment=enr,
            razorpay_order_id="order_ref_001",
            amount=40000,
            coupon_code="IAS2026",
            referral_code="MENTOR10",
            status="Paid",
            invoice_number="NXTIAS-REF-001",
        )

        self.client.force_login(self.admin)
        leads_html = self.client.get("/manage/demo-bookings").content.decode()
        self.assertIn("https://wa.me/919876543210?text=", leads_html)

        self.client.post("/manage/demo-bookings", {"booking_id": str(booking.id), "status": "Called"})
        self.assertTrue(
            AuditLog.objects.filter(action="DEMO_BOOKING_STATUS_UPDATED", target_id=str(booking.id)).exists()
        )

        dash_html = self.client.get("/manage/dashboard").content.decode()
        self.assertIn("MENTOR10", dash_html)
        self.assertIn("IAS2026", dash_html)

    def test_bulk_attendance_and_mistake_bank_revised_toggle(self):
        from academy.models import Attendance

        Enrollment.objects.create(user=self.student, course=self.course, batch=self.batch, status="Active")
        teacher = User.objects.create_user(username="bulk_t", password="Password123!")
        faculty_group, _ = Group.objects.get_or_create(name="Faculty")
        teacher.groups.add(faculty_group)
        fac = Faculty.objects.create(user=teacher, name="Prof. Bulk", designation="Mentor", subjects="Polity")
        sess = ClassSession.objects.create(
            batch=self.batch,
            faculty=fac,
            title="Bulk Att Session",
            subject="Polity",
            session_date=timezone.localdate(),
            start_time="10:00:00",
            end_time="12:00:00",
        )

        self.client.force_login(teacher)
        self.client.post("/teacher/attendance", {"action": "mark_all_present", "session_id": str(sess.id)})
        self.assertTrue(Attendance.objects.filter(session=sess, user=self.student, status="Present").exists())

        # Mistake Bank revised toggle & filter
        q = PrelimsQuestion.objects.create(
            subject="History",
            topic="Modern",
            question="1857 revolt question?",
            options_json=[{"key": "A", "text": "Yes"}, {"key": "B", "text": "No"}],
            correct_answer="A",
        )
        t = Test.objects.create(title="History Mock", subject="History", duration_minutes=15, is_published=True)
        att = TestAttempt.objects.create(user=self.student, test=t, score=-0.66, wrong_count=1)
        ans = TestAnswer.objects.create(attempt=att, question=q, selected_option="B", is_correct=False)

        self.client.force_login(self.student)
        self.client.post("/student/mistakes", {"question_id": str(q.id), "status_filter": "all"})
        ans.refresh_from_db()
        self.assertTrue(ans.revised)
        pending_html = self.client.get("/student/mistakes?status=pending").content.decode()
        self.assertNotIn("1857 revolt question?", pending_html)
        revised_html = self.client.get("/student/mistakes?status=revised").content.decode()
        self.assertIn("1857 revolt question?", revised_html)
