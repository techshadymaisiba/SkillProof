from django.apps import AppConfig


class AccountsConfig(AppConfig):
    """
    Home for user accounts, authentication and roles.

    Intentionally empty in Phase 2: SkillProof uses Django's built-in User
    model for now, and this app is where account behaviour will live later.
    """

    default_auto_field = "django.db.models.BigAutoField"
    name = "accounts"
