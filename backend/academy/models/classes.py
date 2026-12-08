"""ClassSession, Recording, RecordingProgress, and Attendance models."""

from pathlib import Path
import uuid

from django.conf import settings
from django.db import models

from .courses import Batch, Faculty


def notes_upload_path(instance, filename: str) -> str:
    """Generate a non-guessable UUID filename for uploaded lecture notes."""
    ext = Path(filename).suffix.lower()
    return f"notes/{uuid.uuid4().hex}{ext}"


def recordings_upload_path(instance, filename: str) -> str:
    """Generate a non-guessable UUID filename for uploaded class recordings."""
    ext = Path(filename).suffix.lower()
    return f"recordings/{uuid.uuid4().hex}{ext}"


class ClassSession(models.Model):
    MODE_CHOICES = [
        ("Live", "Live"),
        ("Recorded", "Recorded"),
    ]

    batch = models.ForeignKey(Batch, on_delete=models.CASCADE, related_name="sessions")
    faculty = models.ForeignKey(Faculty, on_delete=models.SET_NULL, null=True, related_name="sessions")
    title = models.CharField(max_length=220)
    subject = models.CharField(max_length=120)
    session_date = models.DateField(db_index=True)
    start_time = models.TimeField()
    end_time = models.TimeField()
    mode = models.CharField(max_length=20, choices=MODE_CHOICES, default="Live")
    live_url = models.CharField(max_length=300, blank=True, default="")
    is_live_now = models.BooleanField(default=False)
    notes_url = models.CharField(max_length=300, blank=True, default="")
    notes_file = models.FileField(upload_to=notes_upload_path, blank=True, null=True)

    class Meta:
        app_label = "academy"
        ordering = ["session_date", "start_time"]

    def __str__(self) -> str:
        return f"{self.title} ({self.session_date})"


class Recording(models.Model):
    session = models.OneToOneField(ClassSession, on_delete=models.CASCADE, related_name="recording")
    video_url = models.CharField(max_length=300, blank=True, default="")
    video_file = models.FileField(upload_to=recordings_upload_path, blank=True, null=True)
    duration_minutes = models.PositiveIntegerField(default=120)
    watched_seconds = models.PositiveIntegerField(default=0)
    completed = models.BooleanField(default=False)

    class Meta:
        app_label = "academy"

    @property
    def progress_percent(self) -> int:
        total_sec = max(1, self.duration_minutes * 60)
        return min(100, round((self.watched_seconds / total_sec) * 100))

    def __str__(self) -> str:
        return f"Recording: {self.session.title}"


class RecordingProgress(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="recording_progress")
    recording = models.ForeignKey(Recording, on_delete=models.CASCADE, related_name="user_progress")
    watched_seconds = models.PositiveIntegerField(default=0)
    completed = models.BooleanField(default=False)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        app_label = "academy"
        unique_together = ("user", "recording")

    @property
    def progress_percent(self) -> int:
        total_sec = max(1, self.recording.duration_minutes * 60)
        return min(100, round((self.watched_seconds / total_sec) * 100))

    def __str__(self) -> str:
        return f"{self.user.username} -> {self.recording_id} ({self.progress_percent}%)"


class Attendance(models.Model):
    STATUS_CHOICES = [
        ("Present", "Present"),
        ("Absent", "Absent"),
    ]

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="attendance_records")
    session = models.ForeignKey(ClassSession, on_delete=models.CASCADE, related_name="attendance_records")
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="Present")
    marked_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        app_label = "academy"
        unique_together = ("user", "session")

    def __str__(self) -> str:
        return f"{self.user.username} - {self.session.title}: {self.status}"
