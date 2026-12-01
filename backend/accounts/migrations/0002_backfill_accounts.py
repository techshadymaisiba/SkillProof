from django.conf import settings
from django.db import migrations

# Frozen string values on purpose: migrations must keep working even if the
# application's role/status definitions change later.
ROLE_WORKER, ROLE_CUSTOMER, ROLE_ADMIN = "worker", "customer", "admin"
STATUS_ACTIVE, STATUS_DEACTIVATED = "active", "deactivated"


def create_accounts_for_existing_users(apps, schema_editor):
    """
    Give every pre-existing User an Account, and carry over the contact fields
    that used to live on WorkerProfile (phone, photo, location).

    Role: a user with a worker profile is a WORKER, otherwise superusers are
    ADMIN and everyone else is CUSTOMER. Inactive users become DEACTIVATED.
    """
    User = apps.get_model(*settings.AUTH_USER_MODEL.split("."))
    Account = apps.get_model("accounts", "Account")
    WorkerProfile = apps.get_model("workers", "WorkerProfile")

    for user in User.objects.filter(account__isnull=True):
        profile = WorkerProfile.objects.filter(user=user).first()
        if profile is not None:
            role = ROLE_WORKER
        elif user.is_superuser:
            role = ROLE_ADMIN
        else:
            role = ROLE_CUSTOMER

        Account.objects.create(
            user=user,
            role=role,
            account_status=STATUS_ACTIVE if user.is_active else STATUS_DEACTIVATED,
            phone_number=profile.phone_number if profile else "",
            location=profile.location if profile else "",
            profile_photo=profile.profile_photo.name if profile and profile.profile_photo else "",
        )


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0001_initial"),
        # Must run while WorkerProfile still has phone/photo/location.
        ("workers", "0001_initial"),
    ]

    operations = [
        migrations.RunPython(create_accounts_for_existing_users, migrations.RunPython.noop),
    ]
