"""Development settings for NXT IAS."""

import os
from .base import *  # noqa: F401, F403

SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY", "nxtias-dev-only-insecure-key-do-not-use-in-prod")
DEBUG = True
ALLOW_DEMO_SEED = True
ALLOWED_HOSTS = ["127.0.0.1", "localhost"]

DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.sqlite3",
        "NAME": BASE_DIR / "db.sqlite3",
    }
}
