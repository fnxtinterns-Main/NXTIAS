"""Teacher Current Affairs publishing & bulk upload view."""

from datetime import date
import uuid
import xml.etree.ElementTree as ET
import zipfile

from django.contrib import messages
from django.db import transaction
from django.shortcuts import get_object_or_404, redirect, render
from django.utils.text import slugify
from django.views.decorators.http import require_http_methods

from academy.models import CurrentAffairsArticle
from academy.shared.common import base_context
from academy.shared.permissions import teacher_required
from academy.shared.security import log_audit, validate_uploaded_file
from academy.teacher.test_builder import extract_docx_table_text


def parse_bulk_ca_pipe_table(raw_text: str) -> tuple[list[dict], list[str]]:
    """Parse pipe-delimited Title/Category/Summary/Content blocks for Current Affairs."""
    articles: list[dict] = []
    errors: list[str] = []
    current: dict | None = None

    def _finalize(blk: dict, idx: int) -> None:
        title = (blk.get("title") or "").strip()
        summary = (blk.get("summary") or "").strip()
        content = (blk.get("content") or "").strip() or summary
        if not title:
            return
        if not summary and not content:
            errors.append(f"Article #{idx} skipped: summary or content is required.")
            return
        articles.append(
            {
                "title": title[:240],
                "category": (blk.get("category") or "General Studies").strip()[:100] or "General Studies",
                "summary": summary or content[:280],
                "content": content,
            }
        )

    idx = 0
    for line in (raw_text or "").splitlines():
        stripped = line.strip()
        if not stripped or "|" not in stripped:
            continue
        cells = [c.strip() for c in stripped.strip("|").split("|")]
        if not cells or all(set(c) <= {"-", ":", " "} for c in cells):
            continue
        label = cells[0].lower()
        val = cells[1] if len(cells) > 1 else ""

        if label == "title":
            if current is not None:
                _finalize(current, idx)
            idx += 1
            current = {"title": val, "category": "", "summary": "", "content": ""}
        elif current is not None:
            if label == "category" and val:
                current["category"] = val
            elif label == "summary" and val:
                current["summary"] = val
            elif label == "content" and val:
                current["content"] = (current["content"] + "\n" + val).strip() if current["content"] else val

    if current is not None:
        _finalize(current, idx)

    return articles, errors


@teacher_required
@require_http_methods(["GET", "POST"])
def teacher_current_affairs(request):
    if request.method == "POST":
        action = (request.POST.get("action") or "publish_single").strip()

        if action == "delete_article":
            art_id = (request.POST.get("article_id") or "").strip()
            if art_id.isdigit():
                art = get_object_or_404(CurrentAffairsArticle, id=int(art_id))
                art_title = art.title
                art.delete()
                log_audit(request, "TEACHER_CA_DELETED", "CurrentAffairsArticle", art_id, {"title": art_title})
                messages.success(request, f"Deleted Current Affairs '{art_title}'.")
            return redirect("teacher:current_affairs")

        if action == "bulk_upload":
            default_category = (request.POST.get("default_category") or "").strip() or "General Studies"
            raw_text = request.POST.get("bulk_text", "").strip()
            uploaded_file = request.FILES.get("bulk_file")
            if uploaded_file:
                ok, err = validate_uploaded_file(uploaded_file, {".docx", ".txt", ".md"}, max_mb=5)
                if not ok:
                    messages.error(request, err)
                    return redirect("teacher:current_affairs")
                if uploaded_file.name.lower().endswith(".docx"):
                    try:
                        raw_text = extract_docx_table_text(uploaded_file)
                    except (zipfile.BadZipFile, KeyError, ET.ParseError):
                        messages.error(request, "Invalid or corrupted .docx Word file.")
                        return redirect("teacher:current_affairs")
                else:
                    raw_text = uploaded_file.read().decode("utf-8", errors="replace")

            if not raw_text:
                messages.error(request, "Please upload a .docx/.txt/.md file or paste the Current Affairs table.")
                return redirect("teacher:current_affairs")

            parsed, parse_errors = parse_bulk_ca_pipe_table(raw_text)
            if not parsed:
                messages.error(request, parse_errors[0] if parse_errors else "No valid articles found in input.")
                return redirect("teacher:current_affairs")

            with transaction.atomic():
                for item in parsed:
                    cat = item["category"] if item["category"] != "General Studies" else default_category
                    CurrentAffairsArticle.objects.create(
                        slug=f"{slugify(item['title'])[:120] or 'ca'}-{uuid.uuid4().hex[:5]}",
                        title=item["title"],
                        category=cat,
                        summary=item["summary"],
                        content=item["content"],
                        published_date=date.today(),
                        is_published=True,
                    )
            log_audit(request, "TEACHER_CA_BULK_PUBLISHED", "CurrentAffairsArticle", str(len(parsed)))
            msg = f"Published {len(parsed)} Current Affairs article(s)!"
            if parse_errors:
                msg += f" ({len(parse_errors)} skipped)"
            messages.success(request, msg)
            return redirect("teacher:current_affairs")

        title = request.POST.get("title", "").strip()
        summary = request.POST.get("summary", "").strip()
        content = request.POST.get("content", "").strip() or summary
        category = (request.POST.get("category") or "").strip() or "General Studies"
        if title and summary:
            art = CurrentAffairsArticle.objects.create(
                slug=f"{slugify(title)[:120] or 'ca'}-{uuid.uuid4().hex[:5]}",
                title=title,
                category=category,
                summary=summary,
                content=content,
                published_date=date.today(),
                is_published=True,
            )
            log_audit(request, "TEACHER_CA_PUBLISHED", "CurrentAffairsArticle", art.id)
            messages.success(request, f"Current Affairs '{title}' published!")
        else:
            messages.error(request, "Title and Summary are required.")
        return redirect("teacher:current_affairs")

    ctx = base_context(request)
    ctx.update({"articles": CurrentAffairsArticle.objects.order_by("-published_date", "-id")[:20]})
    return render(request, "teacher/current_affairs.html", ctx)
