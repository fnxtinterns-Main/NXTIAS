"""Tests for Gemini AI Mains evaluation and privacy isolation."""

import os

from django.test import Client

from academy.models import EssaySubmission
from academy.shared.services import evaluate_essay_rubric


def test_human_intervention_does_not_leak_other_essays_to_anonymous():
    EssaySubmission.objects.create(
        topic="Private Student Essay Topic XYZ",
        paper_type="GS-2",
        student_name="Private Student",
        transcription="Secret draft",
    )
    client = Client()
    res = client.get("/human-intervention")
    assert res.status_code == 302
    assert "/login" in res.url


def test_gemini_unavailable_never_returns_fake_scores():
    old = os.environ.pop("GEMINI_API_KEY", None)
    try:
        assert evaluate_essay_rubric(topic="DPI", paper_type="GS-2", essay_text="Sample UPSC answer") is None
    finally:
        if old is not None:
            os.environ["GEMINI_API_KEY"] = old
