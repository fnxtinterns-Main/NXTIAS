"""GST Tax Invoice PDF generation service using ReportLab and design tokens."""

from io import BytesIO
from pathlib import Path
import re

from django.conf import settings
from django.utils import timezone
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.pdfgen import canvas

from academy.models import Payment


def _load_css_tokens() -> dict[str, str]:
    tokens_path = Path(
        getattr(
            settings,
            "THEME_CSS_PATH",
            Path(settings.FRONTEND_DIR) / "static" / "css" / "tokens.css",
        )
    )
    if not tokens_path.exists():
        raise RuntimeError(f"Theme token file not found: {tokens_path}")

    tokens: dict[str, str] = {}
    text = tokens_path.read_text(encoding="utf-8")
    for name, val in re.findall(r"--([a-z0-9-]+):\s*(#[0-9A-Fa-f]{6})\b", text):
        tokens[name] = val

    required = (
        "color-secondary",
        "color-accent",
        "color-background",
        "color-highlight",
        "color-text",
    )
    missing = [key for key in required if key not in tokens]
    if missing:
        raise RuntimeError(f"Missing required theme tokens in {tokens_path}: {', '.join(missing)}")
    return tokens


def generate_invoice_pdf(payment: Payment) -> bytes:
    """Generate a Midnight Slate, White & Gold branded GST Tax Invoice PDF using ReportLab."""
    tok = _load_css_tokens()
    # Print PDF uses white A4 paper with Royal Dark header + Antique Gold accent from tokens.css
    c_secondary = colors.HexColor(tok["color-secondary"])
    c_accent = colors.HexColor(tok["color-accent"])
    c_bg = colors.white
    c_highlight = colors.HexColor(tok["color-secondary"])
    c_text = colors.HexColor("#262626")

    buffer = BytesIO()
    p = canvas.Canvas(buffer, pagesize=A4)
    width, height = A4

    # Header bar (Midnight Slate)
    p.setFillColor(c_secondary)
    p.rect(0, height - 38 * mm, width, 38 * mm, fill=1, stroke=0)

    p.setFillColor(c_accent)
    p.setFont("Helvetica-Bold", 20)
    p.drawString(20 * mm, height - 17 * mm, "NXT IAS ACADEMY")
    p.setFillColor(c_bg)
    p.setFont("Helvetica", 9.5)
    p.drawString(20 * mm, height - 24 * mm, "Futurenxt Edutech Pvt. Ltd. | Learn • Lead • Serve")
    p.setFont("Helvetica", 8.5)
    p.drawString(
        20 * mm,
        height - 30 * mm,
        f"GSTIN: {getattr(settings, 'COMPANY_GSTIN', '') or '<set in .env>'}  |  {getattr(settings, 'COMPANY_ADDRESS', '') or '<set in .env>'}",
    )

    # Invoice metadata
    p.setFillColor(c_highlight)
    p.setFont("Helvetica-Bold", 13)
    p.drawString(20 * mm, height - 52 * mm, "TAX INVOICE (SAC 999293 — Educational Services)")

    p.setFillColor(c_text)
    p.setFont("Helvetica", 10)
    y = height - 63 * mm
    lines = [
        f"Invoice Number: {payment.invoice_number}",
        f"Payment Date: {timezone.localtime(payment.created_at).strftime('%d %b %Y, %I:%M %p IST')}",
        f"Student: {payment.enrollment.user.get_full_name() or payment.enrollment.user.username}",
        f"Email: {payment.enrollment.user.email or 'N/A'}",
        f"Razorpay Order ID: {payment.razorpay_order_id}",
        f"Razorpay Payment ID: {payment.razorpay_payment_id}",
        f"Status: {payment.status}",
    ]
    for line in lines:
        p.drawString(20 * mm, y, line)
        y -= 6 * mm

    # Line items & GST split box (White + Gold border)
    y -= 6 * mm
    p.setStrokeColor(c_accent)
    p.setFillColor(c_bg)
    p.rect(20 * mm, y - 46 * mm, width - 40 * mm, 46 * mm, fill=1, stroke=1)

    taxable_value = round(payment.amount / 1.18, 2)
    cgst = round(taxable_value * 0.09, 2)
    sgst = round(payment.amount - taxable_value - cgst, 2)

    p.setFillColor(c_highlight)
    p.setFont("Helvetica-Bold", 11)
    p.drawString(25 * mm, y - 10 * mm, f"Course: {payment.enrollment.course.title} (SAC: 999293)")
    p.setFillColor(c_text)
    p.setFont("Helvetica", 9.5)
    p.drawString(25 * mm, y - 17 * mm, f"Batch: {payment.enrollment.batch.name} ({payment.enrollment.batch.mode})")
    p.drawString(
        25 * mm,
        y - 24 * mm,
        f"Course Fee: INR {payment.enrollment.course.fee:,}  |  Discount ({payment.coupon_code or 'None'}): -INR {payment.discount_amount:,}",
    )
    p.drawString(
        25 * mm,
        y - 31 * mm,
        f"Taxable Value: INR {taxable_value:,.2f}  |  CGST (9%): INR {cgst:,.2f}  |  SGST (9%): INR {sgst:,.2f}",
    )
    p.setFont("Helvetica-Bold", 12)
    p.setFillColor(c_highlight)
    p.drawString(25 * mm, y - 40 * mm, f"Total Paid (Incl. 18% GST): INR {payment.amount:,}")

    # Footer
    p.setFillColor(c_text)
    p.setFont("Helvetica", 8.5)
    p.drawString(
        20 * mm,
        18 * mm,
        "DPDPA 2023 Compliant | Grievance Officer: grievance@nxtias.in | System-generated tax invoice.",
    )

    p.showPage()
    p.save()
    return buffer.getvalue()
