"""Re-export all academy models so `from academy.models import X` works everywhere."""

from .assessments import (
    CBTSubmission,
    PrelimsQuestion,
    Test,
    TestAnswer,
    TestAttempt,
    TestQuestion,
)
from .classes import Attendance, ClassSession, Recording, RecordingProgress
from .content import ArticleBookmark, CurrentAffairsArticle, EssaySubmission, MentorFeedback, Testimonial
from .courses import Batch, Course, CourseMaterial, CourseModule, Faculty, Lesson
from .payments import Coupon, Enrollment, Payment, Refund
from .system import AuditLog, DemoBooking, Doubt, Notification
from .users import UserProfile

__all__ = [
    "ArticleBookmark",
    "Attendance",
    "AuditLog",
    "Batch",
    "CBTSubmission",
    "ClassSession",
    "Coupon",
    "Course",
    "CourseMaterial",
    "CourseModule",
    "CurrentAffairsArticle",
    "DemoBooking",
    "Doubt",
    "Enrollment",
    "EssaySubmission",
    "Faculty",
    "Lesson",
    "MentorFeedback",
    "Notification",
    "Payment",
    "PrelimsQuestion",
    "Recording",
    "RecordingProgress",
    "Refund",
    "Test",
    "TestAnswer",
    "TestAttempt",
    "Testimonial",
    "TestQuestion",
    "UserProfile",
]
