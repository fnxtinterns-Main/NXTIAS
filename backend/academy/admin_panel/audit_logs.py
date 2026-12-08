"""Admin audit log viewer."""

from django.shortcuts import render

from academy.models import AuditLog
from academy.shared.common import base_context
from academy.shared.permissions import admin_required


@admin_required
def audit_logs_view(request):
    ctx = base_context(request)
    ctx.update({"audit_logs": AuditLog.objects.select_related("actor")[:100]})
    return render(request, "admin_panel/audit_logs.html", ctx)
