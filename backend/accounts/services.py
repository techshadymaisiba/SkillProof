from django.contrib.auth import get_user_model
from django.db import transaction

User = get_user_model()


def register_user(*, username, email, password, role):
    """
    Create a User (password hashed by Django) and set the role on the Account
    that is created automatically alongside it. All or nothing.

    Callers must only pass a role from SELF_REGISTRATION_ROLES; the API
    serializer enforces this.
    """
    with transaction.atomic():
        user = User.objects.create_user(username=username, email=email, password=password)
        account = user.account
        account.role = role
        account.save(update_fields=["role", "updated_at"])
    return user
