"""
Django settings for SkillProof.

Values that must differ in production (SECRET_KEY, DEBUG, ALLOWED_HOSTS) and
JWT lifetimes are read from environment variables. Defaults are for local
development only; see the README for the full list.
"""

import os
import sys
from datetime import timedelta
from pathlib import Path

from django.core.exceptions import ImproperlyConfigured

BASE_DIR = Path(__file__).resolve().parent.parent


# --- Core -------------------------------------------------------------------

def _load_env_file(path):
    """
    Read KEY=value lines from backend/.env into the environment (real environment
    variables win). Tiny on purpose, so no extra dependency is needed.
    """
    try:
        lines = path.read_text(encoding="utf-8").splitlines()
    except OSError:
        return
    for line in lines:
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


_load_env_file(BASE_DIR / ".env")

# Secure by default: debug mode is OFF unless explicitly switched on (see .env.example).
DEBUG = os.environ.get("DJANGO_DEBUG", "False").lower() in ("1", "true", "yes")

# The secret key also signs JWTs. A throwaway key is allowed in development
# only; outside DEBUG the key must come from the environment.
SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY")
if not SECRET_KEY:
    if DEBUG:
        SECRET_KEY = "dev-only-insecure-key-change-me-before-any-real-use"
    else:
        raise ImproperlyConfigured(
            "Set DJANGO_SECRET_KEY. For local development, copy .env.example to .env "
            "(it sets DJANGO_DEBUG=True)."
        )
elif not DEBUG and len(SECRET_KEY) < 32:
    raise ImproperlyConfigured("DJANGO_SECRET_KEY must be at least 32 characters.")

ALLOWED_HOSTS = [
    host for host in os.environ.get("DJANGO_ALLOWED_HOSTS", "").split(",") if host
]


# --- Applications -----------------------------------------------------------

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    # Third party
    "rest_framework",
    "rest_framework_simplejwt",
    # Local
    "core",
    "accounts",
    "skills",
    "workers",
    "portfolio",
    "jobs",
    "reviews",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "config.wsgi.application"
ASGI_APPLICATION = "config.asgi.application"


# --- Database (SQLite) ------------------------------------------------------

DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.sqlite3",
        "NAME": BASE_DIR / "db.sqlite3",
    }
}

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"


# --- Django REST Framework --------------------------------------------------

REST_FRAMEWORK = {
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
    # JWT only: no session or CSRF handling for the API.
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "rest_framework_simplejwt.authentication.JWTAuthentication",
    ],
    # Secure by default: every endpoint needs a signed-in user whose account is
    # active. Public endpoints (health, register, login, refresh) opt out
    # explicitly.
    "DEFAULT_PERMISSION_CLASSES": [
        "rest_framework.permissions.IsAuthenticated",
        "accounts.permissions.IsActiveAccount",
    ],
    # Per-IP limits on the public authentication endpoints (brute-force guard).
    "DEFAULT_THROTTLE_RATES": {
        "auth_login": "10/minute",
        "auth_register": "10/minute",
        "auth_refresh": "30/minute",
        # Per signed-in user: stops a single account flooding the job endpoints.
        "job_create": "20/hour",
        "job_respond": "60/hour",
        "job_upload": "60/hour",
        "job_review": "20/hour",
        # Public directory: per IP, generous for browsing, a brake on scraping.
        "directory": "120/minute",
    },
}


# --- JWT (djangorestframework-simplejwt) ------------------------------------

SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(
        minutes=int(os.environ.get("JWT_ACCESS_MINUTES", "15"))
    ),
    "REFRESH_TOKEN_LIFETIME": timedelta(
        days=int(os.environ.get("JWT_REFRESH_DAYS", "7"))
    ),
    "ROTATE_REFRESH_TOKENS": False,
    "UPDATE_LAST_LOGIN": True,
    "ALGORITHM": "HS256",
    "SIGNING_KEY": SECRET_KEY,
    "AUTH_HEADER_TYPES": ("Bearer",),
}


# --- Authentication (Django defaults, not yet used by SkillProof) -----------

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]


# --- Internationalisation ---------------------------------------------------

LANGUAGE_CODE = "en-us"
TIME_ZONE = "Africa/Nairobi"
USE_I18N = True
USE_TZ = True


# --- Request limits and production hardening -------------------------------

# Largest non-file request body Django will read into memory. (File uploads are
# limited per file in the serializers; also cap the request size at the web server.)
DATA_UPLOAD_MAX_MEMORY_SIZE = 1024 * 1024

if not DEBUG:
    SECURE_SSL_REDIRECT = os.environ.get("DJANGO_SSL_REDIRECT", "True") == "True"
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True
    SECURE_HSTS_SECONDS = int(os.environ.get("DJANGO_HSTS_SECONDS", "31536000"))
    SECURE_HSTS_INCLUDE_SUBDOMAINS = True
    SECURE_CONTENT_TYPE_NOSNIFF = True
    SECURE_REFERRER_POLICY = "same-origin"
    # Behind a reverse proxy that terminates HTTPS, set DJANGO_BEHIND_PROXY=True.
    if os.environ.get("DJANGO_BEHIND_PROXY") == "True":
        SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")


# --- Tests --------------------------------------------------------------------

# Real password hashing is deliberately slow; the test suite creates hundreds of users.
# This applies only to `manage.py test` and never to a running server.
if len(sys.argv) > 1 and sys.argv[1] == "test":
    PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]


# --- Static files -----------------------------------------------------------

STATIC_URL = "static/"


# --- User-uploaded media (e.g. worker profile photos) -----------------------

MEDIA_URL = "media/"
MEDIA_ROOT = BASE_DIR / "media"

# Portfolio photographs can belong to private projects, so they are NOT kept under
# MEDIA_ROOT (which is served to everyone at /media/). They live here instead, with no
# URL pointing at the folder, and are delivered only through an access-checked view.
# Never serve this directory from a web server.
PRIVATE_MEDIA_ROOT = BASE_DIR / "private_media"
