"""Create the first administrator from .env / environment or interactive prompt without exposing passwords."""

import getpass
import os
from pathlib import Path

from django.conf import settings
from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.core.management.base import BaseCommand, CommandError
from django.core.validators import validate_email
from django.db import IntegrityError, transaction
from django.db.models import Q

from academy.models import UserProfile

User = get_user_model()


def _admin_exists() -> bool:
    return User.objects.filter(
        Q(is_staff=True) | Q(is_superuser=True) | Q(profile__role="admin")
    ).exists()


def _load_dotenv_admin_vars() -> dict[str, str]:
    """Read ADMIN_ID, ADMIN_EMAIL, ADMIN_FULL_NAME, ADMIN_INITIAL_PASSWORD from .env if not already in os.environ."""
    keys = ("ADMIN_ID", "ADMIN_EMAIL", "ADMIN_FULL_NAME", "ADMIN_INITIAL_PASSWORD")
    env_vals = {k: os.environ.get(k, "").strip() for k in keys}
    if all(env_vals.values()):
        return env_vals

    project_root = getattr(settings, "PROJECT_ROOT", Path(__file__).resolve().parents[4])
    dotenv_path = Path(project_root) / ".env"
    if dotenv_path.is_file():
        for raw_line in dotenv_path.read_text(encoding="utf-8", errors="ignore").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            k = k.strip()
            if k in keys and not env_vals[k]:
                env_vals[k] = v.strip().strip('"').strip("'")
    return env_vals


class Command(BaseCommand):
    help = "Create the first NXT IAS administrator from .env or interactively; refuses if an admin already exists."

    def handle(self, *args, **options):
        if _admin_exists():
            os.environ.pop("ADMIN_INITIAL_PASSWORD", None)
            raise CommandError("An administrator already exists; initial setup is disabled.")

        env_vars = _load_dotenv_admin_vars()
        env_password = env_vars.get("ADMIN_INITIAL_PASSWORD", "")
        env_email = env_vars.get("ADMIN_EMAIL", "").lower()
        env_id = env_vars.get("ADMIN_ID", "")

        if env_password and (env_email or env_id):
            username = env_id or env_email
            email = env_email or (env_id if "@" in env_id else "")
            full_name = env_vars.get("ADMIN_FULL_NAME") or "NXT IAS Administrator"
            password = env_password
            password_confirm = env_password
        else:
            username = input("Admin User ID: ").strip()
            email = input("Admin email: ").strip().lower()
            full_name = input("Admin full name: ").strip()
            password = getpass.getpass("Admin password: ")
            password_confirm = getpass.getpass("Confirm admin password: ")

        try:
            if not username or len(username) > 150:
                raise CommandError("Enter a User ID between 1 and 150 characters.")
            if not full_name or len(full_name) > 150:
                raise CommandError("Enter a full name between 1 and 150 characters.")
            if password != password_confirm:
                raise CommandError("The passwords do not match.")

            candidate = User(username=username, email=email, first_name=full_name)
            try:
                User.username_validator(username)
                validate_email(email)
                validate_password(password, user=candidate)
            except ValidationError as exc:
                raise CommandError("; ".join(exc.messages)) from exc

            try:
                with transaction.atomic():
                    if _admin_exists():
                        raise CommandError("An administrator already exists; initial setup is disabled.")
                    if User.objects.filter(username__iexact=username).exists():
                        raise CommandError("That User ID is already in use.")
                    if User.objects.filter(email__iexact=email).exists():
                        raise CommandError("That email address is already in use.")

                    candidate.is_staff = True
                    candidate.is_superuser = True
                    # Uses Django's configured BCryptSHA256PasswordHasher (12 salt rounds)
                    candidate.set_password(password)
                    candidate.save()
                    UserProfile.objects.create(
                        user=candidate,
                        role="admin",
                        requested_role="admin",
                        approval_status="Approved",
                        email_verified=True,
                    )
            except IntegrityError as exc:
                raise CommandError("The administrator could not be created because the account already exists.") from exc
        finally:
            os.environ.pop("ADMIN_INITIAL_PASSWORD", None)
            password = ""
            password_confirm = ""
            env_password = ""
            env_vars.clear()
            del password, password_confirm, env_password

        self.stdout.write(self.style.SUCCESS(f"Initial administrator '{username}' created."))
