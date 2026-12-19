from django.conf import settings
from django.core.validators import MaxLengthValidator, MaxValueValidator, MinValueValidator
from django.db import models
from django.db.models import Q

from jobs.models import JobRequest
from workers.models import WorkerProfile
from workers.validators import validate_not_blank

MIN_RATING = 1
MAX_RATING = 5


class Review(models.Model):
    """
    A customer's rating and written review of one completed job.

    One review per job (the OneToOne link enforces it in the database). `customer` and
    `worker` are always copied from the job by reviews.services, never taken from a
    request, so a review cannot be attached to someone else's work. Average ratings are
    computed from these rows with aggregation; no average is stored anywhere.
    """

    job_request = models.OneToOneField(JobRequest, on_delete=models.CASCADE, related_name="review")
    customer = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="reviews_written")
    worker = models.ForeignKey(WorkerProfile, on_delete=models.CASCADE, related_name="reviews")
    rating = models.PositiveSmallIntegerField(
        validators=[MinValueValidator(MIN_RATING), MaxValueValidator(MAX_RATING)]
    )
    comment = models.TextField(validators=[validate_not_blank, MaxLengthValidator(1500)])
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        constraints = [
            models.CheckConstraint(
                condition=Q(rating__gte=MIN_RATING) & Q(rating__lte=MAX_RATING),
                name="review_rating_between_1_and_5",
            ),
        ]

    def __str__(self):
        return f"{self.rating}/5 for {self.worker}"
