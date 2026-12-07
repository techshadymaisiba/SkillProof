import os

from django.conf import settings
from django.core.files.storage import FileSystemStorage


class PrivateMediaStorage(FileSystemStorage):
    """
    Files that must never be reachable by a URL of their own.

    Unlike the default media storage, nothing serves this folder. Files are read back
    through the portfolio image view, which decides who may see each one. The location
    is read from settings on every use so tests can point it somewhere temporary.
    """

    @property
    def base_location(self):
        return str(settings.PRIVATE_MEDIA_ROOT)

    @property
    def location(self):
        return os.path.abspath(self.base_location)

    def url(self, name):
        # There is deliberately no public address. (Empty, not an error, so the Django
        # admin's file widget can still render.)
        return ""


def get_private_storage():
    return PrivateMediaStorage()
