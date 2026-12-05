from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.validators import MaxLengthValidator, MaxValueValidator, MinValueValidator
from django.db import models

from accounts.choices import Role

from .validators import validate_not_blank


class WorkerProfile(models.Model):
    """
    Professional information about a skilled worker.

    Identity and contact details (phone, photo, location) and the account's
    role and status live on accounts.Account. Only users whose role is WORKER
    can have a profile. This model holds what describes the person as a
    tradesperson.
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
    years_of_experience = models.PositiveSmallIntegerField(
        default=0,
        validators=[MinValueValidator(0), MaxValueValidator(60)],
    )
    availability_status = models.CharField(
        max_length=20,
        choices=AvailabilityStatus.choices,
        default=AvailabilityStatus.AVAILABLE,
    )
    # The services this worker offers, through WorkerSkill (which holds their own
    # experience and proficiency for each one).
    skills = models.ManyToManyField(
        "skills.Skill",
        through="WorkerSkill",
        related_name="workers",
        blank=True,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["professional_name"]

    def __str__(self):
        account = getattr(self.user, "account", None)
        if account and account.location:
            return f"{self.professional_name} ({account.location})"
        return self.professional_name

    def clean(self):
        super().clean()
        if self.user_id:
            account = getattr(self.user, "account", None)
            if account is None or account.role != Role.WORKER:
                raise ValidationError(
                    {"user": "Only users with the Worker role can have a worker profile."}
                )


class WorkerSkill(models.Model):
    """
    A skill a worker says they offer, with their own optional description of it.

    Experience and proficiency are self-reported. Nothing here is verified.
    """

    class Proficiency(models.TextChoices):
        BEGINNER = "beginner", "Beginner"
        INTERMEDIATE = "intermediate", "Intermediate"
        ADVANCED = "advanced", "Advanced"
        EXPERT = "expert", "Expert"

    # CASCADE: deleting a worker's profile removes their skill selections with it.
    worker = models.ForeignKey(
        WorkerProfile,
        on_delete=models.CASCADE,
        related_name="worker_skills",
    )
    # PROTECT: a catalogue skill that workers use cannot be deleted, so no worker
    # is ever left with a broken or silently vanished selection.
    skill = models.ForeignKey(
        "skills.Skill",
        on_delete=models.PROTECT,
        related_name="worker_skills",
    )
    experience_years = models.PositiveSmallIntegerField(
        null=True,
        blank=True,
        validators=[MinValueValidator(0), MaxValueValidator(60)],
        help_text="Optional. Years the worker has practised this skill.",
    )
    proficiency_level = models.CharField(
        max_length=20,
        choices=Proficiency.choices,
        blank=True,
        help_text="Optional. The worker's own assessment, not independently verified.",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["skill__category__name", "skill__name"]
        constraints = [
            models.UniqueConstraint(fields=["worker", "skill"], name="unique_worker_skill"),
        ]

    def __str__(self):
        return f"{self.worker.professional_name}: {self.skill.name}"
