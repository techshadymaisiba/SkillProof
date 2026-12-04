from rest_framework import generics, status
from rest_framework.exceptions import APIException, NotFound
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.choices import AccountStatus, Role
from accounts.permissions import IsActiveAccount, IsWorker

from .models import WorkerProfile
from .serializers import PublicWorkerProfileSerializer, WorkerProfileSerializer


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
    queryset = WorkerProfile.objects.select_related("user__account").filter(
        user__account__role=Role.WORKER,
        user__account__account_status=AccountStatus.ACTIVE,
    )
