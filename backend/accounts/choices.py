"""Central definitions for roles and account statuses. Import from here."""

from django.db import models


class Role(models.TextChoices):
    WORKER = "worker", "Worker"
    CUSTOMER = "customer", "Customer"
    ADMIN = "admin", "Administrator"


class AccountStatus(models.TextChoices):
    ACTIVE = "active", "Active"
    SUSPENDED = "suspended", "Suspended"
    DEACTIVATED = "deactivated", "Deactivated"


# Roles a visitor may choose for themselves when registering publicly.
# ADMIN is deliberately absent: administrators are never self-registered.
SELF_REGISTRATION_ROLES = (Role.WORKER, Role.CUSTOMER)
