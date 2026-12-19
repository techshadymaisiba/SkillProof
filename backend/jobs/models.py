from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.validators import MaxLengthValidator, MaxValueValidator, MinValueValidator
from django.db import models
from django.db.models import F, Q
from django.utils import timezone

from portfolio.storage import get_private_storage
from workers.models import WorkerProfile
from workers.validators import validate_not_blank


def request_image_path(instance, filename):
    return f"job_requests/{instance.job_request_id}/{filename}"


class JobRequest(models.Model):
    """
    Work a customer wants done.

    DIRECT requests are addressed to one worker (assigned_worker is set from the start).
    OPEN requests can be answered by any worker who lists the requested skill; for those,
    assigned_worker stays empty until the customer accepts a response.

    Status is changed only by the functions in services.py, never by editing the field.
    """

    class RequestType(models.TextChoices):
        DIRECT = "direct", "Direct"
        OPEN = "open", "Open"

    class Status(models.TextChoices):
        OPEN = "open", "Open"
        PENDING = "pending", "Pending"
        ACCEPTED = "accepted", "Accepted"
        # The worker says the work is done; only the customer can confirm it.
        AWAITING_CONFIRMATION = "awaiting_confirmation", "Awaiting confirmation"
        DECLINED = "declined", "Declined"
        CANCELLED = "cancelled", "Cancelled"
        COMPLETED = "completed", "Completed"

    customer = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="job_requests"
    )
    assigned_worker = models.ForeignKey(
        WorkerProfile, null=True, blank=True, on_delete=models.SET_NULL, related_name="assigned_jobs"
    )
    title = models.CharField(max_length=120, validators=[validate_not_blank])
    description = models.TextField(validators=[validate_not_blank, MaxLengthValidator(2000)])
    # PROTECT: a catalogue skill with requests against it cannot be deleted.
    skill = models.ForeignKey("skills.Skill", on_delete=models.PROTECT, related_name="job_requests")
    location = models.CharField(max_length=100, validators=[validate_not_blank])
    preferred_date = models.DateField(null=True, blank=True)
    # Optional. Customers are never required to state a budget.
    budget_min = models.DecimalField(
        max_digits=10, decimal_places=2, null=True, blank=True, validators=[MinValueValidator(0)]
    )
    budget_max = models.DecimalField(
        max_digits=10, decimal_places=2, null=True, blank=True, validators=[MinValueValidator(0)]
    )
    request_type = models.CharField(max_length=10, choices=RequestType.choices)
    status = models.CharField(max_length=30, choices=Status.choices, default=Status.OPEN)
    # Set only when the customer confirms delivery.
    completed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        constraints = [
            models.CheckConstraint(
                condition=Q(request_type="open") | Q(assigned_worker__isnull=False),
                name="direct_request_has_worker",
            ),
            models.CheckConstraint(
                condition=Q(budget_min__isnull=True)
                | Q(budget_max__isnull=True)
                | Q(budget_min__lte=F("budget_max")),
                name="budget_min_not_above_max",
            ),
        ]

    def __str__(self):
        return self.title

    def clean(self):
        super().clean()
        if self.request_type == self.RequestType.DIRECT and not self.assigned_worker_id:
            raise ValidationError({"assigned_worker": "A direct request must name a worker."})
        if (
            self.budget_min is not None
            and self.budget_max is not None
            and self.budget_min > self.budget_max
        ):
            raise ValidationError({"budget_max": "The maximum budget cannot be below the minimum."})
        if self.preferred_date and not self.pk and self.preferred_date < timezone.localdate():
            raise ValidationError({"preferred_date": "The preferred date cannot be in the past."})


class JobRequestImage(models.Model):
    """
    A reference photograph. It may show a customer's home, so it lives in private storage
    and is delivered only through an access-checked view.
    """

    job_request = models.ForeignKey(JobRequest, on_delete=models.CASCADE, related_name="images")
    image = models.ImageField(upload_to=request_image_path, storage=get_private_storage)
    caption = models.CharField(max_length=200, blank=True)
    uploaded_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["id"]

    def __str__(self):
        return f"Photo {self.pk} of {self.job_request.title}"


class JobResponse(models.Model):
    """A worker's reply to a request: a message and, optionally, a price and timescale."""

    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        ACCEPTED = "accepted", "Accepted"
        DECLINED = "declined", "Declined"
        WITHDRAWN = "withdrawn", "Withdrawn"

    job_request = models.ForeignKey(JobRequest, on_delete=models.CASCADE, related_name="responses")
    worker = models.ForeignKey(WorkerProfile, on_delete=models.CASCADE, related_name="job_responses")
    message = models.TextField(validators=[validate_not_blank, MaxLengthValidator(1500)])
    proposed_price = models.DecimalField(
        max_digits=10, decimal_places=2, null=True, blank=True, validators=[MinValueValidator(0)]
    )
    estimated_completion_days = models.PositiveSmallIntegerField(
        null=True, blank=True, validators=[MinValueValidator(1), MaxValueValidator(365)]
    )
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        constraints = [
            # One live (pending or accepted) response per worker per request. A worker
            # who withdrew or was declined may not respond again, but the history stays.
            models.UniqueConstraint(
                fields=["job_request", "worker"],
                condition=Q(status__in=["pending", "accepted"]),
                name="one_active_response_per_worker",
            ),
            # Never two accepted responses for one request, even under concurrent requests.
            models.UniqueConstraint(
                fields=["job_request"],
                condition=Q(status="accepted"),
                name="one_accepted_response_per_request",
            ),
        ]

    def __str__(self):
        return f"{self.worker} -> {self.job_request}"


def completion_image_path(instance, filename):
    return f"job_completions/{instance.completion_id}/{filename}"


class JobCompletion(models.Model):
    """
    One submission by the assigned worker saying the agreed work is finished.

    A request can have several over time (the history): a rejected submission stays on
    record, and the worker may submit again. Never edited after the customer responds.
    """

    class Status(models.TextChoices):
        SUBMITTED = "submitted", "Awaiting the customer"
        CONFIRMED = "confirmed", "Confirmed by the customer"
        REJECTED = "rejected", "Rejected by the customer"

    job_request = models.ForeignKey(JobRequest, on_delete=models.CASCADE, related_name="completions")
    submitted_by = models.ForeignKey(
        WorkerProfile, on_delete=models.PROTECT, related_name="completion_submissions"
    )
    description = models.TextField(validators=[validate_not_blank, MaxLengthValidator(2000)])
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.SUBMITTED)
    submitted_at = models.DateTimeField(auto_now_add=True)
    responded_at = models.DateTimeField(null=True, blank=True)
    rejection_reason = models.TextField(blank=True, validators=[MaxLengthValidator(1000)])

    class Meta:
        ordering = ["-submitted_at", "-id"]
        constraints = [
            # Only one submission can be waiting for the customer at a time.
            models.UniqueConstraint(
                fields=["job_request"],
                condition=Q(status="submitted"),
                name="one_open_completion_per_request",
            ),
            # A request is confirmed at most once.
            models.UniqueConstraint(
                fields=["job_request"],
                condition=Q(status="confirmed"),
                name="one_confirmed_completion_per_request",
            ),
        ]

    def __str__(self):
        return f"Completion of {self.job_request} ({self.status})"


class JobCompletionImage(models.Model):
    """Evidence photograph for a completion. Private storage, like other job photographs."""

    completion = models.ForeignKey(JobCompletion, on_delete=models.CASCADE, related_name="images")
    image = models.ImageField(upload_to=completion_image_path, storage=get_private_storage)
    uploaded_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["id"]
