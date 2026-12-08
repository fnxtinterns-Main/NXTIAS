"""Public Free UPSC Resources view."""

from django.shortcuts import render

from academy.models import CourseMaterial
from academy.shared.common import base_context


def free_resources(request):
    ctx = base_context(request)
    materials = CourseMaterial.objects.select_related("course").order_by("-created_at")[:12]
    ctx.update({"materials": materials})
    return render(request, "public/resources.html", ctx)
