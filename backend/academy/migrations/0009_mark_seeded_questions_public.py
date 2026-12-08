"""Data migration: mark existing seeded PrelimsQuestion rows (created_by is NULL) as public."""

from django.db import migrations


def mark_seeded_public(apps, schema_editor):
    PrelimsQuestion = apps.get_model("academy", "PrelimsQuestion")
    PrelimsQuestion.objects.filter(created_by__isnull=True).update(is_public=True)


class Migration(migrations.Migration):
    dependencies = [
        ("academy", "0008_prelimsquestion_created_by_prelimsquestion_is_public_and_more"),
    ]

    operations = [
        migrations.RunPython(mark_seeded_public, migrations.RunPython.noop),
    ]
