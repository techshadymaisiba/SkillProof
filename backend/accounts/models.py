from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models

from .choices import AccountStatus, Role
from .validators import (
    validate_phone_number,
    validate_photo_extension,
    validate_photo_size,
)


class Account(models.Model):
    """
    Application-level identity attached to Django's User.

    The User model keeps credentials (username, email, password). This model
    keeps who the person is on SkillProof: their role, contact details and
    account status. Professional details live on workers.WorkerProfile.

    An Account is created automatically for every new User (see signals.py).
    """

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="account",
    )
    role = models.CharField(
        max_length=20,
        choices=Role.choices,
        default=Role.CUSTOMER,
    )
    account_status = models.CharField(
        max_length=20,
        choices=AccountStatus.choices,
        default=AccountStatus.ACTIVE,
    )
    phone_number = models.CharField(
        max_length=20,
        blank=True,
        validators=[validate_phone_number],
    )
    profile_photo = models.ImageField(
        upload_to="account_photos/",
        blank=True,
        validators=[validate_photo_extension, validate_photo_size],
        help_text="JPG, PNG or WebP, up to 2 MB.",
    )
    location = models.CharField(max_length=100, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["user__username"]

    def __str__(self):
        return f"{self.user.get_username()} ({self.get_role_display()})"

    @property
    def is_active_account(self):
        """True only for accounts in good standing."""
        return self.account_status == AccountStatus.ACTIVE

    def clean(self):
        super().clean()
        # A worker profile only makes sense for a WORKER; don't let the role
        # change underneath an existing profile.
        if (
            self.user_id
            and self.role != Role.WORKER
            and hasattr(self.user, "worker_profile")
        ):
            raise ValidationError(
                {"role": "This user has a worker profile, so the role must stay Worker."}
            )

    def save(self, *args, **kwargs):
        super().save(*args, **kwargs)
        # account_status is the source of truth. Mirror it onto User.is_active
        # so Django and the JWT library refuse login, token refresh and
        # authenticated requests for suspended or deactivated accounts.
        should_be_active = self.is_active_account
        if self.user.is_active != should_be_active:
            self.user.is_active = should_be_active
            self.user.save(update_fields=["is_active"])
