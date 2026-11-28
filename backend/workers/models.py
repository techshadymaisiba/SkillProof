from django.conf import settings
from django.core.validators import MaxLengthValidator, MaxValueValidator, MinValueValidator
from django.db import models

from .validators import (
    validate_not_blank,
    validate_phone_number,
    validate_photo_extension,
    validate_photo_size,
)


class WorkerProfile(models.Model):
    """
    Professional information about a skilled worker.

    Login credentials, email and password stay on Django's User model; this
    model only holds what describes the person as a tradesperson.
    """

    class AvailabilityStatus(models.TextChoices):
        AVAILABLE = "available", "Available"
        BUSY = "busy", "Busy"
        UNAVAILABLE = "unavailable", "Unavailable"

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="worker_profile",
    )
    professional_name = models.CharField(
        max_length=100,
        validators=[validate_not_blank],
        help_text="The name customers know the worker by, e.g. a business name.",
    )
    profile_photo = models.ImageField(
        upload_to="worker_photos/",
        blank=True,
        validators=[validate_photo_extension, validate_photo_size],
        help_text="JPG, PNG or WebP, up to 2 MB.",
    )
    headline = models.CharField(
        max_length=150,
        blank=True,
        help_text="One-line summary, e.g. 'Residential electrician, 10 years'.",
    )
    bio = models.TextField(
        blank=True,
        validators=[MaxLengthValidator(2000)],
        help_text="Up to 2000 characters.",
    )
    location = models.CharField(max_length=100, blank=True)
    phone_number = models.CharField(
        max_length=20,
        blank=True,
        validators=[validate_phone_number],
    )
    years_of_experience = models.PositiveSmallIntegerField(
        default=0,
        validators=[MinValueValidator(0), MaxValueValidator(60)],
    )
    availability_status = models.CharField(
        max_length=20,
        choices=AvailabilityStatus.choices,
        default=AvailabilityStatus.AVAILABLE,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["professional_name"]

    def __str__(self):
        if self.location:
            return f"{self.professional_name} ({self.location})"
        return self.professional_name
