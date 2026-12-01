from django.core.exceptions import ValidationError

# Phone and photo validation now lives in accounts.validators (those fields
# moved to Account). Re-exported because migration 0001 still imports them.
from accounts.validators import (  # noqa: F401
    validate_phone_number,
    validate_photo_extension,
    validate_photo_size,
)


def validate_not_blank(value):
    """Reject values that are empty once whitespace is removed."""
    if not value or not value.strip():
        raise ValidationError("This field cannot be blank.")
