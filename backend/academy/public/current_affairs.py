"""Public Current Affairs feed and student bookmark/revision views."""

import json

from django.conf import settings
from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.db.models import Q
from django.http import HttpResponseForbidden
from django.shortcuts import get_object_or_404, render
from django.views.decorators.http import require_POST

from academy.models import ArticleBookmark, CurrentAffairsArticle, Enrollment
from academy.shared.common import base_context, get_user_role, safe_referer_redirect


def _has_full_ca_access(user, user_role: str) -> bool:
    if not user or not user.is_authenticated:
        return False
    if user_role in {"teacher", "admin"}:
        return True
    return Enrollment.objects.filter(user=user, status="Active").exists()


def current_affairs(request):
    ctx = base_context(request)
    articles = CurrentAffairsArticle.objects.filter(is_published=True)
    category = request.GET.get("category", "").strip()
    search = request.GET.get("q", "").strip()
    only_bookmarked = request.GET.get("bookmarked", "") == "1"

    bookmarked_ids: set[int] = set()
    if request.user.is_authenticated:
        bookmarked_ids = set(
            ArticleBookmark.objects.filter(user=request.user).values_list("article_id", flat=True)
        )
        if only_bookmarked:
            articles = articles.filter(id__in=bookmarked_ids)

    if category:
        articles = articles.filter(category__iexact=category)
    if search:
        articles = articles.filter(Q(title__icontains=search) | Q(summary__icontains=search))
    categories = (
        CurrentAffairsArticle.objects.filter(is_published=True)
        .values_list("category", flat=True)
        .distinct()
        .order_by("category")
    )

    full_access = _has_full_ca_access(request.user, ctx.get("user_role", "anonymous"))
    free_ids = set(
        CurrentAffairsArticle.objects.filter(is_published=True).values_list("id", flat=True)[:2]
    )
    visible_articles = list(articles[:20])
    for art in visible_articles:
        art.is_locked = not full_access and (art.id not in free_ids)
        if art.is_locked:
            art.content = ""

    ctx.update(
        {
            "articles": visible_articles,
            "categories": categories,
            "selected_category": category,
            "search_query": search,
            "bookmarked_ids": bookmarked_ids,
            "only_bookmarked": only_bookmarked,
            "has_full_ca_access": full_access,
        }
    )
    return render(request, "public/current_affairs.html", ctx)


def current_affairs_detail(request, slug: str):
    ctx = base_context(request)
    article = get_object_or_404(CurrentAffairsArticle, slug=slug, is_published=True)
    full_access = _has_full_ca_access(request.user, ctx.get("user_role", "anonymous"))
    free_ids = set(
        CurrentAffairsArticle.objects.filter(is_published=True).values_list("id", flat=True)[:2]
    )
    article.is_locked = not full_access and article.id not in free_ids
    seo_description = (
        article.summary
        if not article.is_locked
        else "Enroll in an NXT IAS course to access the full Current Affairs analysis."
    )

    schema_json = json.dumps(
        {
            "@context": "https://schema.org",
            "@type": "BlogPosting",
            "headline": article.title,
            "description": seo_description,
            "datePublished": article.published_date.isoformat(),
            "dateModified": article.updated_at.isoformat(),
            "mainEntityOfPage": f"{settings.CANONICAL_SITE_URL}/current-affairs/{article.slug}",
            "publisher": {
                "@type": "Organization",
                "name": "NXT IAS Academy",
                "url": settings.CANONICAL_SITE_URL,
            },
        }
    ).replace("</", "<\\/")
    ctx.update({"article": article, "schema_json": schema_json, "seo_description": seo_description})
    return render(request, "public/current_affairs_detail.html", ctx)


@login_required(login_url="/login")
@require_POST
def toggle_bookmark(request, article_id: int):
    article = get_object_or_404(CurrentAffairsArticle, id=article_id, is_published=True)
    free_ids = set(CurrentAffairsArticle.objects.filter(is_published=True).values_list("id", flat=True)[:2])
    if not _has_full_ca_access(request.user, get_user_role(request.user)) and article.id not in free_ids:
        return HttpResponseForbidden("Active course enrollment is required to bookmark locked Current Affairs.")
    existing = ArticleBookmark.objects.filter(user=request.user, article=article)
    if existing.exists():
        existing.delete()
        messages.info(request, "Removed from your Current Affairs revision bookmarks.")
    else:
        ArticleBookmark.objects.create(user=request.user, article=article)
        messages.success(request, "Saved to your Current Affairs revision bookmarks.")
    return safe_referer_redirect(request, "/current-affairs")
