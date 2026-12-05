from django.apps import AppConfig


class SkillsConfig(AppConfig):
    """The shared catalogue of skill categories and skills that workers choose from."""

    default_auto_field = "django.db.models.BigAutoField"
    name = "skills"
