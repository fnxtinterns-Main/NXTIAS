"""Base Django settings shared across development and production."""

import os
from pathlib import Path
from urllib.parse import urlsplit

from django.core.exceptions import ImproperlyConfigured

CANONICAL_SITE_URL = os.environ.get("CANONICAL_SITE_URL", "https://nxtias.in").strip().rstrip("/")
_canonical_site_parts = urlsplit(CANONICAL_SITE_URL)
if (
    _canonical_site_parts.scheme != "https"
    or not _canonical_site_parts.hostname
    or _canonical_site_parts.username
    or _canonical_site_parts.password
    or _canonical_site_parts.path
    or _canonical_site_parts.query
    or _canonical_site_parts.fragment
):
    raise ImproperlyConfigured("CANONICAL_SITE_URL must be an HTTPS origin without a path.")

BASE_DIR = Path(__file__).resolve().parent.parent.parent
PROJECT_ROOT = BASE_DIR.parent
FRONTEND_DIR = PROJECT_ROOT / "frontend"
THEME_CSS_PATH = FRONTEND_DIR / "static" / "css" / "tokens.css"

TRUSTED_PROXY_COUNT = int(os.environ.get("TRUSTED_PROXY_COUNT", "1"))
_raw_admin_url = os.environ.get("DJANGO_ADMIN_URL", "admin/").strip().lstrip("/") or "admin/"
ADMIN_URL_PATH = _raw_admin_url if _raw_admin_url.endswith("/") else f"{_raw_admin_url}/"
ADMIN_LOGIN_PATH = os.environ.get("ADMIN_LOGIN_PATH", "admin-panal-login").strip().strip("/") or "admin-panal-login"

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "django.contrib.sitemaps",
    "csp",
    "academy",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "csp.middleware.CSPMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.locale.LocaleMiddleware",
    "django.middleware.common.CommonMiddleware",
    "academy.shared.middleware.RemoveTrailingSlashMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "nxtias.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [FRONTEND_DIR / "templates"],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.debug",
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
                "academy.shared.common.seo_context",
            ],
        },
    },
]

WSGI_APPLICATION = "nxtias.wsgi.application"

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator", "OPTIONS": {"min_length": 8}},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

PASSWORD_RESET_TIMEOUT = 3600
ALLOW_DEMO_SEED = False

PASSWORD_HASHERS = [
    "django.contrib.auth.hashers.BCryptSHA256PasswordHasher",
    "django.contrib.auth.hashers.PBKDF2PasswordHasher",
]

LANGUAGE_CODE = "en"
LANGUAGES = [
    ("en", "English"),
    ("hi", "हिन्दी"),
]
LOCALE_PATHS = [BASE_DIR / "locale"]
TIME_ZONE = "Asia/Kolkata"
USE_I18N = True
USE_TZ = True

STATIC_URL = "/static/"
STATICFILES_DIRS = [FRONTEND_DIR / "static"]
STATIC_ROOT = PROJECT_ROOT / "staticfiles"
STORAGES = {
    "default": {
        "BACKEND": "django.core.files.storage.FileSystemStorage",
    },
    "staticfiles": {
        "BACKEND": "whitenoise.storage.CompressedStaticFilesStorage",
    },
}

MEDIA_URL = "/media/"
MEDIA_ROOT = PROJECT_ROOT / "media"

APPEND_SLASH = False
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
LOGIN_URL = "public:login"
LOGIN_REDIRECT_URL = "student:dashboard"

CACHES = {
    "default": {
        "BACKEND": "django.core.cache.backends.locmem.LocMemCache",
        "LOCATION": "nxtias-cache",
    }
}

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {
        "standard": {
            "format": "[{asctime}] {levelname} {name}: {message}",
            "style": "{",
        },
    },
    "handlers": {
        "console": {
            "class": "logging.StreamHandler",
            "formatter": "standard",
        },
    },
    "root": {
        "handlers": ["console"],
        "level": "INFO",
    },
}

