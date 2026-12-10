"""Public Legal & Compliance pages (DPDPA 2023, Terms, Refund Policy, Grievance)."""

from django.shortcuts import render
from django.utils.translation import gettext as _

from academy.shared.common import base_context


def _render_legal(request, title: str, heading: str, sections: list[dict[str, str]]):
    ctx = base_context(request)
    ctx.update({"legal_title": title, "legal_heading": heading, "legal_sections": sections})
    return render(request, "public/legal.html", ctx)


def privacy_policy(request):
    return _render_legal(
        request,
        _("Privacy Policy (DPDPA 2023)"),
        _("Privacy Policy — Futurenxt Edutech Pvt. Ltd."),
        [
            {
                "heading": _("1. Data We Collect"),
                "body": _(
                    "We collect account identity details (name, username, email, phone), UPSC preparation preferences "
                    "(medium, target year, optional subject), enrollment and GST billing records, CBT test responses, "
                    "and Mains answer submissions."
                ),
            },
            {
                "heading": _("2. Purposes of Processing"),
                "body": _(
                    "Your data is used strictly to deliver live/recorded classes, evaluate Prelims and Mains tests, "
                    "issue GST tax invoices, resolve academic doubts, and comply with statutory tax and DPDPA 2023 obligations."
                ),
            },
            {
                "heading": _("3. Sub-Processors & Third-Party Services"),
                "body": _(
                    "We rely on Razorpay for payment checkout and refunds, Google Gemini for optional AI rubric evaluation "
                    "of submitted answers, transactional email/SMS providers for account verification and alerts, and cloud/VPS hosting."
                ),
            },
            {
                "heading": _("4. Data Retention & Cookies"),
                "body": _(
                    "Essential session, CSRF, and language preference cookies are used for site security and navigation. "
                    "Active academic records are retained during your enrollment; GST tax invoices are retained as required by Indian tax law."
                ),
            },
            {
                "heading": _("5. Your Rights Under DPDPA 2023"),
                "body": _(
                    "You may access, correct, or request erasure (Section 12) of your personal data from your Student Profile "
                    "or by contacting our Grievance Officer (72-hour SLA)."
                ),
            },
        ],
    )


