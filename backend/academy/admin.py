"""Django Admin configuration for NXT IAS Academy."""

from django.contrib import admin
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

admin.site.site_header = "NXT IAS — Academy Administration"
admin.site.site_title = "NXT IAS Admin"
admin.site.index_title = "Manage Courses, Batches, Classes, Payments & AI Pilot"


@admin.register(Course)
class CourseAdmin(admin.ModelAdmin):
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
    list_display = ("name", "course", "consent_confirmed", "created_at")
    list_filter = ("consent_confirmed",)
    search_fields = ("name", "course", "quote")


@admin.register(ClassSession)
class ClassSessionAdmin(admin.ModelAdmin):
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


admin.site.register(Recording)
admin.site.register(RecordingProgress)
admin.site.register(Attendance)
admin.site.register(PrelimsQuestion)
admin.site.register(EssaySubmission)
admin.site.register(CBTSubmission)
admin.site.register(UserProfile)
admin.site.register(CourseModule)
admin.site.register(Lesson)
admin.site.register(CourseMaterial)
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