# Payment & File Upload Config (loaded from environment)
RAZORPAY_KEY_ID = os.environ.get("RAZORPAY_KEY_ID", "")
RAZORPAY_KEY_SECRET = os.environ.get("RAZORPAY_KEY_SECRET", "")
RAZORPAY_WEBHOOK_SECRET = os.environ.get("RAZORPAY_WEBHOOK_SECRET", "")
MAX_UPLOAD_SIZE_MB = int(os.environ.get("MAX_UPLOAD_SIZE_MB", "15"))
MAX_VIDEO_UPLOAD_MB = int(os.environ.get("MAX_VIDEO_UPLOAD_MB", "100"))
# TODO(client): provide real company GSTIN and registered address in .env
COMPANY_GSTIN = os.environ.get("COMPANY_GSTIN", "").strip()
COMPANY_CIN = os.environ.get("COMPANY_CIN", "").strip()
COMPANY_ADDRESS = os.environ.get(
    "COMPANY_ADDRESS",
    "Ranchi: 505A, 5th Floor, Mahabir Tower, Main Road | Patna: 3rd Floor, Krishna Building, S P Verma Road",
).strip()
COMPANY_PHONE = os.environ.get("COMPANY_PHONE", "+91 9801506511").strip()
COMPANY_WHATSAPP = os.environ.get("COMPANY_WHATSAPP", "919801506511").strip()

# Email Configuration
EMAIL_BACKEND = os.environ.get("EMAIL_BACKEND", "django.core.mail.backends.console.EmailBackend")
DEFAULT_FROM_EMAIL = os.environ.get("DEFAULT_FROM_EMAIL", "NXT IAS <noreply@nxtias.in>")

# OAuth 2.0 Configuration
OAUTH_CLIENT_ID = os.environ.get("OAUTH_CLIENT_ID", "").strip()
OAUTH_CLIENT_SECRET = os.environ.get("OAUTH_CLIENT_SECRET", "").strip()
OAUTH_AUTHORIZE_URL = os.environ.get("OAUTH_AUTHORIZE_URL", "https://accounts.google.com/o/oauth2/v2/auth").strip()
OAUTH_TOKEN_URL = os.environ.get("OAUTH_TOKEN_URL", "https://oauth2.googleapis.com/token").strip()
OAUTH_USERINFO_URL = os.environ.get("OAUTH_USERINFO_URL", "https://openidconnect.googleapis.com/v1/userinfo").strip()
OAUTH_REDIRECT_URI = os.environ.get("OAUTH_REDIRECT_URI", "").strip()
OAUTH_SCOPE = os.environ.get("OAUTH_SCOPE", "openid email profile").strip()

# Content Security Policy (django-csp 4.0)
CONTENT_SECURITY_POLICY = {
    "DIRECTIVES": {
        "default-src": ("'self'",),
        "script-src": ("'self'", "https://checkout.razorpay.com"),
        "style-src": ("'self'", "'unsafe-inline'"),
        "font-src": ("'self'",),
        "img-src": ("'self'", "data:"),
        "frame-src": (
            "'self'",
            "https://api.razorpay.com",
            "https://checkout.razorpay.com",
            "https://www.youtube.com",
            "https://www.youtube-nocookie.com",
            "https://vimeo.com",
            "https://player.vimeo.com",
            "https://*.cloudflarestream.com",
            "https://iframe.videodelivery.net",
        ),
        "connect-src": ("'self'", "https://api.razorpay.com", "https://lumberjack.razorpay.com"),
        "object-src": ("'none'",),
        "base-uri": ("'self'",),
        "form-action": ("'self'",),
        "frame-ancestors": ("'none'",),
    }
}
SENTRY_DSN = os.environ.get("SENTRY_DSN", "").strip()
if SENTRY_DSN:
    try:
        import sentry_sdk
        sentry_sdk.init(dsn=SENTRY_DSN, traces_sample_rate=0.1)
    except ImportError:
        pass
