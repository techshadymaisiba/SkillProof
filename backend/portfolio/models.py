from django.core.exceptions import ValidationError
from django.core.validators import MaxLengthValidator
from django.db import models
from django.utils import timezone

from workers.models import WorkerProfile
from workers.validators import validate_not_blank

from .storage import get_private_storage


def validate_not_in_future(value):
    if value > timezone.localdate():
        raise ValidationError("The completion date cannot be in the future.")


def project_image_path(instance, filename):
    return f"projects/{instance.project_id}/{filename}"


class PortfolioProject(models.Model):
    """
    A piece of work a worker says they completed.

    A project documents work. It is the worker's own account and is never presented
    as verified.
    """

    class Visibility(models.TextChoices):
        PUBLIC = "public", "Public"
        PRIVATE = "private", "Private"

    worker = models.ForeignKey(WorkerProfile, on_delete=models.CASCADE, related_name="projects")
    title = models.CharField(max_length=120, validators=[validate_not_blank])
    description = models.TextField(
        validators=[validate_not_blank, MaxLengthValidator(2000)],
        help_text="What work was performed.",
    )
    problem_statement = models.TextField(
        validators=[validate_not_blank, MaxLengthValidator(1500)],
        help_text="The problem or task that needed solving.",
    )
    solution_description = models.TextField(
        validators=[validate_not_blank, MaxLengthValidator(1500)],
        help_text="What the worker did to solve it.",
    )
    completion_date = models.DateField(validators=[validate_not_in_future])
    location = models.CharField(max_length=100, blank=True)
    # Private by default: nothing becomes public until the worker chooses to publish it.
    visibility = models.CharField(
        max_length=10, choices=Visibility.choices, default=Visibility.PRIVATE
    )
    skills = models.ManyToManyField(
        "skills.Skill", through="ProjectSkill", related_name="portfolio_projects", blank=True
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-completion_date", "-created_at"]

    def __str__(self):
        return self.title


class ProjectSkill(models.Model):
    """A skill used on a project. It must be one of the worker's own skills (see the serializer)."""

    project = models.ForeignKey(PortfolioProject, on_delete=models.CASCADE, related_name="project_skills")
    skill = models.ForeignKey("skills.Skill", on_delete=models.PROTECT, related_name="project_skills")

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["project", "skill"], name="unique_project_skill"),
        ]

    def __str__(self):
        return f"{self.project.title}: {self.skill.name}"


class ProjectImage(models.Model):
    """
    A photograph of the work. Stored in private storage, never under the public media
    folder, and delivered only through an access-checked view.
    """

    project = models.ForeignKey(PortfolioProject, on_delete=models.CASCADE, related_name="images")
    image = models.ImageField(upload_to=project_image_path, storage=get_private_storage)
    caption = models.CharField(max_length=200, blank=True)
    display_order = models.PositiveSmallIntegerField(default=0)
    uploaded_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["display_order", "id"]

    def __str__(self):
        return f"Photo {self.pk} of {self.project.title}"
