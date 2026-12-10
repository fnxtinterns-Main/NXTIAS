"""Public detail page for an active batch of a published course."""

from django.shortcuts import get_object_or_404, render

from academy.models import Batch
from academy.shared.common import base_context


def batch_detail(request, slug: str, batch_id: int):
    batch = get_object_or_404(
        Batch.objects.select_related("course"),
        id=batch_id,
        course__slug=slug,
        course__is_published=True,
        is_active=True,
    )
    ctx = base_context(request)
    ctx.update({"course": batch.course, "batch": batch})
    return render(request, "public/batch_detail.html", ctx)
