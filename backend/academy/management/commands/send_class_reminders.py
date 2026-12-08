"""Management command to send 30-minute upcoming live class reminders to enrolled students."""

from datetime import datetime, timedelta

from django.conf import settings
from django.core.cache import cache
from django.core.mail import EmailMessage
from django.core.management.base import BaseCommand
from django.utils import timezone

from academy.models import ClassSession, Enrollment, Notification


class Command(BaseCommand):
    help = "Notify enrolled students for live sessions starting within the next 30 minutes."

    def handle(self, *args, **options):
        now = timezone.localtime()
        window_end = now + timedelta(minutes=30)
        sessions = ClassSession.objects.filter(session_date=now.date()).select_related("batch")
        sent_count = 0
        for s in sessions:
            start_dt = timezone.make_aware(datetime.combine(s.session_date, s.start_time), now.tzinfo)
            if not (now <= start_dt <= window_end):
                continue
            if not cache.add(f"reminder:sent:{s.id}", True, timeout=7200):
                continue
            notifications = []
            emails = []
            for enr in Enrollment.objects.filter(batch=s.batch, status="Active").select_related("user"):
                notifications.append(
                    Notification(
                        user=enr.user,
                        title=f"Class Starting Soon: {s.title}",
                        message=f"Starts at {s.start_time.strftime('%I:%M %p')} ({s.batch.name}).",
                    )
                )
                if enr.user.email:
                    emails.append(enr.user.email)
                sent_count += 1
            if notifications:
                Notification.objects.bulk_create(notifications)
            if emails:
                EmailMessage(
                    subject=f"Reminder: {s.title} starts in 30 mins — NXT IAS",
                    body=f"Your class '{s.title}' starts at {s.start_time.strftime('%I:%M %p')}.",
                    from_email=settings.DEFAULT_FROM_EMAIL,
                    to=[settings.DEFAULT_FROM_EMAIL],
                    bcc=emails,
                ).send(fail_silently=True)
        self.stdout.write(self.style.SUCCESS(f"Sent {sent_count} class reminder(s)."))
