import io
import os
import shutil
import tempfile
from datetime import timedelta

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from PIL import Image
from rest_framework.test import APITestCase

from accounts.choices import Role
from portfolio.models import PortfolioProject
from skills.models import Skill, SkillCategory
from workers.models import WorkerProfile, WorkerSkill

User = get_user_model()
PASSWORD = "S3cure-Pass-9421"
TEMP_MEDIA = tempfile.mkdtemp(prefix="skillproof-test-media-")
TEMP_PRIVATE = tempfile.mkdtemp(prefix="skillproof-test-private-")


def make_user(username, role=Role.WORKER):
    user = User.objects.create_user(username, f"{username}@example.com", PASSWORD)
    user.account.role = role
    user.account.save()
    return user


def make_image(name="photo.png", fmt="PNG", size=(40, 40), noise=False, exif=None, mode="RGB"):
    """A real image file. noise=True makes it incompressible so it can be made large."""
    buffer = io.BytesIO()
    if noise:
        image = Image.frombytes("RGB", size, os.urandom(size[0] * size[1] * 3))
    else:
        image = Image.new(mode, size, (24, 60, 53) if mode == "RGB" else (24, 60, 53, 128))
    kwargs = {"exif": exif} if exif is not None else {}
    image.save(buffer, fmt, **kwargs)
    return SimpleUploadedFile(name, buffer.getvalue(), content_type=f"image/{fmt.lower()}")


@override_settings(MEDIA_ROOT=TEMP_MEDIA, PRIVATE_MEDIA_ROOT=TEMP_PRIVATE)
class PortfolioTestCase(APITestCase):
    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        shutil.rmtree(TEMP_MEDIA, ignore_errors=True)
        shutil.rmtree(TEMP_PRIVATE, ignore_errors=True)

    def setUp(self):
        cache.clear()
        glass = SkillCategory.objects.create(name="Glass Work")
        signs = SkillCategory.objects.create(name="Sign Writing")
        self.glazing = Skill.objects.create(category=glass, name="Window glazing")
        self.mirrors = Skill.objects.create(category=glass, name="Mirror fitting")
        self.lettering = Skill.objects.create(category=signs, name="Hand lettering")
        self.unowned = Skill.objects.create(category=signs, name="Banner printing")

        self.worker = make_user("juma")
        self.profile = WorkerProfile.objects.create(user=self.worker, professional_name="Juma Glass")
        WorkerSkill.objects.create(worker=self.profile, skill=self.glazing)
        WorkerSkill.objects.create(worker=self.profile, skill=self.mirrors)

        self.other = make_user("otieno")
        self.other_profile = WorkerProfile.objects.create(user=self.other, professional_name="Otieno Signs")
        WorkerSkill.objects.create(worker=self.other_profile, skill=self.lettering)

        self.customer = make_user("amina", Role.CUSTOMER)

        self.list_url = reverse("my-projects")

    # --- helpers ---
    def payload(self, **overrides):
        data = {
            "title": "Shopfront glazing",
            "description": "Replaced the cracked front windows of a small shop.",
            "problem_statement": "The glass had cracked and the shop could not lock up safely.",
            "solution_description": "Measured, cut and fitted toughened panes, then resealed the frames.",
            "completion_date": str(timezone.localdate() - timedelta(days=30)),
            "location": "Eldoret",
            "skill_ids": [self.glazing.id],
        }
        data.update(overrides)
        return data

    def make_project(self, profile=None, **fields):
        values = {
            "worker": profile or self.profile,
            "title": "A project",
            "description": "What was done.",
            "problem_statement": "The problem.",
            "solution_description": "The solution.",
            "completion_date": timezone.localdate() - timedelta(days=10),
        }
        values.update(fields)
        return PortfolioProject.objects.create(**values)

    def detail_url(self, project):
        return reverse("my-project", args=[project.pk])

    def images_url(self, project):
        return reverse("my-project-images", args=[project.pk])

    def as_user(self, user):
        self.client.force_authenticate(user)

    def login_token(self, username="juma"):
        self.client.force_authenticate(None)
        response = self.client.post(reverse("auth-login"), {"username": username, "password": PASSWORD}, format="json")
        return response.data["access"]

    def upload(self, project, image=None, caption=None):
        data = {"image": image or make_image()}
        if caption is not None:
            data["caption"] = caption
        return self.client.post(self.images_url(project), data, format="multipart")
