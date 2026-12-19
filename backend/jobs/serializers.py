from django.core.validators import FileExtensionValidator
from django.db import transaction
from django.urls import reverse
from django.utils import timezone
from rest_framework import serializers

from portfolio.constants import ALLOWED_IMAGE_EXTENSIONS
from portfolio.images import ImageRejected, process_upload
from reviews.serializers import ReviewSerializer
from skills.models import Skill
from workers.models import WorkerProfile

from . import services
from .completion_serializers import CompletionSerializer
from .constants import MAX_IMAGES_PER_REQUEST
from .models import JobRequest, JobRequestImage, JobResponse


def image_url(request, image):
    """The access-checked address of a reference photograph (never a file path)."""
    path = reverse("job-image-file", args=[image.pk])
    return request.build_absolute_uri(path) if request else path


# --- small read-only building blocks ----------------------------------------------


class SkillBriefSerializer(serializers.ModelSerializer):
    category = serializers.CharField(source="category.name", read_only=True)

    class Meta:
        model = Skill
        fields = ["id", "name", "category"]
        read_only_fields = fields


class WorkerBriefSerializer(serializers.ModelSerializer):
    class Meta:
        model = WorkerProfile
        fields = ["id", "professional_name", "headline"]
        read_only_fields = fields


class JobImageSerializer(serializers.ModelSerializer):
    url = serializers.SerializerMethodField()

    class Meta:
        model = JobRequestImage
        fields = ["id", "url", "caption", "uploaded_at"]
        read_only_fields = fields

    def get_url(self, image):
        return image_url(self.context.get("request"), image)


# --- requests: output -------------------------------------------------------------


class JobRequestListSerializer(serializers.ModelSerializer):
    """The compact form used in lists. Customer-private details are not included."""

    skill = SkillBriefSerializer(read_only=True)
    status_label = serializers.CharField(source="get_status_display", read_only=True)
    type_label = serializers.CharField(source="get_request_type_display", read_only=True)
    assigned_worker = WorkerBriefSerializer(read_only=True)

    class Meta:
        model = JobRequest
        fields = [
            "id", "title", "skill", "location", "preferred_date", "budget_min", "budget_max",
            "request_type", "type_label", "status", "status_label", "assigned_worker",
            "created_at",
        ]
        read_only_fields = fields


class CustomerJobListSerializer(JobRequestListSerializer):
    response_count = serializers.SerializerMethodField()

    class Meta(JobRequestListSerializer.Meta):
        fields = JobRequestListSerializer.Meta.fields + ["response_count"]
        read_only_fields = fields

    def get_response_count(self, job):
        # Responses still in play (pending or accepted); set by the view's annotation.
        return getattr(job, "live_response_count", 0)


class CustomerJobDetailSerializer(CustomerJobListSerializer):
    images = JobImageSerializer(many=True, read_only=True)
    completions = CompletionSerializer(many=True, read_only=True)
    can_edit = serializers.SerializerMethodField()
    can_cancel = serializers.SerializerMethodField()
    review = serializers.SerializerMethodField()
    can_review = serializers.SerializerMethodField()

    class Meta(CustomerJobListSerializer.Meta):
        fields = CustomerJobListSerializer.Meta.fields + [
            "description", "images", "completions", "can_edit", "can_cancel",
            "review", "can_review", "completed_at", "updated_at",
        ]
        read_only_fields = fields

    def get_review(self, job):
        review = getattr(job, "review", None)
        return ReviewSerializer(review, context=self.context).data if review else None

    def get_can_review(self, job):
        return (
            job.status == JobRequest.Status.COMPLETED
            and job.assigned_worker_id is not None
            and getattr(job, "review", None) is None
        )

    def get_can_cancel(self, job):
        return job.status in services.LIVE_STATUSES

    def get_can_edit(self, job):
        return job.status in services.LIVE_STATUSES


class WorkerJobListSerializer(JobRequestListSerializer):
    """What a worker sees of a request: no customer identity or contact details."""

    my_response_status = serializers.SerializerMethodField()

    class Meta(JobRequestListSerializer.Meta):
        fields = [f for f in JobRequestListSerializer.Meta.fields if f != "assigned_worker"] + [
            "my_response_status"
        ]
        read_only_fields = fields

    def get_my_response_status(self, job):
        mine = getattr(job, "my_responses", None)
        return mine[0].status if mine else None


class WorkerJobDetailSerializer(WorkerJobListSerializer):
    images = JobImageSerializer(many=True, read_only=True)
    my_response = serializers.SerializerMethodField()
    can_respond = serializers.SerializerMethodField()
    is_assigned_to_me = serializers.SerializerMethodField()
    can_submit_completion = serializers.SerializerMethodField()
    completions = serializers.SerializerMethodField()
    review = serializers.SerializerMethodField()

    class Meta(WorkerJobListSerializer.Meta):
        fields = WorkerJobListSerializer.Meta.fields + [
            "description", "images", "my_response", "can_respond", "is_assigned_to_me",
            "can_submit_completion", "completions", "review", "completed_at",
        ]
        read_only_fields = fields

    def get_review(self, job):
        # The customer's feedback is shown to the worker who did the job, and to no other worker.
        review = getattr(job, "review", None)
        if review is None or not self.get_is_assigned_to_me(job):
            return None
        return ReviewSerializer(review, context=self.context).data

    def get_my_response(self, job):
        mine = getattr(job, "my_responses", None)
        return JobResponseSerializer(mine[0], context=self.context).data if mine else None

    def get_can_respond(self, job):
        return job.status in services.LIVE_STATUSES and not getattr(job, "my_responses", None)

    def get_is_assigned_to_me(self, job):
        worker = self.context.get("worker")
        return bool(worker and job.assigned_worker_id == worker.pk)

    def get_can_submit_completion(self, job):
        return self.get_is_assigned_to_me(job) and job.status == JobRequest.Status.ACCEPTED

    def get_completions(self, job):
        # Only the assigned worker sees the completion history, never other workers.
        if not self.get_is_assigned_to_me(job):
            return []
        return CompletionSerializer(job.completions.all(), many=True, context=self.context).data


