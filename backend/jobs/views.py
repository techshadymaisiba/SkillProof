import mimetypes

from django.db.models import Count, Prefetch, Q
from django.http import FileResponse, Http404
from rest_framework import status
from rest_framework.exceptions import APIException, NotFound, PermissionDenied
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from accounts.choices import Role
from accounts.permissions import IsActiveAccount, IsCustomer, IsWorker
from workers.models import WorkerProfile

from . import services
from .models import JobRequest, JobRequestImage, JobResponse
from .serializers import (
    CustomerJobDetailSerializer,
    CustomerJobListSerializer,
    JobImageSerializer,
    JobImageUploadSerializer,
    JobRequestCreateSerializer,
    JobRequestUpdateSerializer,
    JobResponseSerializer,
    JobResponseWriteSerializer,
    MyResponseSerializer,
    WorkerJobDetailSerializer,
    WorkerJobListSerializer,
)


class Conflict(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_detail = "That action is not allowed in the current state."
    default_code = "conflict"


def rule(func, *args, **kwargs):
    """Run a services.* action, turning a broken business rule into a 409 response."""
    try:
        return func(*args, **kwargs)
    except services.JobRuleError as error:
        raise Conflict(str(error))


class CustomerView(APIView):
    permission_classes = [IsAuthenticated, IsActiveAccount, IsCustomer]

    def own_requests(self):
        """Only this customer's requests. Anyone else's are simply absent (404)."""
        return JobRequest.objects.filter(customer=self.request.user)

    def get_job(self, pk):
        job = self.own_requests().filter(pk=pk).first()
        if job is None:
            raise NotFound("Request not found.")
        return job

    def detail(self, pk):
        job = (
            self.own_requests()
            .select_related("skill__category", "assigned_worker", "review__customer")
            .prefetch_related("images", "completions__images")
            .annotate(live_response_count=_live_responses())
            .get(pk=pk)
        )
        return CustomerJobDetailSerializer(job, context={"request": self.request}).data


class WorkerView(APIView):
    permission_classes = [IsAuthenticated, IsActiveAccount, IsWorker]

    def worker(self):
        profile = WorkerProfile.objects.filter(user=self.request.user).first()
        if profile is None:
            raise NotFound("Create your professional profile before working with requests.")
        return profile


def _live_responses():
    return Count(
        "responses",
        filter=Q(responses__status__in=[JobResponse.Status.PENDING, JobResponse.Status.ACCEPTED]),
    )


def worker_queryset(queryset, worker):
    """Attach the worker's own response (if any) so serializers need no extra queries."""
    return queryset.select_related("skill__category", "assigned_worker", "review__customer").prefetch_related(
        "images",
        "completions__images",
        Prefetch("responses", queryset=JobResponse.objects.filter(worker=worker), to_attr="my_responses"),
    )


# ----------------------------------------------------------------------------------
# Customer
# ----------------------------------------------------------------------------------


class JobCreateView(CustomerView):
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "job_create"

    def post(self, request):
        serializer = JobRequestCreateSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        job = serializer.save()
        return Response(self.detail(job.pk), status=status.HTTP_201_CREATED)


class MyRequestListView(CustomerView):
    def get(self, request):
        jobs = (
            self.own_requests()
            .select_related("skill__category", "assigned_worker")
            .annotate(live_response_count=_live_responses())
        )
        wanted = request.query_params.get("status")
        if wanted in JobRequest.Status.values:
            jobs = jobs.filter(status=wanted)
        return Response(CustomerJobListSerializer(jobs, many=True, context={"request": request}).data)


class JobCancelView(CustomerView):
    def post(self, request, pk):
        self.get_job(pk)
        rule(services.cancel_request, pk)
        return Response(self.detail(pk))


class JobResponsesView(CustomerView):
    def get(self, request, pk):
        job = self.get_job(pk)
        responses = job.responses.select_related("worker")
        return Response(JobResponseSerializer(responses, many=True, context={"request": request}).data)


class _ResponseDecisionView(CustomerView):
    action = None

    def post(self, request, pk, response_id):
        self.get_job(pk)
        try:
            rule(self.action, pk, response_id)
        except JobResponse.DoesNotExist:
            raise NotFound("Response not found.")
        response = JobResponse.objects.select_related("worker").get(pk=response_id)
        return Response(
            {
                "request": self.detail(pk),
                "response": JobResponseSerializer(response, context={"request": request}).data,
            }
        )


class JobResponseAcceptView(_ResponseDecisionView):
    action = staticmethod(services.accept_response)


class JobResponseDeclineView(_ResponseDecisionView):
    action = staticmethod(services.decline_response)


class JobImageCreateView(CustomerView):
    """POST one photograph (multipart/form-data: image, caption)."""

    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "job_upload"

    parser_classes = [MultiPartParser, FormParser]

    def post(self, request, pk):
        job = self.get_job(pk)
        rule(services.ensure_editable, job)
        serializer = JobImageUploadSerializer(data=request.data, context={"job": job})
        serializer.is_valid(raise_exception=True)
        image = serializer.save()
        return Response(
            JobImageSerializer(image, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )


class JobImageDeleteView(CustomerView):
    def delete(self, request, pk, image_id):
        job = self.get_job(pk)
        rule(services.ensure_editable, job)
        image = job.images.filter(pk=image_id).first()
        if image is None:
            raise NotFound("Photograph not found.")
        image.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


# ----------------------------------------------------------------------------------
# Shared: detail (customer owner or an authorised worker) and photographs
# ----------------------------------------------------------------------------------


def _role(user):
    account = getattr(user, "account", None)
    return account.role if account else None


class JobDetailView(APIView):
    """GET: the owner customer, or a worker allowed to see the request. PATCH: the owner only."""

    permission_classes = [IsAuthenticated, IsActiveAccount]

    def get(self, request, pk):
        role = _role(request.user)
        if role == Role.CUSTOMER:
            view = self._as_customer(request)
            view.get_job(pk)  # 404 unless it is this customer's own request
            return Response(view.detail(pk))
        if role == Role.WORKER:
            worker = WorkerProfile.objects.filter(user=request.user).first()
            if worker is None:
                raise NotFound("Request not found.")
            job = worker_queryset(services.requests_visible_to(worker), worker).filter(pk=pk).first()
            if job is None:
                raise NotFound("Request not found.")
            return Response(WorkerJobDetailSerializer(job, context={"request": request, "worker": worker}).data)
        raise NotFound("Request not found.")

    def patch(self, request, pk):
        if _role(request.user) != Role.CUSTOMER:
            raise PermissionDenied("Only the customer who created a request can change it.")
        view = self._as_customer(request)
        job = view.get_job(pk)
        rule(services.ensure_editable, job)
        serializer = JobRequestUpdateSerializer(job, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(view.detail(pk))

    @staticmethod
    def _as_customer(request):
        view = CustomerView()
        view.request = request
        return view


class JobImageFileView(APIView):
    """
    Delivers a reference photograph. The only way to reach one.

    Allowed: the customer who owns the request, and a worker who may see the request
    (it is open for their skill, sent to them, or they responded to it). Everyone else, and
    visitors without a token, get a 404 exactly as for a photograph that does not exist.
    """

    permission_classes = [IsAuthenticated, IsActiveAccount]

    def get(self, request, pk):
        image = JobRequestImage.objects.select_related("job_request").filter(pk=pk).first()
        if image is None:
            raise Http404
        job = image.job_request
        role = _role(request.user)
        if role == Role.CUSTOMER:
            allowed = job.customer_id == request.user.pk
        elif role == Role.WORKER:
            worker = WorkerProfile.objects.filter(user=request.user).first()
            allowed = bool(worker) and services.requests_visible_to(worker).filter(pk=job.pk).exists()
        else:
            allowed = False
        if not allowed:
            raise Http404
        content_type = mimetypes.guess_type(image.image.name)[0] or "application/octet-stream"
        response = FileResponse(image.image.open("rb"), content_type=content_type)
        response["X-Content-Type-Options"] = "nosniff"
        response["Content-Disposition"] = "inline"
        response["Cache-Control"] = "private, no-store"
        return response


# ----------------------------------------------------------------------------------
# Worker
# ----------------------------------------------------------------------------------


class _WorkerListView(WorkerView):
    def jobs(self, worker):
        raise NotImplementedError

    def get(self, request):
        worker = self.worker()
        jobs = worker_queryset(self.jobs(worker), worker)
        return Response(
            WorkerJobListSerializer(jobs, many=True, context={"request": request, "worker": worker}).data
        )


class AvailableJobsView(_WorkerListView):
    def jobs(self, worker):
        return services.available_requests_for(worker)


class AssignedToMeView(_WorkerListView):
    def jobs(self, worker):
        return services.requests_sent_to(worker)


class MyResponsesView(WorkerView):
    def get(self, request):
        worker = self.worker()
        responses = (
            JobResponse.objects.filter(worker=worker)
            .select_related("worker", "job_request__skill__category", "job_request__assigned_worker")
        )
        return Response(MyResponseSerializer(responses, many=True, context={"request": request}).data)


class RespondView(WorkerView):
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "job_respond"

    def post(self, request, pk):
        worker = self.worker()
        # Unrelated workers get a 404, so a private direct request is not even confirmed to exist.
        if not services.requests_visible_to(worker).filter(pk=pk).exists():
            raise NotFound("Request not found.")
        serializer = JobResponseWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        response = rule(services.create_response, pk, worker, **serializer.validated_data)
        return Response(
            JobResponseSerializer(response, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )


class _OwnResponseView(WorkerView):
    def get_response(self, pk):
        response = JobResponse.objects.filter(pk=pk, worker=self.worker()).first()
        if response is None:
            raise NotFound("Response not found.")
        return response


class ResponseUpdateView(_OwnResponseView):
    def patch(self, request, pk):
        response = self.get_response(pk)
        serializer = JobResponseWriteSerializer(response, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        updated = rule(services.update_response, response.pk, **serializer.validated_data)
        return Response(JobResponseSerializer(updated, context={"request": request}).data)


class ResponseWithdrawView(_OwnResponseView):
    def post(self, request, pk):
        response = self.get_response(pk)
        updated = rule(services.withdraw_response, response.pk)
        return Response(JobResponseSerializer(updated, context={"request": request}).data)
