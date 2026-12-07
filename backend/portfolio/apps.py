from django.apps import AppConfig


class PortfolioConfig(AppConfig):
    """Workers' documented projects and the photographs that support them."""

    default_auto_field = "django.db.models.BigAutoField"
    name = "portfolio"

    def ready(self):
        from . import signals  # noqa: F401  (registers the signal receivers)
