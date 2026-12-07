from datetime import timedelta

from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.db.models import ProtectedError
from django.utils import timezone

from portfolio.models import PortfolioProject, ProjectImage, ProjectSkill
from workers.models import WorkerSkill

from .base import PortfolioTestCase, make_image


class ProjectModelTests(PortfolioTestCase):
    def test_a_new_project_is_private_until_published(self):
        self.assertEqual(self.make_project().visibility, PortfolioProject.Visibility.PRIVATE)

    def test_visibility_choices(self):
        self.assertEqual(dict(PortfolioProject.Visibility.choices), {"public": "Public", "private": "Private"})

    def test_str_is_the_title(self):
        self.assertEqual(str(self.make_project(title="Fitted a mirror")), "Fitted a mirror")

    def test_newest_completed_work_comes_first(self):
        old = self.make_project(title="Old", completion_date=timezone.localdate() - timedelta(days=400))
        new = self.make_project(title="New", completion_date=timezone.localdate() - timedelta(days=2))
        self.assertEqual(list(PortfolioProject.objects.all()), [new, old])

    def test_a_completion_date_in_the_future_is_invalid(self):
        project = self.make_project()
        project.completion_date = timezone.localdate() + timedelta(days=1)
        with self.assertRaises(ValidationError) as caught:
            project.full_clean()
        self.assertIn("completion_date", caught.exception.message_dict)

    def test_today_is_a_valid_completion_date(self):
        project = self.make_project(completion_date=timezone.localdate())
        project.full_clean()

    def test_blank_required_text_is_invalid(self):
        project = self.make_project()
        for field in ("title", "description", "problem_statement", "solution_description"):
            with self.subTest(field=field):
                setattr(project, field, "   ")
                with self.assertRaises(ValidationError) as caught:
                    project.full_clean()
                self.assertIn(field, caught.exception.message_dict)
                project.refresh_from_db()


class ProjectSkillAndImageModelTests(PortfolioTestCase):
    def test_a_skill_can_be_linked_to_a_project_only_once(self):
        project = self.make_project()
        ProjectSkill.objects.create(project=project, skill=self.glazing)
        with self.assertRaises(IntegrityError), transaction.atomic():
            ProjectSkill.objects.create(project=project, skill=self.glazing)

    def test_the_many_to_many_relation_works_both_ways(self):
        project = self.make_project()
        ProjectSkill.objects.create(project=project, skill=self.glazing)
        self.assertEqual(list(project.skills.all()), [self.glazing])
        self.assertEqual(list(self.glazing.portfolio_projects.all()), [project])

    def test_a_skill_used_on_a_project_cannot_be_deleted_from_the_catalogue(self):
        project = self.make_project()
        ProjectSkill.objects.create(project=project, skill=self.unowned)
        with self.assertRaises(ProtectedError):
            self.unowned.delete()

    def test_removing_a_skill_from_the_profile_removes_it_from_that_workers_projects(self):
        mine = self.make_project()
        theirs = self.make_project(self.other_profile)
        ProjectSkill.objects.create(project=mine, skill=self.glazing)
        ProjectSkill.objects.create(project=mine, skill=self.mirrors)
        ProjectSkill.objects.create(project=theirs, skill=self.lettering)

        WorkerSkill.objects.get(worker=self.profile, skill=self.glazing).delete()

        self.assertEqual(list(mine.skills.all()), [self.mirrors])
        self.assertEqual(list(theirs.skills.all()), [self.lettering])  # other workers untouched

    def test_deleting_a_profile_removes_its_projects(self):
        self.make_project()
        self.profile.delete()
        self.assertEqual(PortfolioProject.objects.count(), 0)

    def test_deleting_a_project_removes_its_photo_files(self):
        project = self.make_project()
        from portfolio.images import process_upload

        image = ProjectImage.objects.create(project=project, image=process_upload(make_image()))
        path = image.image.path
        import os

        self.assertTrue(os.path.exists(path))
        with self.captureOnCommitCallbacks(execute=True):
            project.delete()
        self.assertFalse(os.path.exists(path))
        self.assertEqual(ProjectImage.objects.count(), 0)

    def test_photos_are_kept_outside_the_public_media_folder(self):
        from django.conf import settings

        from portfolio.images import process_upload

        image = ProjectImage.objects.create(project=self.make_project(), image=process_upload(make_image()))
        self.assertTrue(image.image.path.startswith(str(settings.PRIVATE_MEDIA_ROOT)))
        self.assertFalse(image.image.path.startswith(str(settings.MEDIA_ROOT)))
        self.assertEqual(image.image.url, "")  # no public address exists
