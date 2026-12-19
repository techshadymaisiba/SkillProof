"""
Serializers for worker profiles.

WorkerProfile stores the professional identity (name, headline, bio, experience,
availability). The contact details shown with a profile (location, phone, photo)
belong to the worker's Account, so they are read from, and written to, the
account here instead of being duplicated on the profile.

Two views of a profile:
  - WorkerProfileSerializer: what the worker sees and edits (includes the private
    phone number).
  - PublicWorkerProfileSerializer: read-only, what anyone may see. It contains no
    credentials, no email, no username, no phone number and no account status.
"""

from django.db import IntegrityError, transaction
from rest_framework import serializers

from accounts.validators import (
    validate_phone_number,
    validate_photo_extension,
    validate_photo_size,
)

from portfolio.images import ImageRejected, process_upload
from reviews.stats import rating_fields
from skills.models import Skill, SkillCategory
from skills.serializers import CategoryBriefSerializer, SkillBriefSerializer

from .models import WorkerProfile, WorkerSkill


class WorkerProfileSerializer(serializers.ModelSerializer):
    availability_label = serializers.CharField(
        source="get_availability_status_display", read_only=True
    )

    # Account-owned fields, edited together with the profile.
    location = serializers.CharField(
        source="user.account.location", max_length=100, required=False, allow_blank=True
    )
    phone_number = serializers.CharField(
        source="user.account.phone_number",
        max_length=20,
        required=False,
        allow_blank=True,
        validators=[validate_phone_number],
    )
    # allow_null lets a client clear the photo (send an empty value).
    profile_photo = serializers.ImageField(
        source="user.account.profile_photo",
        required=False,
        allow_null=True,
        validators=[validate_photo_extension, validate_photo_size],
    )

    def validate_profile_photo(self, uploaded):
        """Re-encode the photo: removes EXIF (GPS) data, applies rotation, limits the size."""
        if uploaded is None:
            return None  # clearing the photo
        try:
            return process_upload(uploaded)
        except ImageRejected as error:
            raise serializers.ValidationError(str(error))

    class Meta:
        model = WorkerProfile
        fields = [
            "id",
            "professional_name",
            "headline",
            "bio",
            "years_of_experience",
            "availability_status",
            "availability_label",
            "location",
            "phone_number",
            "profile_photo",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "created_at", "updated_at"]

    def create(self, validated_data):
        # The owner always comes from the authenticated request, never from the payload.
        user = self.context["request"].user
        account_data = self._pop_account_data(validated_data)
        with transaction.atomic():
            profile = WorkerProfile.objects.create(user=user, **validated_data)
            old_photo = self._apply_account_data(user.account, account_data)
        self._discard_file(user.account, old_photo)
        return profile

    def update(self, instance, validated_data):
        account_data = self._pop_account_data(validated_data)
        with transaction.atomic():
            for attr, value in validated_data.items():
                setattr(instance, attr, value)
            instance.save()
            old_photo = self._apply_account_data(instance.user.account, account_data)
        self._discard_file(instance.user.account, old_photo)
        return instance

    @staticmethod
    def _pop_account_data(validated_data):
        return validated_data.pop("user", {}).get("account", {})

    @staticmethod
    def _apply_account_data(account, data):
        """Save contact fields on the account. Returns the replaced photo's name, if any."""
        if not data:
            return None
        previous = account.profile_photo.name if "profile_photo" in data else None
        for attr, value in data.items():
            if attr == "profile_photo" and value is None:
                value = ""  # clearing the photo
            setattr(account, attr, value)
        account.save()
        return previous

    @staticmethod
    def _discard_file(account, previous_name):
        """Remove a replaced or cleared photo from storage so files don't pile up."""
        if previous_name and previous_name != account.profile_photo.name:
            account.profile_photo.storage.delete(previous_name)


def group_skills_by_category(worker_skills):
    """
    [{category: {...}, skills: [{...}]}], ordered by category then skill name.
    Only categories the worker actually has skills in appear.
    """
    groups = {}
    ordered = sorted(
        worker_skills,
        key=lambda ws: (ws.skill.category.name.lower(), ws.skill.name.lower()),
    )
    for ws in ordered:
        category = ws.skill.category
        group = groups.setdefault(
            category.id,
            {"category": {"id": category.id, "name": category.name, "slug": category.slug}, "skills": []},
        )
        group["skills"].append(
            {
                "id": ws.skill.id,
                "name": ws.skill.name,
                "experience_years": ws.experience_years,
                "proficiency_level": ws.proficiency_level,
                "proficiency_label": ws.get_proficiency_level_display(),
            }
        )
    return list(groups.values())


