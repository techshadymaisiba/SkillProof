import re

from django.core.exceptions import ValidationError
from django.core.validators import FileExtensionValidator

MAX_PHOTO_SIZE_MB = 2
ALLOWED_PHOTO_EXTENSIONS = ["jpg", "jpeg", "png", "webp"]

# Spaces, dashes, dots and brackets are allowed for readability, then ignored.
_PHONE_SEPARATORS = re.compile(r"[\s\-().]")
_PHONE_PATTERN = re.compile(r"^\+?\d{7,15}$")


def validate_not_blank(value):
    """Reject values that are empty once whitespace is removed."""
    if not value or not value.strip():
        raise ValidationError("This field cannot be blank.")


def validate_phone_number(value):
    """
    Accept an optional leading '+' followed by 7 to 15 digits (the E.164
    maximum), allowing common separators such as spaces and dashes.
    """
    digits = _PHONE_SEPARATORS.sub("", value)
    if not _PHONE_PATTERN.match(digits):
        raise ValidationError(
            "Enter a valid phone number, for example +254 712 345 678."
        )


def validate_photo_size(file):
    if file.size > MAX_PHOTO_SIZE_MB * 1024 * 1024:
        raise ValidationError(
            f"Profile photo must be {MAX_PHOTO_SIZE_MB} MB or smaller."
        )


validate_photo_extension = FileExtensionValidator(
    allowed_extensions=ALLOWED_PHOTO_EXTENSIONS
)
