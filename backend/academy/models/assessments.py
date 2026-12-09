"""PrelimsQuestion, Test, TestQuestion, TestAttempt, TestAnswer, and CBTSubmission models."""

from django.conf import settings
from django.db import models

from .courses import Course


class PrelimsQuestion(models.Model):
    subject = models.CharField(max_length=120)
    topic = models.CharField(max_length=200)
    year_reference = models.CharField(max_length=100, blank=True)
    difficulty = models.CharField(max_length=40, default="Moderate")
    question = models.TextField()
    options_json = models.JSONField(default=list)
    correct_answer = models.CharField(max_length=2)
    ai_analysis_json = models.JSONField(default=dict)
    is_public = models.BooleanField(default=False, db_index=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="created_questions"
    )

    class Meta:
        app_label = "academy"

    def __str__(self) -> str:
        return f"{self.subject}: {self.topic}"


class CBTSubmission(models.Model):
    exam_id = models.CharField(max_length=100)
    student_id = models.CharField(max_length=80)
    answers_json = models.JSONField(default=dict)
    message_id = models.CharField(max_length=80)
    status = models.CharField(max_length=40, default="Queued to AWS SQS")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        app_label = "academy"

    def __str__(self) -> str:
        return f"{self.message_id} ({self.student_id})"


class Test(models.Model):
    title = models.CharField(max_length=220)
    course = models.ForeignKey(Course, on_delete=models.SET_NULL, null=True, blank=True, related_name="tests")
    subject = models.CharField(max_length=120, default="General Studies")
    duration_minutes = models.PositiveIntegerField(default=60)
    positive_marks = models.DecimalField(max_digits=4, decimal_places=2, default=2.00)
    negative_marks = models.DecimalField(max_digits=4, decimal_places=2, default=0.66)
    is_published = models.BooleanField(default=True, db_index=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        app_label = "academy"

    def __str__(self) -> str:
        return self.title


class TestQuestion(models.Model):
    test = models.ForeignKey(Test, on_delete=models.CASCADE, related_name="test_questions")
    question = models.ForeignKey(PrelimsQuestion, on_delete=models.CASCADE, related_name="in_tests")
    order = models.PositiveIntegerField(default=1)

    class Meta:
        app_label = "academy"
        ordering = ["order", "id"]
        unique_together = ("test", "question")


class TestAttempt(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="test_attempts")
    test = models.ForeignKey(Test, on_delete=models.CASCADE, related_name="attempts")
    score = models.DecimalField(max_digits=6, decimal_places=2, default=0)
    correct_count = models.PositiveIntegerField(default=0)
    wrong_count = models.PositiveIntegerField(default=0)
    unattempted_count = models.PositiveIntegerField(default=0)
    started_at = models.DateTimeField(auto_now_add=True)
    submitted_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = "academy"
        ordering = ["-started_at"]
        indexes = [models.Index(fields=["user", "test"])]


class TestAnswer(models.Model):
    attempt = models.ForeignKey(TestAttempt, on_delete=models.CASCADE, related_name="answers")
    question = models.ForeignKey(PrelimsQuestion, on_delete=models.CASCADE)
    selected_option = models.CharField(max_length=2, blank=True)
    is_correct = models.BooleanField(default=False)
    revised = models.BooleanField(default=False)

    class Meta:
        app_label = "academy"
        unique_together = ("attempt", "question")