class PublicWorkerProfileSerializer(serializers.ModelSerializer):
    availability_label = serializers.CharField(
        source="get_availability_status_display", read_only=True
    )
    location = serializers.CharField(source="user.account.location", read_only=True)
    profile_photo = serializers.ImageField(source="user.account.profile_photo", read_only=True)
    skills = serializers.SerializerMethodField()
    rating_average = serializers.SerializerMethodField()
    rating_count = serializers.SerializerMethodField()

    def get_rating_average(self, profile):
        # None (not 0, not 5) when nobody has reviewed this worker; the page says "No ratings yet."
        return rating_fields(profile)[0]

    def get_rating_count(self, profile):
        return rating_fields(profile)[1]

    def get_skills(self, profile):
        # worker_skills is prefetched by the view, so this adds no queries per profile.
        return group_skills_by_category(profile.worker_skills.all())

    class Meta:
        model = WorkerProfile
        fields = [
            "id",
            "professional_name",
            "headline",
            "bio",
            "years_of_experience",
            "availability_status",
            "availability_label",
            "location",
            "profile_photo",
            "skills",
            "rating_average",
            "rating_count",
        ]
        read_only_fields = fields


class DirectoryWorkerSerializer(serializers.ModelSerializer):
    """
    One card in the public directory. A strict subset of the public profile: no bio, no
    contact details, no account information, and no portfolio (private projects stay private).
    """

    availability_label = serializers.CharField(source="get_availability_status_display", read_only=True)
    location = serializers.CharField(source="user.account.location", read_only=True)
    profile_photo = serializers.ImageField(source="user.account.profile_photo", read_only=True)
    skills = serializers.SerializerMethodField()
    rating_average = serializers.SerializerMethodField()
    rating_count = serializers.SerializerMethodField()

    def get_skills(self, profile):
        # worker_skills is prefetched by the view; names only, capped so a card stays small.
        return [ws.skill.name for ws in profile.worker_skills.all()][:6]

    def get_rating_average(self, profile):
        return rating_fields(profile)[0]

    def get_rating_count(self, profile):
        return rating_fields(profile)[1]

    class Meta:
        model = WorkerProfile
        fields = [
            "id",
            "professional_name",
            "headline",
            "years_of_experience",
            "availability_status",
            "availability_label",
            "location",
            "profile_photo",
            "skills",
            "rating_average",
            "rating_count",
        ]
        read_only_fields = fields


class WorkerSkillSerializer(serializers.ModelSerializer):
    """A worker's skill as shown back to them (and used for the public list)."""

    skill = SkillBriefSerializer(read_only=True)
    category = CategoryBriefSerializer(source="skill.category", read_only=True)
    proficiency_label = serializers.CharField(source="get_proficiency_level_display", read_only=True)

    class Meta:
        model = WorkerSkill
        fields = [
            "id",
            "skill",
            "category",
            "experience_years",
            "proficiency_level",
            "proficiency_label",
            "created_at",
        ]
        read_only_fields = fields


class WorkerSkillCreateSerializer(serializers.ModelSerializer):
    """
    Add a skill to the signed-in worker's profile. The worker comes from the view
    (context["worker"]), never from the request body.

    `category` is optional. When given it must be the skill's own category, which
    stops a skill being filed under the wrong one.
    """

    skill = serializers.PrimaryKeyRelatedField(queryset=Skill.objects.select_related("category"))
    category = serializers.PrimaryKeyRelatedField(
        queryset=SkillCategory.objects.all(), write_only=True, required=False
    )

    class Meta:
        model = WorkerSkill
        fields = ["skill", "category", "experience_years", "proficiency_level"]

    duplicate_message = "You have already added this skill."

    def validate(self, attrs):
        skill = attrs["skill"]
        category = attrs.pop("category", None)
        if category is not None and skill.category_id != category.pk:
            raise serializers.ValidationError(
                {"skill": [f"“{skill.name}” does not belong to the “{category.name}” category."]}
            )
        if WorkerSkill.objects.filter(worker=self.context["worker"], skill=skill).exists():
            raise serializers.ValidationError({"skill": [self.duplicate_message]})
        return attrs

    def create(self, validated_data):
        try:
            with transaction.atomic():
                return WorkerSkill.objects.create(worker=self.context["worker"], **validated_data)
        except IntegrityError:  # two requests racing past the check above
            raise serializers.ValidationError({"skill": [self.duplicate_message]})


class WorkerSkillUpdateSerializer(serializers.ModelSerializer):
    """Change the optional details of a skill. Which skill it is cannot be changed."""

    class Meta:
        model = WorkerSkill
        fields = ["experience_years", "proficiency_level"]
