from rest_framework import generics, status
from rest_framework.exceptions import NotFound
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle

from accounts.choices import AccountStatus, Role
from jobs.views import CustomerView, rule
from workers.models import WorkerProfile

from . import services
from .models import Review
from .serializers import ReviewSerializer, ReviewWriteSerializer


class JobReviewView(CustomerView):
    """
    POST  /api/jobs/<id>/review/   the owning customer reviews a completed job
    PATCH /api/jobs/<id>/review/   the same customer edits their review

    Customers only; other customers get 404 and workers 403. Reading a review is part of
    the request details, so there is no GET here.
    """

    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "job_review"

    def _read(self, request):
        # Both fields are required on POST and PATCH: a review is small enough to resend whole.
        serializer = ReviewWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        return serializer.validated_data

    def post(self, request, pk):
        self.get_job(pk)  # 404 unless it is this customer's request
        data = self._read(request)
        review = rule(services.create_review, pk, request.user, data["rating"], data["comment"])
        return Response(ReviewSerializer(review).data, status=status.HTTP_201_CREATED)

    def patch(self, request, pk):
        self.get_job(pk)
        data = self._read(request)
        review = rule(services.update_review, pk, request.user, data["rating"], data["comment"])
        return Response(ReviewSerializer(review).data)


class ReviewPagination(PageNumberPagination):
    page_size = 10
    page_size_query_param = "page_size"
    max_page_size = 50


class WorkerReviewListView(generics.ListAPIView):
    """
    GET /api/workers/<id>/reviews/   public, newest first.

    Same visibility as the public profile: workers whose account is not active have no
    public page, so they have no public reviews either (404).
    """

    serializer_class = ReviewSerializer
    authentication_classes = []  # public: a stale token must not break the page
    permission_classes = [AllowAny]
    pagination_class = ReviewPagination

    def get_queryset(self):
        visible = WorkerProfile.objects.filter(
            pk=self.kwargs["pk"],
            user__account__role=Role.WORKER,
            user__account__account_status=AccountStatus.ACTIVE,
        )
        if not visible.exists():
            raise NotFound("Worker not found.")
        return (
            Review.objects.filter(worker_id=self.kwargs["pk"])
            .select_related("customer", "job_request__skill")
            .order_by("-created_at", "-id")
        )
