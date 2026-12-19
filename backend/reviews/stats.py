"""Rating figures come from the reviews themselves, every time. Nothing is stored or cached."""

from django.db.models import Avg, Count


def with_ratings(worker_queryset):
    """Annotate WorkerProfiles with rating_average (None when unreviewed) and rating_count."""
    return worker_queryset.annotate(
        rating_average=Avg("reviews__rating"), rating_count=Count("reviews", distinct=True)
    )


def rating_fields(profile):
    """(average rounded to one decimal or None, count) from an annotated profile."""
    average = getattr(profile, "rating_average", None)
    return (round(float(average), 1) if average is not None else None), getattr(profile, "rating_count", 0)
