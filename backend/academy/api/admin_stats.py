"""Admin-only statistics API endpoint powered by Django ORM."""

from django.db.models import Sum
from django.http import JsonResponse
from django.views.decorators.http import require_GET

from academy.models import Course, Enrollment, Payment
from academy.shared.auth_jwt import jwt_required


@require_GET
@jwt_required(roles=["admin"])
def api_jwt_admin_stats(request):
    """Admin-only stats endpoint using Django ORM aggregates."""
    total_courses = Course.objects.count()
    total_enrollments = Enrollment.objects.count()
    total_revenue = Payment.objects.filter(status="Paid").aggregate(total=Sum("amount"))["total"] or 0
    return JsonResponse(
        {
            "total_courses": total_courses,
            "total_enrollments": total_enrollments,
            "total_revenue": total_revenue,
            "requested_by": request.jwt_user["username"],
        }
    )
