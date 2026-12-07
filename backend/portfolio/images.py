"""Checking and cleaning uploaded project photographs."""

import uuid
from io import BytesIO

from django.core.files.base import ContentFile
from PIL import Image, ImageOps, UnidentifiedImageError

from .constants import MAX_IMAGE_DIMENSION, MAX_IMAGE_MB, MAX_IMAGE_PIXELS

# Pillow format name -> (file extension, how to save it)
FORMATS = {
    "JPEG": (".jpg", {"quality": 85, "optimize": True}),
    "PNG": (".png", {"optimize": True}),
    "WEBP": (".webp", {"quality": 85}),
}


class ImageRejected(ValueError):
    """The upload is not an acceptable photograph. The message is safe to show to the user."""


def process_upload(uploaded):
    """
    Validate an uploaded photograph and return a clean copy as a ContentFile.

    The copy is re-encoded from the decoded pixels, which:
      - proves the bytes really are a JPEG, PNG or WebP image (not just named like one);
      - removes EXIF metadata, including the GPS position phones embed in photos, so
        a worker's job sites and customers' homes are not revealed;
      - applies the camera's rotation, and limits the longest side to
        MAX_IMAGE_DIMENSION pixels;
      - gives the file a random name, so stored names cannot be guessed.
    """
    if uploaded.size > MAX_IMAGE_MB * 1024 * 1024:
        raise ImageRejected(f"Each photograph must be {MAX_IMAGE_MB} MB or smaller.")

    try:
        uploaded.seek(0)
        probe = Image.open(uploaded)
        image_format = probe.format
        if image_format not in FORMATS:
            raise ImageRejected("Only JPG, PNG or WebP photographs can be uploaded.")
        width, height = probe.size
        if width * height > MAX_IMAGE_PIXELS:
            raise ImageRejected("That photograph has too many pixels. Please use a smaller one.")

        uploaded.seek(0)
        image = Image.open(uploaded)
        image.load()
    except ImageRejected:
        raise
    except (UnidentifiedImageError, OSError, SyntaxError, Image.DecompressionBombError, ValueError):
        raise ImageRejected("That file is not a readable image.")

    image = ImageOps.exif_transpose(image)  # honour the camera's rotation, then drop the tag
    if max(image.size) > MAX_IMAGE_DIMENSION:
        image.thumbnail((MAX_IMAGE_DIMENSION, MAX_IMAGE_DIMENSION), Image.LANCZOS)

    extension, options = FORMATS[image_format]
    if image_format == "JPEG" and image.mode not in ("RGB", "L"):
        image = image.convert("RGB")

    buffer = BytesIO()
    image.save(buffer, format=image_format, **options)  # no exif= argument: metadata is dropped
    return ContentFile(buffer.getvalue(), name=f"{uuid.uuid4().hex}{extension}")
