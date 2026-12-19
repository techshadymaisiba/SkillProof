"""Job completion: the assigned worker submits, only the owning customer responds."""

import mimetypes

from django.http import FileResponse, Http404
from rest_framework import status
from rest_framework.exceptions import NotFound, PermissionDenied
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from accounts.choices import Role
from accounts.permissions import IsActiveAccount
from workers.models import WorkerProfile

from . import services
from .completion_serializers import CompletionRejectSerializer, CompletionSerializer, CompletionSubmitSerializer
from .models import JobCompletionImage, JobRequest
from .views import CustomerView, WorkerView, _role, rule


class CompletionSubmitView(WorkerView):
    """POST /api/jobs/<id>/completion/  (multipart: description, images)"""

    parser_classes = [MultiPartParser, FormParser, JSONParser]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "job_upload"

    def post(self, request, pk):
        worker = self.worker()
        # Workers who may not see this request get a 404, as everywhere else.
        if not services.requests_visible_to(worker).filter(pk=pk).exists():
            raise NotFound("Request not found.")
        job = JobRequest.objects.get(pk=pk)
        if job.assigned_worker_id != worker.pk:
            raise PermissionDenied("Only the worker assigned to this request can submit it as complete.")
        serializer = CompletionSubmitSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        completion = rule(
            services.submit_completion,
            pk,
            worker,
            serializer.validated_data["description"],
            serializer.validated_data.get("images", []),
        )
        return Response(
            CompletionSerializer(completion, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )


class CompletionConfirmView(CustomerView):
    """POST /api/jobs/<id>/completion/confirm/"""

    def post(self, request, pk):
        self.get_job(pk)  # 404 unless this customer owns the request
        rule(services.confirm_completion, pk)
        return Response(self.detail(pk))


class CompletionRejectView(CustomerView):
    """POST /api/jobs/<id>/completion/reject/  {reason}"""

    def post(self, request, pk):
        self.get_job(pk)
        serializer = CompletionRejectSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        rule(services.reject_completion, pk, serializer.validated_data["reason"])
        return Response(self.detail(pk))


class CompletionImageFileView(APIView):
    """
    Delivers an evidence photograph. Allowed: the customer who owns the request and the
    worker who submitted it. Everyone else, and anonymous visitors' tokens, get a 404.
    """

    permission_classes = [IsAuthenticated, IsActiveAccount]

    def get(self, request, pk):
        image = JobCompletionImage.objects.select_related("completion__job_request").filter(pk=pk).first()
        if image is None:
            raise Http404
        completion = image.completion
        role = _role(request.user)
        if role == Role.CUSTOMER:
            allowed = completion.job_request.customer_id == request.user.pk
        elif role == Role.WORKER:
            worker = WorkerProfile.objects.filter(user=request.user).first()
            allowed = bool(worker) and completion.submitted_by_id == worker.pk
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
