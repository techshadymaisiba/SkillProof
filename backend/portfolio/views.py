import mimetypes

from django.http import FileResponse, Http404
from rest_framework import generics, status
from rest_framework.exceptions import NotFound
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.choices import AccountStatus, Role
from accounts.permissions import IsActiveAccount, IsWorker
from workers.models import WorkerProfile

from .models import PortfolioProject, ProjectImage
from .serializers import (
    PortfolioProjectListSerializer,
    PortfolioProjectSerializer,
    ProjectImageSerializer,
    ProjectImageUpdateSerializer,
    ProjectImageUploadSerializer,
    PublicProjectCardSerializer,
    PublicProjectSerializer,
)

PROJECT_RELATIONS = ("skills__category", "images")


def public_projects():
    """Only public projects of active worker accounts. Every public view starts here."""
    return (
        PortfolioProject.objects.filter(
            visibility=PortfolioProject.Visibility.PUBLIC,
            worker__user__account__role=Role.WORKER,
            worker__user__account__account_status=AccountStatus.ACTIVE,
        )
        .select_related("worker")
        .prefetch_related(*PROJECT_RELATIONS)
    )


# ----------------------------------------------------------------------------------
# The signed-in worker's own portfolio
# ----------------------------------------------------------------------------------


class OwnerMixin:
    permission_classes = [IsAuthenticated, IsActiveAccount, IsWorker]
    pagination_class = None

    def own_projects(self):
        """Only this worker's projects. Anyone else's simply are not in the queryset (404)."""
        return PortfolioProject.objects.filter(worker__user=self.request.user).prefetch_related(
            *PROJECT_RELATIONS
        )

    def worker_profile(self):
        profile = WorkerProfile.objects.filter(user=self.request.user).first()
        if profile is None:
            raise NotFound("Create your professional profile before adding projects.")
        return profile


class MyProjectListCreateView(OwnerMixin, generics.ListCreateAPIView):
    """
    GET   all of the worker's projects, public and private
    POST  create one (JSON). Photographs are added afterwards, one request each.
    """

    def get_queryset(self):
        return self.own_projects()

    def get_serializer_class(self):
        return PortfolioProjectSerializer if self.request.method == "POST" else PortfolioProjectListSerializer

    def create(self, request, *args, **kwargs):
        serializer = PortfolioProjectSerializer(
            data=request.data, context={"request": request, "worker": self.worker_profile()}
        )
        serializer.is_valid(raise_exception=True)
        project = serializer.save()
        fresh = self.own_projects().get(pk=project.pk)
        return Response(
            PortfolioProjectSerializer(fresh, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )


class MyProjectDetailView(OwnerMixin, generics.RetrieveUpdateDestroyAPIView):
    """GET / PATCH / DELETE one of the worker's own projects (404 for anyone else's)."""

    serializer_class = PortfolioProjectSerializer
    http_method_names = ["get", "patch", "delete", "head", "options"]

    def get_queryset(self):
        return self.own_projects()

    def update(self, request, *args, **kwargs):
        project = self.get_object()
        serializer = PortfolioProjectSerializer(
            project,
            data=request.data,
            partial=True,
            context={"request": request, "worker": project.worker},
        )
        serializer.is_valid(raise_exception=True)
        serializer.save()
        fresh = self.own_projects().get(pk=project.pk)
        return Response(PortfolioProjectSerializer(fresh, context={"request": request}).data)


class MyProjectImageCreateView(OwnerMixin, APIView):
    """POST one photograph (multipart/form-data: image, caption). JSON is not accepted."""

    parser_classes = [MultiPartParser, FormParser]

    def post(self, request, project_pk):
        project = generics.get_object_or_404(self.own_projects(), pk=project_pk)
        serializer = ProjectImageUploadSerializer(data=request.data, context={"project": project})
        serializer.is_valid(raise_exception=True)
        image = serializer.save()
        return Response(
            ProjectImageSerializer(image, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )


class MyProjectImageDetailView(OwnerMixin, generics.RetrieveUpdateDestroyAPIView):
    """PATCH a photograph's caption or order, or DELETE it."""

    http_method_names = ["patch", "delete", "options"]

    def get_queryset(self):
        return ProjectImage.objects.filter(
            project__worker__user=self.request.user, project_id=self.kwargs["project_pk"]
        )

    def update(self, request, *args, **kwargs):
        image = self.get_object()
        serializer = ProjectImageUpdateSerializer(image, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(ProjectImageSerializer(image, context={"request": request}).data)


# ----------------------------------------------------------------------------------
# Public, read-only
# ----------------------------------------------------------------------------------


class PublicMixin:
    authentication_classes = []  # a stale token must not break a public page
    permission_classes = [AllowAny]
    pagination_class = None


class PublicWorkerPortfolioView(PublicMixin, generics.ListAPIView):
    """A worker's public projects, newest first. Private ones are never included."""

    serializer_class = PublicProjectCardSerializer

    def get_queryset(self):
        return public_projects().filter(worker_id=self.kwargs["worker_id"])


class PublicProjectView(PublicMixin, generics.RetrieveAPIView):
    """One public project. A private project is a 404, exactly as if it did not exist."""

    serializer_class = PublicProjectSerializer

    def get_queryset(self):
        return public_projects()


class ProjectImageFileView(APIView):
    """
    Delivers a photograph's bytes. This is the ONLY way to get at a project photograph.

    - Photo of a public project (active worker): anyone.
    - Photo of a private project: its owner only, who must send their access token.
    - Anything else is a 404, the same as a photograph that does not exist.

    Because the files live in private storage, there is no other route to them.
    """

    # Uses the project's default (JWT) authentication, so an owner can send a token.
    permission_classes = [AllowAny]

    def get(self, request, pk):
        image = (
            ProjectImage.objects.select_related("project__worker__user__account")
            .filter(pk=pk)
            .first()
        )
        if image is None:
            raise Http404
        project = image.project
        account = project.worker.user.account
        worker_is_active = account.role == Role.WORKER and account.account_status == AccountStatus.ACTIVE
        is_public = project.visibility == PortfolioProject.Visibility.PUBLIC and worker_is_active
        is_owner = (
            request.user.is_authenticated
            and request.user.pk == project.worker.user_id
            and worker_is_active
        )
        if not (is_public or is_owner):
            raise Http404

        content_type = mimetypes.guess_type(image.image.name)[0] or "application/octet-stream"
        response = FileResponse(image.image.open("rb"), content_type=content_type)
        response["X-Content-Type-Options"] = "nosniff"
        response["Content-Disposition"] = "inline"
        # Public photos may be cached briefly. Private ones must not be kept by shared caches.
        response["Cache-Control"] = "public, max-age=300" if is_public else "private, no-store"
        return response

