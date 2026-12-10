"""CurrentAffairsArticle, EssaySubmission, and MentorFeedback models."""

from pathlib import Path
import uuid

from django.conf import settings
from django.db import models


def answer_essay_upload_to(instance, filename: str) -> str:
    ext = Path(filename).suffix.lower() or ".pdf"
    return f"essays/submissions/{uuid.uuid4().hex}{ext}"


def checked_essay_upload_to(instance, filename: str) -> str:
    ext = Path(filename).suffix.lower() or ".pdf"
    return f"essays/checked/{uuid.uuid4().hex}{ext}"


def testimonial_photo_upload_to(instance, filename: str) -> str:
    ext = Path(filename).suffix.lower() or ".webp"
    return f"testimonials/{uuid.uuid4().hex}{ext}"


class EssaySubmission(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="essay_submissions"
    )
    topic = models.CharField(max_length=250)
    paper_type = models.CharField(max_length=30, default="GS-2")
    student_name = models.CharField(max_length=120, default="Civil Services Aspirant")
    word_count = models.PositiveIntegerField(default=240)
    transcription = models.TextField()
    ai_report_json = models.JSONField(default=dict)
    mentor_name = models.CharField(max_length=150, default="Dr. V. K. Ramanathan, IAS (Retd.)")
    mentor_notes = models.TextField(blank=True)
    answer_file = models.FileField(upload_to=answer_essay_upload_to, blank=True, null=True)
    checked_pdf = models.FileField(upload_to=checked_essay_upload_to, blank=True, null=True)
    status = models.CharField(max_length=40, default="Mentor Assigned")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        app_label = "academy"

    def __str__(self) -> str:
        return f"{self.paper_type} — {self.topic[:40]}"


class MentorFeedback(models.Model):
    submission = models.ForeignKey(EssaySubmission, on_delete=models.CASCADE, related_name="feedback_entries")
    mentor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True)
    comments = models.TextField()
    score_override = models.DecimalField(max_digits=4, decimal_places=1, null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        app_label = "academy"


class CurrentAffairsArticle(models.Model):
    slug = models.SlugField(unique=True, max_length=180)
    title = models.CharField(max_length=240)
    category = models.CharField(max_length=80, db_index=True)
    summary = models.TextField()
    content = models.TextField()
    published_date = models.DateField(db_index=True)
    is_published = models.BooleanField(default=True, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        app_label = "academy"
        ordering = ["-published_date", "-id"]

    def __str__(self) -> str:
        return self.title


class ArticleBookmark(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="article_bookmarks"
    )
    article = models.ForeignKey(
        CurrentAffairsArticle, on_delete=models.CASCADE, related_name="bookmarks"
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        app_label = "academy"
        unique_together = ("user", "article")
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"{self.user.username} -> {self.article.title[:30]}"


class Testimonial(models.Model):
    name = models.CharField(max_length=120)
    course = models.CharField(max_length=140)
    quote = models.TextField()
    photo = models.ImageField(upload_to=testimonial_photo_upload_to, blank=True, null=True)
    consent_confirmed = models.BooleanField(default=False, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        app_label = "academy"
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"{self.name} ({self.course})"
