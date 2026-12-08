"""Admin demo booking management view."""

from django.contrib import messages
from django.shortcuts import get_object_or_404, redirect, render

from academy.models import DemoBooking
from academy.shared.common import base_context
from academy.shared.permissions import admin_required
from academy.shared.security import log_audit


@admin_required
def demo_bookings_view(request):
    ctx = base_context(request)
    if request.method == "POST":
        booking_id = request.POST.get("booking_id", "").strip()
        new_status = request.POST.get("status", "").strip()
        if booking_id.isdigit() and new_status in {"New", "Called", "Enrolled"}:
            booking = get_object_or_404(DemoBooking, id=int(booking_id))
            old_status = booking.status
            booking.status = new_status
            booking.save(update_fields=["status"])
            log_audit(
                request.user,
                "DEMO_BOOKING_STATUS_UPDATED",
                "DemoBooking",
                str(booking.id),
                f"{old_status} -> {new_status}",
            )
            messages.success(request, f"Updated {booking.full_name} to {new_status}.")
        return redirect("manage:demo_bookings")

    status_filter = request.GET.get("status", "").strip()
    bookings = DemoBooking.objects.select_related("course").all()
    if status_filter in {"New", "Called", "Enrolled"}:
        bookings = bookings.filter(status=status_filter)

    ctx.update(
        {
            "bookings": bookings[:100],
            "status_filter": status_filter,
        }
    )
    return render(request, "admin_panel/demo_bookings.html", ctx)
