"""Admin Current Affairs publishing CMS view."""

from datetime import date
import uuid

from django.contrib import messages
from django.shortcuts import redirect, render
from django.utils.text import slugify
from django.views.decorators.http import require_http_methods

from academy.models import CurrentAffairsArticle
from academy.shared.common import base_context
from academy.shared.permissions import admin_required
from academy.shared.security import log_audit


@admin_required
@require_http_methods(["GET", "POST"])
def publish_article(request):
    if request.method == "POST":
        title = request.POST.get("title", "").strip()
        if title:
            art = CurrentAffairsArticle.objects.create(
                slug=f"{slugify(title)[:120]}-{uuid.uuid4().hex[:4]}",
                title=title,
                category=request.POST.get("category", "Indian Polity"),
                summary=request.POST.get("summary", "").strip(),
                content=request.POST.get("content", "").strip() or request.POST.get("summary", "").strip(),
                published_date=date.today(),
                is_published=True,
            )
            log_audit(request, "ARTICLE_PUBLISHED", "CurrentAffairsArticle", art.id)
            messages.success(request, f"Current Affairs '{title}' published!")
        return redirect("manage:publish_article")

    ctx = base_context(request)
    ctx.update({"articles": CurrentAffairsArticle.objects.order_by("-published_date")[:15]})
    return render(request, "admin_panel/current_affairs_cms.html", ctx)
