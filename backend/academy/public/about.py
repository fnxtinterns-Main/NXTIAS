"""Public About Us & Faculty page view."""

from django.shortcuts import render

from academy.models import Faculty
from academy.shared.common import base_context


def about_us(request):
    ctx = base_context(request)
    ctx.update({"mentors": Faculty.objects.all()})
    return render(request, "public/about.html", ctx)
