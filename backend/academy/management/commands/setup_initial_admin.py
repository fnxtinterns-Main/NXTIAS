"""Interactively create the first administrator without exposing a password in argv."""

import getpass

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


class Command(BaseCommand):
    help = "Create the first NXT IAS administrator interactively; refuses if an admin already exists."

    def handle(self, *args, **options):
        if _admin_exists():
            raise CommandError("An administrator already exists; initial setup is disabled.")

        username = input("Admin User ID: ").strip()
        email = input("Admin email: ").strip().lower()
        full_name = input("Admin full name: ").strip()
        password = getpass.getpass("Admin password: ")
        password_confirm = getpass.getpass("Confirm admin password: ")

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

        self.stdout.write(self.style.SUCCESS(f"Initial administrator '{username}' created."))
