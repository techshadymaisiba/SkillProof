from django.conf import settings
from django.db.models.signals import post_save
from django.dispatch import receiver

from .choices import Role
from .models import Account


@receiver(post_save, sender=settings.AUTH_USER_MODEL)
def create_account_for_new_user(sender, instance, created, raw=False, **kwargs):
    """Every User gets exactly one Account. Superusers start as administrators."""
    if created and not raw:
        role = Role.ADMIN if instance.is_superuser else Role.CUSTOMER
        Account.objects.create(user=instance, role=role)
