"""Admin consented student testimonials management view."""

from django.contrib import messages
from django.shortcuts import get_object_or_404, redirect, render
from django.views.decorators.http import require_http_methods

from academy.models import Testimonial
from academy.shared.common import base_context
from academy.shared.permissions import admin_required
from academy.shared.security import ALLOWED_IMAGE_EXTENSIONS, log_audit, validate_uploaded_file


@admin_required
@require_http_methods(["GET", "POST"])
def testimonials_view(request):
    if request.method == "POST":
        action = (request.POST.get("action") or "create_testimonial").strip()
        if action == "toggle_consent":
            t_id = (request.POST.get("testimonial_id") or "").strip()
            if t_id.isdigit():
                t = get_object_or_404(Testimonial, id=int(t_id))
                t.consent_confirmed = not t.consent_confirmed
                t.save(update_fields=["consent_confirmed"])
                log_audit(request, "TESTIMONIAL_CONSENT_TOGGLED", "Testimonial", t.id)
                messages.success(request, f"Updated visibility for {t.name}.")
            return redirect("manage:testimonials")

        if action == "delete_testimonial":
            t_id = (request.POST.get("testimonial_id") or "").strip()
            if t_id.isdigit():
                t = get_object_or_404(Testimonial, id=int(t_id))
                t.delete()
                log_audit(request, "TESTIMONIAL_DELETED", "Testimonial", t_id)
                messages.success(request, "Testimonial deleted.")
            return redirect("manage:testimonials")

        name = request.POST.get("name", "").strip()
        course = request.POST.get("course", "").strip()
        quote = request.POST.get("quote", "").strip()
        if name and course and quote:
            photo = request.FILES.get("photo")
            if photo:
                ok, err = validate_uploaded_file(photo, ALLOWED_IMAGE_EXTENSIONS, max_mb=20)
                if not ok:
                    messages.error(request, err)
                    return redirect("manage:testimonials")
            t = Testimonial.objects.create(
                name=name[:120],
                course=course[:160],
                quote=quote,
                photo=photo,
                consent_confirmed=request.POST.get("consent_confirmed") == "on",
            )
            log_audit(request, "TESTIMONIAL_CREATED", "Testimonial", t.id)
            messages.success(request, f"Testimonial for '{name}' saved!")
        else:
            messages.error(request, "Name, Course, and Quote are required.")
        return redirect("manage:testimonials")

    ctx = base_context(request)
    ctx.update({"testimonials": Testimonial.objects.order_by("-created_at")})
    return render(request, "admin_panel/testimonials.html", ctx)
