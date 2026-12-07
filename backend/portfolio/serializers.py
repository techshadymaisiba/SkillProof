"""
Serializers for portfolio projects.

  Owner (the worker)
    PortfolioProjectSerializer      full project, read and write
    PortfolioProjectListSerializer  light list entry
    ProjectImageUploadSerializer / ProjectImageUpdateSerializer

  Public (anyone)
    PublicProjectCardSerializer     list entry for a worker's public work
    PublicProjectSerializer         one public project in full

Public serializers contain no visibility flag, timestamps or account details, and the
views only ever give them public projects.
"""

from django.db import IntegrityError, transaction
from django.db.models import Max
from django.urls import reverse
from django.utils.text import Truncator
from rest_framework import serializers

from skills.models import Skill
from skills.serializers import CategoryBriefSerializer
from workers.models import WorkerSkill

from .constants import ALLOWED_IMAGE_EXTENSIONS, MAX_IMAGES_PER_PROJECT
from .images import ImageRejected, process_upload
from .models import PortfolioProject, ProjectImage, ProjectSkill

from django.core.validators import FileExtensionValidator


def image_url(request, image):
    """The access-checked address of a photograph (never a direct file path)."""
    path = reverse("portfolio-image-file", args=[image.pk])
    return request.build_absolute_uri(path) if request else path


class ProjectSkillSerializer(serializers.ModelSerializer):
    category = CategoryBriefSerializer(read_only=True)

    class Meta:
        model = Skill
        fields = ["id", "name", "category"]
        read_only_fields = fields


class ProjectImageSerializer(serializers.ModelSerializer):
    url = serializers.SerializerMethodField()

    class Meta:
        model = ProjectImage
        fields = ["id", "url", "caption", "display_order", "uploaded_at"]
        read_only_fields = fields

    def get_url(self, image):
        return image_url(self.context.get("request"), image)


class PublicImageSerializer(ProjectImageSerializer):
    class Meta(ProjectImageSerializer.Meta):
        fields = ["id", "url", "caption"]
        read_only_fields = fields


def cover_url(serializer, project):
    first = next(iter(project.images.all()), None)  # prefetched, ordered by display_order
    return image_url(serializer.context.get("request"), first) if first else None


class PortfolioProjectListSerializer(serializers.ModelSerializer):
    summary = serializers.SerializerMethodField()
    cover_image = serializers.SerializerMethodField()
    image_count = serializers.SerializerMethodField()
    skills = ProjectSkillSerializer(many=True, read_only=True)
    visibility_label = serializers.CharField(source="get_visibility_display", read_only=True)

    class Meta:
        model = PortfolioProject
        fields = [
            "id", "title", "summary", "completion_date", "location", "visibility",
            "visibility_label", "cover_image", "image_count", "skills", "updated_at",
        ]
        read_only_fields = fields

    def get_summary(self, project):
        return Truncator(project.description).chars(200)

    def get_cover_image(self, project):
        return cover_url(self, project)

    def get_image_count(self, project):
        return len(project.images.all())


