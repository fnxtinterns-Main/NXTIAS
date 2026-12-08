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
                "heading": _("1. Individual License"),
                "body": _(
                    "All live streams, recorded lectures, CBT tests, and downloadable PDF notes on NXT IAS are licensed "
                    "strictly for personal, non-commercial UPSC CSE preparation by the enrolled student."
                ),
            },
            {
                "heading": _("2. Prohibited Conduct"),
                "body": _(
                    "Account sharing, screen recording, redistribution of paid notes, or automated scraping of tests "
                    "may result in immediate account suspension without refund."
                ),
            },
            {
                "heading": _("3. Academic Disclaimers"),
                "body": _(
                    "AI-assisted Mains feedback is a study aid and should be verified alongside standard textbooks and "
                    "assigned faculty mentor reviews."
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
