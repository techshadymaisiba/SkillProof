from django.db import models
from django.utils.text import slugify


class SkillCategory(models.Model):
    """A trade or field of work, e.g. Plumbing or Electrical Services."""

    name = models.CharField(max_length=100, unique=True)
    slug = models.SlugField(
        max_length=110,
        unique=True,
        blank=True,
        help_text="Used in links. Leave blank to create it from the name.",
    )
    description = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["name"]
        verbose_name_plural = "skill categories"

    def __str__(self):
        return self.name

    def save(self, *args, **kwargs):
        if not self.slug:
            self.slug = slugify(self.name)
        super().save(*args, **kwargs)


class Skill(models.Model):
    """A specific service within a category, e.g. Leak detection under Plumbing."""

    # PROTECT: a category that still has skills cannot be deleted by accident.
    category = models.ForeignKey(
        SkillCategory,
        on_delete=models.PROTECT,
        related_name="skills",
    )
    name = models.CharField(max_length=100)
    slug = models.SlugField(max_length=110, blank=True)
    description = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["category__name", "name"]
        constraints = [
            models.UniqueConstraint(fields=["category", "name"], name="unique_skill_name_per_category"),
            models.UniqueConstraint(fields=["category", "slug"], name="unique_skill_slug_per_category"),
        ]

    def __str__(self):
        return self.name

    def save(self, *args, **kwargs):
        if not self.slug:
            self.slug = slugify(self.name)
        super().save(*args, **kwargs)
