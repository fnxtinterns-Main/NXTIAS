"""CBT Test result (with Rank/Topper/Avg) and Wrong-Answer Mistake Bank views."""

from collections import defaultdict
import json

from django.db.models import Avg, Max
from django.shortcuts import get_object_or_404, render

from academy.models import TestAnswer, TestAttempt
from academy.shared.common import base_context
from academy.shared.permissions import student_required


@student_required
def test_result(request, attempt_id: int):
    ctx = base_context(request)
    attempt = get_object_or_404(TestAttempt.objects.select_related("test"), id=attempt_id, user=request.user)
    answers = list(attempt.answers.select_related("question").all())

    by_subject = defaultdict(lambda: {"total": 0, "correct": 0})
    for ans in answers:
        subj = (ans.question.subject or "General Studies").strip()
        by_subject[subj]["total"] += 1
        if ans.is_correct:
            by_subject[subj]["correct"] += 1

    subject_labels = list(by_subject.keys())
    subject_values = [
        round((by_subject[s]["correct"] / by_subject[s]["total"]) * 100) if by_subject[s]["total"] else 0
        for s in subject_labels
    ]

    all_attempts = TestAttempt.objects.filter(test=attempt.test)
    total_attempts = all_attempts.count()
    rank = all_attempts.filter(score__gt=attempt.score).count() + 1
    stats = all_attempts.aggregate(topper=Max("score"), avg=Avg("score"))

    ctx.update(
        {
            "attempt": attempt,
            "answers": answers,
            "subject_labels_json": json.dumps(subject_labels),
            "subject_values_json": json.dumps(subject_values),
            "rank": rank,
            "total_attempts": total_attempts,
            "rank_display": f"{rank} / {total_attempts}",
            "topper_score": stats["topper"] if stats["topper"] is not None else attempt.score,
            "avg_score": round(float(stats["avg"] or 0), 2),
        }
    )
    return render(request, "student/test_result.html", ctx)


@student_required
def mistake_bank(request):
    """Wrong-Answer Revision Bank across all CBT attempts for this student."""
    ctx = base_context(request)
    wrong_rows = (
        TestAnswer.objects.filter(attempt__user=request.user, is_correct=False)
        .exclude(selected_option="")
        .select_related("question", "attempt__test")
        .order_by("-id")
    )
    seen_qids: set[int] = set()
    mistakes = []
    for row in wrong_rows:
        if row.question_id not in seen_qids:
            seen_qids.add(row.question_id)
            mistakes.append(row)
        if len(mistakes) >= 50:
            break
    ctx.update({"mistakes": mistakes})
    return render(request, "student/mistakes.html", ctx)
