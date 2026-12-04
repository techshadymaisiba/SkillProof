"""
Serializers for worker profiles.

WorkerProfile stores the professional identity (name, headline, bio, experience,
availability). The contact details shown with a profile (location, phone, photo)
belong to the worker's Account, so they are read from, and written to, the
account here instead of being duplicated on the profile.

Two views of a profile:
  - WorkerProfileSerializer: what the worker sees and edits (includes the private
    phone number).
  - PublicWorkerProfileSerializer: read-only, what anyone may see. It contains no
    credentials, no email, no username, no phone number and no account status.
"""

from django.db import transaction
from rest_framework import serializers

from accounts.validators import (
    validate_phone_number,
    validate_photo_extension,
    validate_photo_size,
)

from .models import WorkerProfile


class WorkerProfileSerializer(serializers.ModelSerializer):
    availability_label = serializers.CharField(
        source="get_availability_status_display", read_only=True
    )

    # Account-owned fields, edited together with the profile.
    location = serializers.CharField(
        source="user.account.location", max_length=100, required=False, allow_blank=True
    )
    phone_number = serializers.CharField(
        source="user.account.phone_number",
        max_length=20,
        required=False,
        allow_blank=True,
        validators=[validate_phone_number],
    )
    # allow_null lets a client clear the photo (send an empty value).
    profile_photo = serializers.ImageField(
        source="user.account.profile_photo",
        required=False,
        allow_null=True,
        validators=[validate_photo_extension, validate_photo_size],
    )

    class Meta:
        model = WorkerProfile
        fields = [
            "id",
            "professional_name",
            "headline",
            "bio",
            "years_of_experience",
            "availability_status",
            "availability_label",
            "location",
            "phone_number",
            "profile_photo",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "created_at", "updated_at"]

    def create(self, validated_data):
        # The owner always comes from the authenticated request, never from the payload.
        user = self.context["request"].user
        account_data = self._pop_account_data(validated_data)
        with transaction.atomic():
            profile = WorkerProfile.objects.create(user=user, **validated_data)
            old_photo = self._apply_account_data(user.account, account_data)
        self._discard_file(user.account, old_photo)
        return profile

    def update(self, instance, validated_data):
        account_data = self._pop_account_data(validated_data)
        with transaction.atomic():
            for attr, value in validated_data.items():
                setattr(instance, attr, value)
            instance.save()
            old_photo = self._apply_account_data(instance.user.account, account_data)
        self._discard_file(instance.user.account, old_photo)
        return instance

    @staticmethod
    def _pop_account_data(validated_data):
        return validated_data.pop("user", {}).get("account", {})

    @staticmethod
    def _apply_account_data(account, data):
        """Save contact fields on the account. Returns the replaced photo's name, if any."""
        if not data:
            return None
        previous = account.profile_photo.name if "profile_photo" in data else None
        for attr, value in data.items():
            if attr == "profile_photo" and value is None:
                value = ""  # clearing the photo
            setattr(account, attr, value)
        account.save()
        return previous

    @staticmethod
    def _discard_file(account, previous_name):
        """Remove a replaced or cleared photo from storage so files don't pile up."""
        if previous_name and previous_name != account.profile_photo.name:
            account.profile_photo.storage.delete(previous_name)


class PublicWorkerProfileSerializer(serializers.ModelSerializer):
    availability_label = serializers.CharField(
        source="get_availability_status_display", read_only=True
    )
    location = serializers.CharField(source="user.account.location", read_only=True)
    profile_photo = serializers.ImageField(source="user.account.profile_photo", read_only=True)

    class Meta:
        model = WorkerProfile
        fields = [
            "id",
            "professional_name",
            "headline",
            "bio",
            "years_of_experience",
            "availability_status",
            "availability_label",
            "location",
            "profile_photo",
        ]
        read_only_fields = fields