class PortfolioProjectSerializer(serializers.ModelSerializer):
    """
    A project as its owner reads and edits it. The owner comes from the view
    (context["worker"]), never from the request body.

    Write skills with `skill_ids`; read them back as `skills`. Photographs have their
    own endpoints (they are uploaded as multipart files, not JSON).
    """

    skill_ids = serializers.PrimaryKeyRelatedField(
        many=True, queryset=Skill.objects.all(), write_only=True, required=False
    )
    skills = ProjectSkillSerializer(many=True, read_only=True)
    images = ProjectImageSerializer(many=True, read_only=True)
    visibility_label = serializers.CharField(source="get_visibility_display", read_only=True)

    class Meta:
        model = PortfolioProject
        fields = [
            "id", "title", "description", "problem_statement", "solution_description",
            "completion_date", "location", "visibility", "visibility_label",
            "skill_ids", "skills", "images", "created_at", "updated_at",
        ]
        read_only_fields = ["id", "created_at", "updated_at"]

    def validate_skill_ids(self, skills):
        worker = self.context["worker"]
        allowed = set(WorkerSkill.objects.filter(worker=worker).values_list("skill_id", flat=True))
        unknown = [s for s in skills if s.pk not in allowed]
        if unknown:
            names = ", ".join(f"“{s.name}”" for s in unknown)
            raise serializers.ValidationError(
                f"You can only link skills that are on your profile. Add {names} to your skills first."
            )
        return list({s.pk: s for s in skills}.values())  # drop repeats, keep order

    @staticmethod
    def _set_skills(project, skills):
        project.project_skills.exclude(skill__in=skills).delete()
        have = set(project.project_skills.values_list("skill_id", flat=True))
        ProjectSkill.objects.bulk_create(
            [ProjectSkill(project=project, skill=s) for s in skills if s.pk not in have]
        )

    def create(self, validated_data):
        skills = validated_data.pop("skill_ids", [])
        with transaction.atomic():
            project = PortfolioProject.objects.create(worker=self.context["worker"], **validated_data)
            self._set_skills(project, skills)
        return project

    def update(self, instance, validated_data):
        skills = validated_data.pop("skill_ids", None)
        with transaction.atomic():
            for attr, value in validated_data.items():
                setattr(instance, attr, value)
            instance.save()
            if skills is not None:
                self._set_skills(instance, skills)
        return instance


class ProjectImageUploadSerializer(serializers.Serializer):
    """One photograph, as multipart form data: `image` and an optional `caption`."""

    image = serializers.ImageField(
        validators=[FileExtensionValidator(allowed_extensions=ALLOWED_IMAGE_EXTENSIONS)]
    )
    caption = serializers.CharField(max_length=200, required=False, allow_blank=True)

    def validate_image(self, uploaded):
        try:
            return process_upload(uploaded)  # a cleaned copy, or ImageRejected
        except ImageRejected as error:
            raise serializers.ValidationError(str(error))

    def create(self, validated_data):
        project = self.context["project"]
        with transaction.atomic():
            existing = project.images.count()
            if existing >= MAX_IMAGES_PER_PROJECT:
                raise serializers.ValidationError(
                    {"image": [f"A project can have at most {MAX_IMAGES_PER_PROJECT} photographs."]}
                )
            last = project.images.aggregate(top=Max("display_order"))["top"]
            return ProjectImage.objects.create(
                project=project,
                image=validated_data["image"],
                caption=validated_data.get("caption", ""),
                display_order=0 if last is None else last + 1,
            )


class ProjectImageUpdateSerializer(serializers.ModelSerializer):
    class Meta:
        model = ProjectImage
        fields = ["caption", "display_order"]


class PublicProjectCardSerializer(serializers.ModelSerializer):
    summary = serializers.SerializerMethodField()
    cover_image = serializers.SerializerMethodField()
    skills = ProjectSkillSerializer(many=True, read_only=True)

    class Meta:
        model = PortfolioProject
        fields = ["id", "title", "summary", "completion_date", "location", "cover_image", "skills"]
        read_only_fields = fields

    def get_summary(self, project):
        return Truncator(project.description).chars(200)

    def get_cover_image(self, project):
        return cover_url(self, project)


class PublicProjectSerializer(serializers.ModelSerializer):
    skills = ProjectSkillSerializer(many=True, read_only=True)
    images = PublicImageSerializer(many=True, read_only=True)
    worker = serializers.SerializerMethodField()

    class Meta:
        model = PortfolioProject
        fields = [
            "id", "title", "description", "problem_statement", "solution_description",
            "completion_date", "location", "skills", "images", "worker",
        ]
        read_only_fields = fields

    def get_worker(self, project):
        return {"id": project.worker_id, "professional_name": project.worker.professional_name}
