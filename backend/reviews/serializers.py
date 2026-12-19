from rest_framework import serializers

from .models import MAX_RATING, MIN_RATING, Review


def reviewer_name(user):
    """A first name if the customer gave one, otherwise just "Customer". Never the login name."""
    return (user.first_name or "").strip() or "Customer"


class ReviewSerializer(serializers.ModelSerializer):
    """How a review is shown to others. The customer's username and email are never included."""

    reviewer_name = serializers.SerializerMethodField()
    skill = serializers.CharField(source="job_request.skill.name", read_only=True)

    class Meta:
        model = Review
        fields = ["id", "rating", "comment", "reviewer_name", "skill", "created_at", "updated_at"]
        read_only_fields = fields

    def get_reviewer_name(self, review):
        return reviewer_name(review.customer)


class ReviewWriteSerializer(serializers.Serializer):
    rating = serializers.IntegerField(min_value=MIN_RATING, max_value=MAX_RATING)
    comment = serializers.CharField(max_length=1500, trim_whitespace=True)
