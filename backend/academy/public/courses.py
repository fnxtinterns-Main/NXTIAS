"""Public Course Catalogue view with HTMX filtering and pagination."""

from django.core.paginator import Paginator
from django.db.models import Prefetch, Q
from django.http import Http404
from django.shortcuts import get_object_or_404, render

from academy.models import Batch, Course
from academy.shared.common import base_context
from academy.student.dashboard import _serve_protected_media


def course_poster(request, slug: str):
    """Serve public course poster via FileResponse (DEBUG) or Nginx X-Accel-Redirect (prod)."""
    course = get_object_or_404(Course, slug=slug, is_published=True)
    if not course.poster:
        raise Http404("Course poster not found.")
    return _serve_protected_media(course.poster, as_attachment=False)


def course_list(request):
    ctx = base_context(request)
    qs = Course.objects.filter(is_published=True).prefetch_related(
        Prefetch("batches", queryset=Batch.objects.filter(is_active=True).order_by("start_date")),
        "faculty",
    )

    stage = request.GET.get("stage", "").strip()
    mode = request.GET.get("mode", "").strip()
    medium = request.GET.get("medium", "").strip()
    search = request.GET.get("q", "").strip()
    sort = request.GET.get("sort", "featured").strip()

    if stage:
        qs = qs.filter(stage=stage)
    if mode:
        qs = qs.filter(mode=mode)
    if medium:
        qs = qs.filter(medium=medium)
    if search:
        qs = qs.filter(Q(title__icontains=search) | Q(description__icontains=search) | Q(stage__icontains=search))

    if sort == "fee_asc":
        qs = qs.order_by("fee")
    elif sort == "fee_desc":
        qs = qs.order_by("-fee")
    else:
        qs = qs.order_by("-is_featured", "id")

    paginator = Paginator(qs, 6)
    page_obj = paginator.get_page(request.GET.get("page", 1))

    ctx.update(
        {
            "page_obj": page_obj,
            "selected_stage": stage,
            "selected_mode": mode,
            "selected_medium": medium,
            "search_query": search,
            "selected_sort": sort,
            "stages": ["Foundation", "Prelims", "Mains", "Optional", "Interview"],
            "modes": ["Online", "Classroom"],
            "mediums": ["English", "Hindi"],
        }
    )

    if request.headers.get("HX-Request") == "true":
        return render(request, "partials/course_grid.html", ctx)
    return render(request, "public/courses.html", ctx)
