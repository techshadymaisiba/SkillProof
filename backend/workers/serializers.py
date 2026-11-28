"""
Serializer foundation for the future worker API.

Not wired to any view or URL yet: Phase 2 deliberately exposes no worker
endpoints. It exists so the API layer has a clear, tested starting point.
"""

from rest_framework import serializers

from .models import WorkerProfile


class WorkerProfileSerializer(serializers.ModelSerializer):
    class Meta:
        model = WorkerProfile
        fields = [
            "id",
            "professional_name",
            "profile_photo",
            "headline",
            "bio",
            "location",
            "phone_number",
            "years_of_experience",
            "availability_status",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "created_at", "updated_at"]
