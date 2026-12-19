from rest_framework import generics, status
from rest_framework.exceptions import APIException, NotFound, ValidationError
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from accounts.choices import AccountStatus, Role
from accounts.permissions import IsActiveAccount, IsWorker

from reviews.stats import with_ratings

from . import directory
from .models import WorkerProfile, WorkerSkill
from .serializers import (
    DirectoryWorkerSerializer,
    PublicWorkerProfileSerializer,
    WorkerProfileSerializer,
    WorkerSkillCreateSerializer,
    WorkerSkillSerializer,
    WorkerSkillUpdateSerializer,
)


class ProfileAlreadyExists(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_detail = "You already have a professional profile. Update it instead."
    default_code = "profile_exists"


class MyWorkerProfileView(APIView):
    """
    The signed-in worker's own profile.

    GET    read it (404 until it has been created)
    POST   create it (409 if it already exists)
    PUT    replace it
    PATCH  change only the fields sent

    The profile is always looked up from request.user, so a worker can only ever
    touch their own. Non-workers are refused by IsWorker. There is no DELETE.
    Accepts JSON, or multipart/form-data when uploading a photo.
    """

    permission_classes = [IsAuthenticated, IsActiveAccount, IsWorker]

    def _profile(self, request):
        return WorkerProfile.objects.select_related("user__account").filter(user=request.user).first()

    def _existing_or_404(self, request):
        profile = self._profile(request)
        if profile is None:
            raise NotFound("You haven't created your professional profile yet.")
        return profile

    def get(self, request):
        profile = self._existing_or_404(request)
        return Response(WorkerProfileSerializer(profile, context={"request": request}).data)

    def post(self, request):
        if self._profile(request) is not None:
            raise ProfileAlreadyExists()
        serializer = WorkerProfileSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        profile = serializer.save()
        return Response(
            WorkerProfileSerializer(profile, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )

    def _update(self, request, partial):
        profile = self._existing_or_404(request)
        serializer = WorkerProfileSerializer(
            profile, data=request.data, partial=partial, context={"request": request}
        )
        serializer.is_valid(raise_exception=True)
        profile = serializer.save()
        return Response(WorkerProfileSerializer(profile, context={"request": request}).data)

    def put(self, request):
        return self._update(request, partial=False)

    def patch(self, request):
        return self._update(request, partial=True)


class PublicWorkerProfileView(generics.RetrieveAPIView):
    """
    Anyone may read a worker's public profile. Read-only: this route has no write
    methods, so nobody can change a profile by guessing an id. Profiles of
    suspended or deactivated accounts are not shown.
    """

    serializer_class = PublicWorkerProfileSerializer
    authentication_classes = []  # public: a stale token must not break the page
    permission_classes = [AllowAny]
    queryset = with_ratings(
        WorkerProfile.objects.select_related("user__account")
        .prefetch_related("worker_skills__skill__category")
        .filter(
            user__account__role=Role.WORKER,
            user__account__account_status=AccountStatus.ACTIVE,
        )
    )


class MyWorkerSkillMixin:
    """Skills of the signed-in worker only. Other workers' rows are simply not in the queryset."""

    permission_classes = [IsAuthenticated, IsActiveAccount, IsWorker]
    pagination_class = None

    def own_skills(self):
        return WorkerSkill.objects.filter(worker__user=self.request.user).select_related(
            "skill__category"
        )

    def get_queryset(self):
        return self.own_skills()


class MyWorkerSkillListCreateView(MyWorkerSkillMixin, generics.ListCreateAPIView):
    """
    GET   the worker's skills (an empty list if they have no profile yet)
    POST  add a skill: { skill, category?, experience_years?, proficiency_level? }
    """

    serializer_class = WorkerSkillSerializer

    def create(self, request, *args, **kwargs):
        profile = WorkerProfile.objects.filter(user=request.user).first()
        if profile is None:
            raise NotFound("Create your professional profile before adding skills.")
        serializer = WorkerSkillCreateSerializer(
            data=request.data, context={"worker": profile, "request": request}
        )
        serializer.is_valid(raise_exception=True)
        created = serializer.save()
        created = self.own_skills().get(pk=created.pk)
        return Response(WorkerSkillSerializer(created).data, status=status.HTTP_201_CREATED)


class MyWorkerSkillDetailView(MyWorkerSkillMixin, generics.RetrieveUpdateDestroyAPIView):
    """
    GET / PATCH / DELETE one of the worker's own skills. Another worker's skill id
    gives 404, exactly as if it did not exist.
    """

    serializer_class = WorkerSkillSerializer
    http_method_names = ["get", "patch", "delete", "head", "options"]

    def update(self, request, *args, **kwargs):
        instance = self.get_object()
        serializer = WorkerSkillUpdateSerializer(instance, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(WorkerSkillSerializer(instance).data)


class DirectoryPagination(PageNumberPagination):
    page_size = 12
    page_size_query_param = "page_size"
    max_page_size = 50


class WorkerDirectoryView(generics.ListAPIView):
    """
    GET /api/workers/   the public directory. No sign-in needed; read-only.

    ?q=       words matched against name, headline, skill and trade (every word must match)
    ?location= part of the town or area the worker gave
    ?availability= available | busy | unavailable
    ?skill= / ?category=  ids
    ?sort=    newest (default) | rating
    ?page=, ?page_size= (max 50)
    """

    serializer_class = DirectoryWorkerSerializer
    authentication_classes = []  # public: a stale token must not break the page
    permission_classes = [AllowAny]
    pagination_class = DirectoryPagination
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "directory"

    def get_queryset(self):
        try:
            queryset = directory.apply_filters(directory.listed_workers(), self.request.query_params)
            return directory.apply_sort(queryset, self.request.query_params)
        except directory.DirectoryQueryError as error:
            raise ValidationError({"detail": str(error)})
