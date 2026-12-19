from django.core.validators import FileExtensionValidator
from django.urls import reverse
from rest_framework import serializers

from portfolio.constants import ALLOWED_IMAGE_EXTENSIONS
from portfolio.images import ImageRejected, process_upload

from .constants import MAX_COMPLETION_IMAGES
from .models import JobCompletion, JobCompletionImage


class CompletionImageSerializer(serializers.ModelSerializer):
    url = serializers.SerializerMethodField()

    class Meta:
        model = JobCompletionImage
        fields = ["id", "url", "uploaded_at"]
        read_only_fields = fields

    def get_url(self, image):
        # An access-checked address, never a file path.
        path = reverse("job-completion-image-file", args=[image.pk])
        request = self.context.get("request")
        return request.build_absolute_uri(path) if request else path


class CompletionSerializer(serializers.ModelSerializer):
    """One submission in a request's completion history, newest first."""

    status_label = serializers.CharField(source="get_status_display", read_only=True)
    images = CompletionImageSerializer(many=True, read_only=True)

    class Meta:
        model = JobCompletion
        fields = [
            "id", "description", "status", "status_label", "submitted_at",
            "responded_at", "rejection_reason", "images",
        ]
        read_only_fields = fields


class CompletionSubmitSerializer(serializers.Serializer):
    """Multipart form: `description` and up to five `images`."""

    description = serializers.CharField(max_length=2000, trim_whitespace=True)
    images = serializers.ListField(
        child=serializers.ImageField(
            validators=[FileExtensionValidator(allowed_extensions=ALLOWED_IMAGE_EXTENSIONS)]
        ),
        required=False,
        max_length=MAX_COMPLETION_IMAGES,
    )

    def validate_images(self, uploads):
        cleaned = []
        for upload in uploads:
            try:
                cleaned.append(process_upload(upload))  # re-encoded copy: no EXIF/GPS, proven image
            except ImageRejected as error:
                raise serializers.ValidationError(str(error))
        return cleaned


class CompletionRejectSerializer(serializers.Serializer):
    reason = serializers.CharField(max_length=1000, trim_whitespace=True)
