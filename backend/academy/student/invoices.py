"""Student invoices list and GST Tax Invoice PDF download view (owner or admin)."""

from django.http import HttpResponse, HttpResponseForbidden
from django.shortcuts import get_object_or_404, render

from academy.models import Payment
from academy.shared.common import base_context
from academy.shared.permissions import student_required
from academy.shared.services import generate_invoice_pdf


@student_required
def invoices_list(request):
    ctx = base_context(request)
    payments = (
        Payment.objects.filter(enrollment__user=request.user)
        .select_related("enrollment__course", "enrollment__batch")
        .order_by("-created_at")
    )
    ctx.update({"payments": payments})
    return render(request, "student/invoices.html", ctx)


@student_required
def download_invoice_pdf(request, payment_id: int):
    payment = get_object_or_404(
        Payment.objects.select_related("enrollment__course", "enrollment__batch", "enrollment__user"),
        id=payment_id,
    )
    if payment.enrollment.user_id != request.user.id and not request.user.is_staff:
        return HttpResponseForbidden("You do not have permission to access this invoice.")
    pdf_bytes = generate_invoice_pdf(payment)
    response = HttpResponse(pdf_bytes, content_type="application/pdf")
    response["Content-Disposition"] = f'attachment; filename="{payment.invoice_number}.pdf"'
    return response
