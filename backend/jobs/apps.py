from django.apps import AppConfig


class JobsConfig(AppConfig):
    """Customer job requests and the responses workers send to them."""

    default_auto_field = "django.db.models.BigAutoField"
    name = "jobs"

    def ready(self):
        from . import signals  # noqa: F401  (registers the signal receivers)
