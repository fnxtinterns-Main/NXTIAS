"""Teacher CBT test builder view (scoped to tests created by this teacher)."""

import xml.etree.ElementTree as ET
import zipfile

from django.contrib import messages
from django.db import transaction
from django.http import HttpResponseForbidden
from django.shortcuts import get_object_or_404, redirect, render
from django.views.decorators.http import require_http_methods

from academy.models import PrelimsQuestion, Test, TestQuestion
from academy.shared.common import base_context, get_user_role
from academy.shared.permissions import teacher_required
from academy.shared.security import validate_uploaded_file

_W_NS = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"


def extract_docx_table_text(uploaded_file) -> str:
    """Extract Word table rows (and pipe-delimited paragraphs) from a .docx file."""
    uploaded_file.seek(0)
    lines: list[str] = []
    with zipfile.ZipFile(uploaded_file) as zf:
        xml_bytes = zf.read("word/document.xml")
    root = ET.fromstring(xml_bytes)

    # Extract rows from Word tables (<w:tbl> -> <w:tr> -> <w:tc>)
    for tr in root.iter(f"{_W_NS}tr"):
        cells: list[str] = []
        for tc in tr.findall(f"{_W_NS}tc"):
            text_parts = [t.text for t in tc.iter(f"{_W_NS}t") if t.text]
            cells.append("".join(text_parts).strip())
        if any(cells):
            lines.append("| " + " | ".join(cells) + " |")

    # Fallback: also include any standalone paragraphs containing pipe-delimited rows
    if not lines:
        for p in root.iter(f"{_W_NS}p"):
            text_parts = [t.text for t in p.iter(f"{_W_NS}t") if t.text]
            line = "".join(text_parts).strip()
            if "|" in line:
                lines.append(line)

    return "\n".join(lines)


def parse_bulk_pipe_questions(raw_text: str) -> tuple[list[dict], list[str]]:
    """Parse pipe-delimited Question/Type/Option/Solution/Marks blocks."""
    blocks: list[dict] = []
    errors: list[str] = []
    current: dict | None = None

    def _finalize(blk: dict, idx: int) -> None:
        q_text = (blk.get("question") or "").strip()
        opts = blk.get("options") or []
        correct = blk.get("correct")
        if not q_text:
            return
        if len(opts) < 2:
            errors.append(f"Question #{idx} skipped: at least 2 options required.")
            return
        if not correct:
            errors.append(f"Question #{idx} skipped: no option marked 'correct'.")
            return
        blocks.append(
            {
                "question": q_text,
                "type": blk.get("type") or "multiple_choice",
                "options": opts[:4],
                "correct_answer": correct,
                "solution": blk.get("solution") or "Faculty-authored question.",
                "marks": blk.get("marks") or "1",
            }
        )

    option_keys = ["A", "B", "C", "D"]
    q_counter = 0

    for line in (raw_text or "").splitlines():
        stripped = line.strip()
        if not stripped or "|" not in stripped:
            continue
        cells = [c.strip() for c in stripped.strip("|").split("|")]
        if not cells or all(set(c) <= {"-", ":", " "} for c in cells):
            continue
        label = cells[0].lower()
        val = cells[1] if len(cells) > 1 else ""
        flag = cells[2].lower() if len(cells) > 2 else ""

        if label == "question":
            if current is not None:
                _finalize(current, q_counter)
            q_counter += 1
            current = {"question": val, "type": "multiple_choice", "options": [], "correct": None, "solution": "", "marks": "1"}
        elif current is not None:
            if label == "type" and val:
                current["type"] = val.lower()
            elif label == "option" and val:
                idx = len(current["options"])
                if idx < 4:
                    key = option_keys[idx]
                    current["options"].append({"key": key, "text": val})
                    if flag == "correct":
                        current["correct"] = key
            elif label == "solution":
                current["solution"] = val
            elif label == "marks" and val:
                current["marks"] = val

    if current is not None:
        _finalize(current, q_counter)

    return blocks, errors


