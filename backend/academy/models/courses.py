"""Course, Batch, Faculty, Module, Lesson, and Material models."""

from pathlib import Path
import uuid

from django.conf import settings
from django.db import models
from django.utils import timezone


def course_poster_upload_to(instance, filename: str) -> str:
    ext = Path(filename).suffix.lower() or ".webp"
    return f"courses/posters/{uuid.uuid4().hex}{ext}"


def course_material_upload_to(instance, filename: str) -> str:
    ext = Path(filename).suffix.lower() or ".bin"
    return f"materials/{uuid.uuid4().hex}{ext}"


class Faculty(models.Model):
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="faculty_profile",
    )
    name = models.CharField(max_length=150)
    designation = models.CharField(max_length=200)
    qualification = models.CharField(max_length=200, blank=True, default="")
    experience = models.CharField(max_length=160, blank=True, default="")
    bio = models.TextField(blank=True)
    subjects = models.CharField(max_length=250)
    avatar_url = models.CharField(max_length=300, default="/static/images/nxt-ias-logo.jpg")

    class Meta:
        app_label = "academy"
        verbose_name_plural = "Faculty"

    def __str__(self) -> str:
        return self.name

    @property
    def has_custom_photo(self) -> bool:
        url = (self.avatar_url or "").strip()
        return bool(url) and "nxt-ias-logo" not in url

    @property
    def initials(self) -> str:
        parts = [p[0].upper() for p in (self.name or "").split() if p and p[0].isalpha()]
        return "".join(parts[:2]) or "NI"


class Course(models.Model):
    STAGE_CHOICES = [
        ("Foundation", "Foundation"),
        ("Prelims", "Prelims"),
        ("Mains", "Mains"),
        ("Optional", "Optional"),
        ("Interview", "Interview"),
    ]
    MODE_CHOICES = [
        ("Online", "Online"),
        ("Classroom", "Classroom"),
    ]
    MEDIUM_CHOICES = [
        ("English", "English"),
        ("Hindi", "Hindi"),
    ]

    slug = models.SlugField(unique=True, max_length=160)
    title = models.CharField(max_length=220)
    title_hi = models.CharField(max_length=220, blank=True)
    stage = models.CharField(max_length=30, choices=STAGE_CHOICES, db_index=True)
    mode = models.CharField(max_length=30, choices=MODE_CHOICES, db_index=True)
    medium = models.CharField(max_length=30, choices=MEDIUM_CHOICES, db_index=True)
    duration = models.CharField(max_length=80)
    fee = models.PositiveIntegerField(help_text="Course fee in INR")
    emi_info = models.CharField(max_length=200, default="No-cost EMI starting at ₹3,500/month")
    description = models.TextField()
    syllabus_json = models.JSONField(default=list)
    faqs_json = models.JSONField(default=list)
    demo_video_url = models.URLField(blank=True, default="")
    poster = models.ImageField(upload_to=course_poster_upload_to, blank=True, null=True)
    faculty = models.ManyToManyField(Faculty, related_name="courses", blank=True)
    is_featured = models.BooleanField(default=False)
    is_published = models.BooleanField(default=True, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        app_label = "academy"
        ordering = ["-is_featured", "id"]

    def __str__(self) -> str:
        return self.title

    @property
    def next_batch(self):
        today = timezone.localdate()
        prefetched_batches = getattr(self, "_prefetched_objects_cache", {}).get("batches")
        if prefetched_batches is not None:
            upcoming = next((batch for batch in prefetched_batches if batch.start_date >= today), None)
            return upcoming or (prefetched_batches[0] if prefetched_batches else None)
        active_batches = self.batches.filter(is_active=True)
        upcoming = active_batches.filter(start_date__gte=today).order_by("start_date").first()
        return upcoming or active_batches.order_by("start_date").first()


class Batch(models.Model):
    course = models.ForeignKey(Course, on_delete=models.CASCADE, related_name="batches")
    name = models.CharField(max_length=160)
    start_date = models.DateField()
    timing = models.CharField(max_length=100)
    seats_total = models.PositiveIntegerField(default=120)
    seats_filled = models.PositiveIntegerField(default=42)
    mode = models.CharField(max_length=30, choices=Course.MODE_CHOICES, default="Online")
    is_active = models.BooleanField(default=True, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        app_label = "academy"
        verbose_name_plural = "Batches"
        ordering = ["start_date"]

    def __str__(self) -> str:
        return f"{self.course.title} — {self.name}"

    def save(self, *args, **kwargs):
        update_fields = kwargs.get("update_fields")
        if update_fields is not None:
            kwargs["update_fields"] = set(update_fields) | {"updated_at"}
        super().save(*args, **kwargs)
        Course.objects.filter(pk=self.course_id).update(updated_at=timezone.now())

    @property
    def seats_left(self) -> int:
        return max(0, (self.seats_total or 0) - (self.seats_filled or 0))


class CourseModule(models.Model):
    course = models.ForeignKey(Course, on_delete=models.CASCADE, related_name="modules")
    title = models.CharField(max_length=200)
    order = models.PositiveIntegerField(default=1)

    class Meta:
        app_label = "academy"
        ordering = ["order", "id"]

    def __str__(self) -> str:
        return f"{self.course.title} — {self.title}"


class Lesson(models.Model):
    module = models.ForeignKey(CourseModule, on_delete=models.CASCADE, related_name="lessons")
    title = models.CharField(max_length=220)
    duration_minutes = models.PositiveIntegerField(default=60)
    order = models.PositiveIntegerField(default=1)
    is_free_preview = models.BooleanField(default=False)

    class Meta:
        app_label = "academy"
        ordering = ["order", "id"]

    def __str__(self) -> str:
        return self.title


class CourseMaterial(models.Model):
    course = models.ForeignKey(Course, on_delete=models.CASCADE, related_name="materials")
    session = models.ForeignKey(
        "academy.ClassSession", on_delete=models.SET_NULL, null=True, blank=True, related_name="materials"
    )
    title = models.CharField(max_length=220)
    file = models.FileField(upload_to=course_material_upload_to, blank=True, null=True)
    external_url = models.URLField(blank=True)
    uploaded_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        app_label = "academy"

    def __str__(self) -> str:
        return self.title
