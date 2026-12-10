"""Admin batch creation & list view."""

from datetime import date

from django.contrib import messages
from django.shortcuts import get_object_or_404, redirect, render
from django.views.decorators.http import require_http_methods

from academy.models import Batch, Course
from academy.shared.common import base_context
from academy.shared.permissions import admin_required
from academy.shared.security import log_audit


@admin_required
@require_http_methods(["GET", "POST"])
def create_batch(request):
    if request.method == "POST":
        action = (request.POST.get("action") or "create_batch").strip()
        if action == "edit_batch":
            batch_id = (request.POST.get("batch_id") or "").strip()
            if batch_id.isdigit():
                batch = get_object_or_404(Batch, id=int(batch_id))
                batch.name = (request.POST.get("name") or batch.name).strip()
                if request.POST.get("start_date"):
                    batch.start_date = request.POST.get("start_date")
                batch.timing = (request.POST.get("timing") or batch.timing).strip()
                batch.mode = request.POST.get("mode", batch.mode)
                try:
                    seats_total = int(request.POST.get("seats_total", batch.seats_total) or batch.seats_total)
                    if 1 <= seats_total <= 5000:
                        batch.seats_total = seats_total
                except (TypeError, ValueError):
                    pass
                batch.is_active = request.POST.get(
                    "is_active", "on" if batch.is_active else "off"
                ) == "on"
                batch.save()
                log_audit(request, "BATCH_UPDATED", "Batch", batch.id)
                messages.success(request, f"Batch '{batch.name}' updated!")
            return redirect("manage:create_batch")

        course_id = request.POST.get("course_id")
        name = request.POST.get("name", "").strip()
        if course_id and name:
            try:
                seats_total = int(request.POST.get("seats_total", 120) or 120)
            except (TypeError, ValueError):
                messages.error(request, "Total seats must be a valid whole number.")
                return redirect("manage:create_batch")
            if seats_total < 1 or seats_total > 5000:
                messages.error(request, "Total seats must be between 1 and 5000.")
                return redirect("manage:create_batch")
            batch = Batch.objects.create(
                course_id=course_id,
                name=name,
                start_date=request.POST.get("start_date") or date.today(),
                timing=request.POST.get("timing", "08:00 AM - 10:30 AM IST"),
                mode=request.POST.get("mode", "Online"),
                seats_total=seats_total,
                is_active=request.POST.get("is_active", "on") == "on",
            )
            log_audit(request, "BATCH_CREATED", "Batch", batch.id)
            messages.success(request, f"Batch '{name}' created!")
        return redirect("manage:create_batch")

    ctx = base_context(request)
    ctx.update({"courses": Course.objects.all(), "batches": Batch.objects.select_related("course").all()})
    return render(request, "admin_panel/batches.html", ctx)