def terms_of_use(request):
    return _render_legal(
        request,
        _("Terms of Use"),
        _("Terms & Conditions of Enrollment"),
        [
            {
                "heading": _("1. Agreement and Enrollment"),
                "body": _(
                    "By creating an account, enrolling in a course, or using the NXT IAS platform, you agree to these "
                    "Terms. Course access is for the student named at enrollment and is subject to the course details "
                    "shown at checkout."
                ),
            },
            {
                "heading": _("2. Account Information and Security"),
                "body": _(
                    "You must provide accurate, current registration information and keep your login credentials "
                    "confidential. You are responsible for activity through your account. Notify NXT IAS promptly if "
                    "you suspect unauthorized access."
                ),
            },
            {
                "heading": _("3. Individual License"),
                "body": _(
                    "Live streams, recorded lectures, CBT tests, downloadable PDF notes, and other course materials "
                    "are licensed to you on a limited, non-transferable basis for personal, non-commercial UPSC CSE "
                    "preparation. Access is limited to the course and access period stated at enrollment. You do not "
                    "acquire ownership of these materials."
                ),
            },
            {
                "heading": _("4. Prohibited Conduct"),
                "body": _(
                    "You must not share or transfer your account; record, copy, sell, publish, or redistribute paid "
                    "content; share test questions or answer keys; scrape or automate access to the platform; bypass "
                    "access controls; or interfere with platform security or other students' use."
                ),
            },
            {
                "heading": _("5. Fees, Payments, and Taxes"),
                "body": _(
                    "Course fees, applicable taxes, and payment terms are displayed during checkout. Enrollment is "
                    "confirmed after successful payment and any required verification. Applicable taxes will be "
                    "shown on your payment details or tax invoice."
                ),
            },
            {
                "heading": _("6. Classes and Course Changes"),
                "body": _(
                    "Class schedules, instructors, course content, and delivery formats may change when reasonably "
                    "necessary. NXT IAS will make reasonable efforts to notify enrolled students of material changes "
                    "through the platform or their registered contact details."
                ),
            },
            {
                "heading": _("7. Cancellations and Refunds"),
                "body": _(
                    "Cancellation, refund, and batch-transfer requests are handled under the Refund & Cancellation "
                    "Policy published on NXT IAS. Please review that policy before enrolling. Nothing in these Terms "
                    "limits rights that cannot be excluded under applicable law."
                ),
            },
            {
                "heading": _("8. Student Conduct"),
                "body": _(
                    "Students must interact respectfully with faculty, staff, and other students. Harassment, threats, "
                    "impersonation, disruption of classes, or misuse of platform communications may lead to "
                    "moderation or access restrictions."
                ),
            },
            {
                "heading": _("9. Academic Disclaimers"),
                "body": _(
                    "AI-assisted Mains feedback is a study aid, not an official UPSC evaluation or a guarantee of "
                    "marks. Automated feedback may be incomplete or inaccurate and should be verified using standard "
                    "textbooks and assigned faculty mentor reviews. NXT IAS does not guarantee examination results, "
                    "selection, or any particular academic outcome."
                ),
            },
            {
                "heading": _("10. Platform Availability"),
                "body": _(
                    "NXT IAS aims to keep its platform and course materials available but cannot guarantee "
                    "uninterrupted access. Maintenance, technical issues, network failures, or events outside our "
                    "reasonable control may temporarily affect services. Contact our support team if you experience "
                    "an access issue."
                ),
            },
            {
                "heading": _("11. Privacy and Communications"),
                "body": _(
                    "Personal information is handled as described in the NXT IAS Privacy Policy. Keep your registered "
                    "contact details current so we can send enrollment, class, support, and service-related "
                    "communications."
                ),
            },
            {
                "heading": _("12. Suspension and Termination"),
                "body": _(
                    "NXT IAS may investigate suspected account sharing, unauthorized distribution, automated "
                    "scraping, non-payment, or other material breaches. Where reasonably practicable, we will notify "
                    "you and allow you to respond. Access may be restricted or suspended to protect students, course "
                    "materials, or platform security. Refunds, if any, remain subject to the published policy and "
                    "applicable law."
                ),
            },
            {
                "heading": _("13. Limitation of Responsibility"),
                "body": _(
                    "To the extent permitted by applicable law, NXT IAS is not responsible for indirect or "
                    "consequential losses arising from temporary platform unavailability, reliance on study "
                    "materials, or examination outcomes. These Terms do not exclude liability that cannot legally "
                    "be excluded or limited."
                ),
            },
            {
                "heading": _("14. Changes to These Terms"),
                "body": _(
                    "NXT IAS may update these Terms from time to time by publishing a revised version on the "
                    "platform. We will make reasonable efforts to notify enrolled students of material changes. "
                    "Continued use after an update takes effect constitutes acceptance where permitted by law."
                ),
            },
            {
                "heading": _("15. Governing Law and Contact"),
                "body": _(
                    "These Terms are governed by the laws of India, subject to applicable law. Disputes may be "
                    "brought before courts or authorities with jurisdiction. For questions or complaints, contact "
                    "the NXT IAS Grievance Officer using the contact details provided on this page."
                ),
            },
        ],
    )


def refund_policy(request):
    return _render_legal(
        request,
        _("Refund & Cancellation Policy"),
        _("Refund & Batch Transfer Policy"),
        [
            {
                "heading": _("1. Eligibility Window"),
                "body": _(
                    "Refund requests raised within 7 calendar days of enrollment (provided less than 15% of course "
                    "recordings/materials have been accessed) are eligible for review."
                ),
            },
            {
                "heading": _("2. Processing Timeline"),
                "body": _(
                    "Approved refunds are initiated back to the original Razorpay payment method and typically settle "
                    "within 5–7 working days depending on your bank."
                ),
            },
            {
                "heading": _("3. Waitlist & Batch Oversell"),
                "body": _(
                    "If a payment completes after a batch reaches capacity, your enrollment is placed on Waitlist and you "
                    "may choose an immediate batch transfer or a 100% refund."
                ),
            },
        ],
    )


def grievance_officer(request):
    return _render_legal(
        request,
        _("Grievance Redressal"),
        _("Grievance Officer (DPDPA 2023)"),
        [
            {
                "heading": _("1. Contact Details"),
                "body": _(
                    "For data privacy, billing, or academic grievances, write to grievance@nxtias.in or visit "
                    "Futurenxt Edutech Pvt. Ltd., Old Rajinder Nagar, New Delhi 110060."
                ),
            },
            {
                "heading": _("2. Resolution SLA"),
                "body": _(
                    "All grievances and DPDPA Section 12 erasure requests are acknowledged within 24 hours and resolved "
                    "within 48–72 business hours."
                ),
            },
        ],
    )