@teacher_required
@require_http_methods(["GET", "POST"])
def create_test(request):
    if request.method == "POST":
        action = request.POST.get("action", "create_test")
        if action == "add_question":
            test_id = request.POST.get("test_id")
            t_obj = get_object_or_404(Test, id=test_id)
            if t_obj.created_by_id != request.user.id and get_user_role(request.user) != "admin":
                return HttpResponseForbidden("You can only add questions to tests you created.")
            q_text = request.POST.get("question_text", "").strip()
            opt_a = request.POST.get("option_a", "").strip()
            opt_b = request.POST.get("option_b", "").strip()
            opt_c = request.POST.get("option_c", "").strip()
            opt_d = request.POST.get("option_d", "").strip()
            correct = request.POST.get("correct_answer", "A").strip().upper()
            if correct not in ("A", "B", "C", "D"):
                correct = "A"
            if q_text and opt_a and opt_b:
                pq = PrelimsQuestion.objects.create(
                    subject=request.POST.get("q_subject", t_obj.subject).strip() or t_obj.subject,
                    topic=request.POST.get("topic", "Practice MCQ").strip() or "Practice MCQ",
                    question=q_text,
                    options_json=[
                        {"key": "A", "text": opt_a},
                        {"key": "B", "text": opt_b},
                        {"key": "C", "text": opt_c or "None of the above"},
                        {"key": "D", "text": opt_d or "All of the above"},
                    ],
                    correct_answer=correct,
                    is_public=False,
                    created_by=request.user,
                    ai_analysis_json={
                        "coreConcept": request.POST.get("explanation", "").strip() or "Faculty-authored question.",
                        "standardReference": "Class Notes / NCERT",
                    },
                )
                next_order = t_obj.test_questions.count() + 1
                TestQuestion.objects.create(test=t_obj, question=pq, order=next_order)
                messages.success(request, f"Question added to '{t_obj.title}'!")
            else:
                messages.error(request, "Question text and at least Options A & B are required.")
            return redirect("teacher:test_builder")

        if action == "bulk_upload":
            test_id = (request.POST.get("test_id") or "").strip()
            new_test_title = (request.POST.get("new_test_title") or "").strip()
            q_subject = (request.POST.get("q_subject") or "").strip()
            q_topic = (request.POST.get("topic") or "").strip() or "General"

            if not q_subject:
                messages.error(request, "Please enter the Subject for these questions.")
                return redirect("teacher:test_builder")

            raw_text = request.POST.get("bulk_text", "").strip()
            uploaded_file = request.FILES.get("bulk_file")
            if uploaded_file:
                ok, err = validate_uploaded_file(uploaded_file, {".docx", ".txt", ".md"}, max_mb=5)
                if not ok:
                    messages.error(request, err)
                    return redirect("teacher:test_builder")
                if uploaded_file.name.lower().endswith(".docx"):
                    try:
                        raw_text = extract_docx_table_text(uploaded_file)
                    except (zipfile.BadZipFile, KeyError, ET.ParseError):
                        messages.error(request, "Invalid or corrupted .docx Word file.")
                        return redirect("teacher:test_builder")
                else:
                    raw_text = uploaded_file.read().decode("utf-8", errors="replace")

            if not raw_text:
                messages.error(request, "Please upload a .txt/.md file or paste questions in the table format.")
                return redirect("teacher:test_builder")

            parsed, parse_errors = parse_bulk_pipe_questions(raw_text)
            if not parsed:
                messages.error(request, parse_errors[0] if parse_errors else "No valid questions found in input.")
                return redirect("teacher:test_builder")

            if test_id == "__new__" or (not test_id and new_test_title):
                if not new_test_title:
                    messages.error(request, "Please enter a New Test Name or select an existing test.")
                    return redirect("teacher:test_builder")
                try:
                    duration = int(request.POST.get("duration_minutes", 30))
                except (TypeError, ValueError):
                    duration = 30
                duration = max(5, min(300, duration))
                t_obj = Test.objects.create(
                    title=new_test_title,
                    subject=q_subject,
                    duration_minutes=duration,
                    created_by=request.user,
                )
            else:
                t_obj = get_object_or_404(Test, id=test_id)
                if t_obj.created_by_id != request.user.id and get_user_role(request.user) != "admin":
                    return HttpResponseForbidden("You can only upload questions to tests you created.")

            with transaction.atomic():
                next_order = t_obj.test_questions.count() + 1
                for item in parsed:
                    pq = PrelimsQuestion.objects.create(
                        subject=q_subject,
                        topic=q_topic,
                        question=item["question"],
                        options_json=item["options"],
                        correct_answer=item["correct_answer"],
                        is_public=False,
                        created_by=request.user,
                        ai_analysis_json={
                            "coreConcept": item["solution"],
                            "standardReference": f"Marks: {item['marks']} • {item['type']}",
                        },
                    )
                    TestQuestion.objects.create(test=t_obj, question=pq, order=next_order)
                    next_order += 1

            msg = f"Uploaded {len(parsed)} {q_subject} question(s) to '{t_obj.title}'!"
            if parse_errors:
                msg += f" ({len(parse_errors)} skipped)"
            messages.success(request, msg)
            return redirect("teacher:test_builder")

        t_title = request.POST.get("test_title", "").strip()
        try:
            duration = int(request.POST.get("duration_minutes", 30))
        except (TypeError, ValueError):
            messages.error(request, "Duration must be an integer between 5 and 300 minutes.")
            return redirect("teacher:test_builder")
        if duration < 5 or duration > 300:
            messages.error(request, "Duration must be between 5 and 300 minutes.")
            return redirect("teacher:test_builder")

        if t_title:
            Test.objects.create(
                title=t_title,
                subject=request.POST.get("subject", "General Studies"),
                duration_minutes=duration,
                created_by=request.user,
            )
            messages.success(request, f"CBT Test '{t_title}' created! Add MCQ questions on the right.")
        return redirect("teacher:test_builder")

    ctx = base_context(request)
    ctx.update({"tests": Test.objects.filter(created_by=request.user).prefetch_related("test_questions")[:10]})
    return render(request, "teacher/test_builder.html", ctx)
