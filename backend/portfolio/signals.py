from django.db import transaction
from django.db.models.signals import post_delete
from django.dispatch import receiver

from workers.models import WorkerSkill

from .models import ProjectImage, ProjectSkill


@receiver(post_delete, sender=ProjectImage)
def delete_image_file(sender, instance, **kwargs):
    """Remove the file when its record goes (including when a whole project is deleted)."""
    name = instance.image.name
    storage = instance.image.storage
    if name:
        transaction.on_commit(lambda: storage.delete(name))


@receiver(post_delete, sender=WorkerSkill)
def drop_project_links_for_removed_skill(sender, instance, **kwargs):
    """
    If a worker removes a skill from their profile, projects stop listing it, so a
    project never shows a skill the worker no longer claims.
    """
    ProjectSkill.objects.filter(
        project__worker_id=instance.worker_id, skill_id=instance.skill_id
    ).delete()