# --- requests: input --------------------------------------------------------------


def _check_budget(low, high):
    if low is not None and high is not None and low > high:
        raise serializers.ValidationError(
            {"budget_max": ["The maximum budget cannot be below the minimum."]}
        )


class JobRequestCreateSerializer(serializers.ModelSerializer):
    # The worker a DIRECT request is addressed to. Send nothing for an OPEN request.
    worker = serializers.PrimaryKeyRelatedField(
        queryset=WorkerProfile.objects.all(),
        source="assigned_worker",
        required=False,
        allow_null=True,
        write_only=True,
    )

    class Meta:
        model = JobRequest
        fields = [
            "title", "description", "skill", "location", "preferred_date",
            "budget_min", "budget_max", "request_type", "worker",
        ]

    def validate_preferred_date(self, value):
        if value and value < timezone.localdate():
            raise serializers.ValidationError("The preferred date cannot be in the past.")
        return value

    def validate(self, attrs):
        _check_budget(attrs.get("budget_min"), attrs.get("budget_max"))
        worker = attrs.get("assigned_worker")
        if attrs["request_type"] == JobRequest.RequestType.DIRECT:
            if worker is None:
                raise serializers.ValidationError({"worker": ["Choose the worker to send this request to."]})
            try:
                services.validate_direct_worker(worker, attrs["skill"])
            except services.JobRuleError as error:
                raise serializers.ValidationError({"worker": [str(error)]})
        elif worker is not None:
            raise serializers.ValidationError({"worker": ["An open request is not addressed to a worker."]})
        return attrs

    def create(self, validated_data):
        direct = validated_data["request_type"] == JobRequest.RequestType.DIRECT
        validated_data["status"] = JobRequest.Status.PENDING if direct else JobRequest.Status.OPEN
        validated_data["customer"] = self.context["request"].user
        return super().create(validated_data)


class JobRequestUpdateSerializer(serializers.ModelSerializer):
    """What a customer may change. Skill, type, worker and status are fixed after creation."""

    class Meta:
        model = JobRequest
        fields = ["title", "description", "location", "preferred_date", "budget_min", "budget_max"]

    def validate_preferred_date(self, value):
        if value and value != self.instance.preferred_date and value < timezone.localdate():
            raise serializers.ValidationError("The preferred date cannot be in the past.")
        return value

    def validate(self, attrs):
        low = attrs.get("budget_min", self.instance.budget_min)
        high = attrs.get("budget_max", self.instance.budget_max)
        _check_budget(low, high)
        return attrs

    def to_internal_value(self, data):
        # Say so plainly instead of silently ignoring attempts to change locked fields.
        locked = {"skill", "request_type", "status", "customer", "assigned_worker", "worker"}
        sent = locked.intersection(getattr(data, "keys", lambda: [])())
        if sent:
            raise serializers.ValidationError(
                {name: ["This cannot be changed after the request is created."] for name in sent}
            )
        return super().to_internal_value(data)


class JobImageUploadSerializer(serializers.Serializer):
    """One photograph, as multipart form data: `image` and an optional `caption`."""

    image = serializers.ImageField(
        validators=[FileExtensionValidator(allowed_extensions=ALLOWED_IMAGE_EXTENSIONS)]
    )
    caption = serializers.CharField(max_length=200, required=False, allow_blank=True)

    def validate_image(self, uploaded):
        try:
            return process_upload(uploaded)  # a cleaned copy (no EXIF/GPS), or ImageRejected
        except ImageRejected as error:
            raise serializers.ValidationError(str(error))

    def create(self, validated_data):
        job = self.context["job"]
        with transaction.atomic():
            if job.images.count() >= MAX_IMAGES_PER_REQUEST:
                raise serializers.ValidationError(
                    {"image": [f"A request can have at most {MAX_IMAGES_PER_REQUEST} photographs."]}
                )
            return JobRequestImage.objects.create(
                job_request=job,
                image=validated_data["image"],
                caption=validated_data.get("caption", ""),
            )


# --- responses --------------------------------------------------------------------


class JobResponseSerializer(serializers.ModelSerializer):
    worker = WorkerBriefSerializer(read_only=True)
    status_label = serializers.CharField(source="get_status_display", read_only=True)

    class Meta:
        model = JobResponse
        fields = [
            "id", "job_request", "worker", "message", "proposed_price",
            "estimated_completion_days", "status", "status_label", "created_at", "updated_at",
        ]
        read_only_fields = fields


class MyResponseSerializer(JobResponseSerializer):
    """A worker's own response, with a summary of the request it answers."""

    request = WorkerJobListSerializer(source="job_request", read_only=True)

    class Meta(JobResponseSerializer.Meta):
        fields = JobResponseSerializer.Meta.fields + ["request"]
        read_only_fields = fields


class JobResponseWriteSerializer(serializers.ModelSerializer):
    class Meta:
        model = JobResponse
        fields = ["message", "proposed_price", "estimated_completion_days"]
