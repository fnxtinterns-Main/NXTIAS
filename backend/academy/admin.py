"""Django Admin configuration for NXT IAS Academy."""

from django import forms
from django.conf import settings
from django.contrib import admin
from django.core.exceptions import ValidationError

from .models import (
    Attendance,
    AuditLog,
    Batch,
    CBTSubmission,
    ClassSession,
    Coupon,
    Course,
    CourseMaterial,
    CourseModule,
    CurrentAffairsArticle,
    DemoBooking,
    Doubt,
    Enrollment,
    EssaySubmission,
    Faculty,
    Lesson,
    MentorFeedback,
    Notification,
    Payment,
    PrelimsQuestion,
    Recording,
    RecordingProgress,
    Refund,
    Test,
    TestAnswer,
    TestAttempt,
    TestQuestion,
    Testimonial,
    UserProfile,
)
from academy.shared.security import (
    ALLOWED_DOC_EXTENSIONS,
    ALLOWED_IMAGE_EXTENSIONS,
    ALLOWED_VIDEO_EXTENSIONS,
    validate_uploaded_file,
)


class UploadValidationAdminForm(forms.ModelForm):
    upload_rules = {}

    def clean(self):
        cleaned_data = super().clean()
        for field_name, (allowed_extensions, max_mb) in self.upload_rules.items():
            uploaded_file = cleaned_data.get(field_name)
            if not uploaded_file or getattr(uploaded_file, "_committed", False):
                continue
            is_valid, error = validate_uploaded_file(uploaded_file, allowed_extensions, max_mb=max_mb)
            if not is_valid:
                self.add_error(field_name, ValidationError(error))
        return cleaned_data


class CourseAdminForm(UploadValidationAdminForm):
    upload_rules = {"poster": (ALLOWED_IMAGE_EXTENSIONS, 20)}

    class Meta:
        model = Course
        fields = "__all__"


class CourseMaterialAdminForm(UploadValidationAdminForm):
    upload_rules = {"file": (ALLOWED_DOC_EXTENSIONS, 20)}

    class Meta:
        model = CourseMaterial
        fields = "__all__"


class TestimonialAdminForm(UploadValidationAdminForm):
    upload_rules = {"photo": (ALLOWED_IMAGE_EXTENSIONS, 20)}

    class Meta:
        model = Testimonial
        fields = "__all__"


class ClassSessionAdminForm(UploadValidationAdminForm):
    upload_rules = {"notes_file": (ALLOWED_DOC_EXTENSIONS, 20)}

    class Meta:
        model = ClassSession
        fields = "__all__"


class RecordingAdminForm(UploadValidationAdminForm):
    upload_rules = {"video_file": (ALLOWED_VIDEO_EXTENSIONS, settings.MAX_VIDEO_UPLOAD_MB)}

    class Meta:
        model = Recording
        fields = "__all__"


class EssaySubmissionAdminForm(UploadValidationAdminForm):
    upload_rules = {
        "answer_file": (ALLOWED_IMAGE_EXTENSIONS | {".pdf"}, 10),
        "checked_pdf": ({".pdf"}, 15),
    }

    class Meta:
        model = EssaySubmission
        fields = "__all__"

admin.site.site_header = "NXT IAS — Academy Administration"
admin.site.site_title = "NXT IAS Admin"
admin.site.index_title = "Manage Courses, Batches, Classes, Payments & AI Pilot"


@admin.register(Course)
class CourseAdmin(admin.ModelAdmin):
    form = CourseAdminForm
    list_display = ("title", "stage", "mode", "medium", "fee", "is_featured")
    list_filter = ("stage", "mode", "medium", "is_featured")
    search_fields = ("title", "slug", "description")
    prepopulated_fields = {"slug": ("title",)}


@admin.register(Batch)
class BatchAdmin(admin.ModelAdmin):
    list_display = ("name", "course", "start_date", "mode", "seats_filled", "seats_total")
    list_filter = ("mode", "start_date")
    search_fields = ("name", "course__title")


@admin.register(Testimonial)
class TestimonialAdmin(admin.ModelAdmin):
    form = TestimonialAdminForm
    list_display = ("name", "course", "consent_confirmed", "created_at")
    list_filter = ("consent_confirmed",)
    search_fields = ("name", "course", "quote")


@admin.register(ClassSession)
class ClassSessionAdmin(admin.ModelAdmin):
    form = ClassSessionAdminForm
    list_display = ("title", "subject", "batch", "faculty", "session_date", "mode")
    list_filter = ("mode", "subject", "session_date")
    search_fields = ("title", "subject")


@admin.register(Faculty)
class FacultyAdmin(admin.ModelAdmin):
    list_display = ("name", "designation", "subjects")
    search_fields = ("name", "subjects")


@admin.register(Enrollment)
class EnrollmentAdmin(admin.ModelAdmin):
    list_display = ("user", "course", "batch", "status", "enrolled_at")
    list_filter = ("status",)


@admin.register(Payment)
class PaymentAdmin(admin.ModelAdmin):
    list_display = ("invoice_number", "enrollment", "amount", "coupon_code", "status", "created_at")
    list_filter = ("status",)
    search_fields = ("invoice_number", "razorpay_payment_id")


@admin.register(Coupon)
class CouponAdmin(admin.ModelAdmin):
    list_display = ("code", "discount_percent", "max_discount", "is_active")
    list_filter = ("is_active",)


@admin.register(Recording)
class RecordingAdmin(admin.ModelAdmin):
    form = RecordingAdminForm


admin.site.register(RecordingProgress)
admin.site.register(Attendance)
admin.site.register(PrelimsQuestion)


@admin.register(EssaySubmission)
class EssaySubmissionAdmin(admin.ModelAdmin):
    form = EssaySubmissionAdminForm


admin.site.register(CBTSubmission)
admin.site.register(UserProfile)
admin.site.register(CourseModule)
admin.site.register(Lesson)
@admin.register(CourseMaterial)
class CourseMaterialAdmin(admin.ModelAdmin):
    form = CourseMaterialAdminForm
admin.site.register(Test)
admin.site.register(TestQuestion)
admin.site.register(TestAttempt)
admin.site.register(TestAnswer)
admin.site.register(Notification)
admin.site.register(Doubt)
admin.site.register(MentorFeedback)
admin.site.register(Refund)
admin.site.register(CurrentAffairsArticle)
admin.site.register(DemoBooking)
admin.site.register(AuditLog)
