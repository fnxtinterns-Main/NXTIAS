"""Management command to create a timestamped database backup outside the project directory."""

from datetime import datetime
import os
from pathlib import Path
import shutil
import subprocess

from django.conf import settings
from django.core.management import call_command
from django.core.management.base import BaseCommand


class Command(BaseCommand):
    help = "Create a timestamped SQLite/PostgreSQL backup and JSON fixture outside the project dir."

    def handle(self, *args, **options):
        default_dir = Path(settings.BASE_DIR).parent / "nxtias_backups"
        backup_dir = Path(os.environ.get("BACKUP_DIR", str(default_dir)))
        backup_dir.mkdir(parents=True, exist_ok=True)
        stamp = datetime.now().strftime("%Y%m%d_%H%M%S")

        db_conf = settings.DATABASES["default"]
        engine = db_conf.get("ENGINE", "")

        if "postgresql" in engine:
            dump_file = backup_dir / f"pg_backup_{stamp}.sql"
            cmd = [
                "pg_dump",
                "-h", db_conf.get("HOST") or "127.0.0.1",
                "-p", str(db_conf.get("PORT") or "5432"),
                "-U", db_conf.get("USER") or "postgres",
                "-f", str(dump_file),
                db_conf.get("NAME"),
            ]
            env = {**os.environ, "PGPASSWORD": db_conf.get("PASSWORD", "")}
            subprocess.run(cmd, env=env, check=True)
            self.stdout.write(self.style.SUCCESS(f"PostgreSQL backup saved: {dump_file}"))
        else:
            db_path = Path(db_conf["NAME"])
            if db_path.exists():
                dest_db = backup_dir / f"db_backup_{stamp}.sqlite3"
                shutil.copy2(db_path, dest_db)
                self.stdout.write(self.style.SUCCESS(f"SQLite backup saved: {dest_db}"))

        fixture_path = backup_dir / f"data_backup_{stamp}.json"
        with open(fixture_path, "w", encoding="utf-8") as fh:
            call_command("dumpdata", "academy", indent=2, stdout=fh)
        self.stdout.write(self.style.SUCCESS(f"JSON fixture backup saved: {fixture_path}"))
