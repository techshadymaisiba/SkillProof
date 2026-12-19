from django.db import transaction
from django.db.models.signals import post_delete
from django.dispatch import receiver

from .models import JobCompletionImage, JobRequestImage


@receiver(post_delete, sender=JobRequestImage)
@receiver(post_delete, sender=JobCompletionImage)
def delete_image_file(sender, instance, **kwargs):
    name = instance.image.name
    storage = instance.image.storage
    if name:
        transaction.on_commit(lambda: storage.delete(name))
