"""Rules for creating and editing a review. Everything is derived from the job itself."""

from django.db import IntegrityError, transaction

from jobs.models import JobRequest
from jobs.services import JobRuleError

from .models import MAX_RATING, MIN_RATING, Review


def _clean(rating, comment):
    # bool is an int subclass; True must not count as a rating of 1.
    if isinstance(rating, bool) or not isinstance(rating, int) or not MIN_RATING <= rating <= MAX_RATING:
        raise JobRuleError(f"The rating must be a whole number from {MIN_RATING} to {MAX_RATING}.")
    comment = (comment or "").strip()
    if not comment:
        raise JobRuleError("Write a short review.")
    if len(comment) > 1500:
        raise JobRuleError("Keep the review to 1500 characters or fewer.")
    return rating, comment


@transaction.atomic
def create_review(request_id, customer, rating, comment):
    rating, comment = _clean(rating, comment)
    job = JobRequest.objects.select_for_update().get(pk=request_id)
    if job.customer_id != customer.pk:
        raise JobRuleError("Only the customer who made this request can review it.")
    if job.status != JobRequest.Status.COMPLETED or job.assigned_worker_id is None:
        raise JobRuleError("You can review a job only after you have confirmed it was completed.")
    if Review.objects.filter(job_request=job).exists():
        raise JobRuleError("You have already reviewed this job.")
    try:
        with transaction.atomic():
            # customer and worker come from the job, never from the caller.
            return Review.objects.create(
                job_request=job, customer=job.customer, worker=job.assigned_worker, rating=rating, comment=comment
            )
    except IntegrityError:  # a simultaneous second submission lost the race
        raise JobRuleError("You have already reviewed this job.")


@transaction.atomic
def update_review(request_id, customer, rating, comment):
    rating, comment = _clean(rating, comment)
    review = Review.objects.select_for_update().filter(job_request_id=request_id, customer=customer).first()
    if review is None:
        raise JobRuleError("There is no review of yours to change.")
    review.rating = rating
    review.comment = comment
    review.save(update_fields=["rating", "comment", "updated_at"])
    return review
