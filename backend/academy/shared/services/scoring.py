"""CBT scoring and Mains rubric evaluation orchestration."""

from decimal import Decimal

from academy.models import TestAnswer
from academy.shared.ai.gemini import evaluate_with_gemini


def evaluate_essay_rubric(topic: str, paper_type: str, essay_text: str) -> dict | None:
    """Evaluate UPSC Mains / Essay answer strictly via Gemini AI; return None on failure."""
    return evaluate_with_gemini(topic=topic, paper_type=paper_type, essay_text=essay_text)


def score_cbt_attempt(attempt, submitted_answers: dict) -> None:
    """Score a TestAttempt with UPSC positive/negative marking."""
    correct = 0
    wrong = 0
    unattempted = 0
    test_obj = attempt.test
    answer_rows = []

    for tq in test_obj.test_questions.select_related("question").all():
        q = tq.question
        selected = (submitted_answers.get(f"q_{q.id}") or "").strip().upper()
        if not selected:
            unattempted += 1
            answer_rows.append(TestAnswer(attempt=attempt, question=q, selected_option="", is_correct=False))
        elif selected == q.correct_answer.upper():
            correct += 1
            answer_rows.append(TestAnswer(attempt=attempt, question=q, selected_option=selected, is_correct=True))
        else:
            wrong += 1
            answer_rows.append(TestAnswer(attempt=attempt, question=q, selected_option=selected, is_correct=False))

    if attempt.answers.exists():
        attempt.answers.all().delete()
    if answer_rows:
        TestAnswer.objects.bulk_create(answer_rows)

    score = (Decimal(correct) * test_obj.positive_marks) - (Decimal(wrong) * test_obj.negative_marks)
    attempt.correct_count = correct
    attempt.wrong_count = wrong
    attempt.unattempted_count = unattempted
    attempt.score = score
    attempt.save()
