from django.apps import AppConfig


class AccountsConfig(AppConfig):
    """User accounts: roles, account status, registration and authentication."""

    default_auto_field = "django.db.models.BigAutoField"
    name = "accounts"

    def ready(self):
        from . import signals  # noqa: F401  (registers the signal receivers)
