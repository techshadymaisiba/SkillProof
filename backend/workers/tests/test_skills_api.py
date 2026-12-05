from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.db import IntegrityError, transaction
from django.db.models import ProtectedError
from django.db import connection
from django.test import TestCase
from django.test.utils import CaptureQueriesContext
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.choices import Role
from skills.models import Skill, SkillCategory
from workers.models import WorkerProfile, WorkerSkill

User = get_user_model()
PASSWORD = "S3cure-Pass-9421"


def make_user(username, role=Role.WORKER):
    user = User.objects.create_user(username, f"{username}@example.com", PASSWORD)
    user.account.role = role
    user.account.save()
    return user


def make_profile(user, name=None):
    return WorkerProfile.objects.create(user=user, professional_name=name or f"{user.username} Works")


class SkillsTestCase(APITestCase):
    def setUp(self):
        cache.clear()
        self.glass = SkillCategory.objects.create(name="Glass Work")
        self.signs = SkillCategory.objects.create(name="Sign Writing")
        self.glazing = Skill.objects.create(category=self.glass, name="Window glazing")
        self.mirrors = Skill.objects.create(category=self.glass, name="Mirror fitting")
        self.lettering = Skill.objects.create(category=self.signs, name="Hand lettering")
        self.worker = make_user("juma")
        self.profile = make_profile(self.worker)
        self.other = make_user("otieno")
        self.other_profile = make_profile(self.other)
        self.customer = make_user("amina", Role.CUSTOMER)
        self.list_url = reverse("worker-skills")

    def detail_url(self, worker_skill):
        return reverse("worker-skill-detail", args=[worker_skill.pk])

    def add(self, profile, skill, **extra):
        return WorkerSkill.objects.create(worker=profile, skill=skill, **extra)

    def as_user(self, user):
        self.client.force_authenticate(user)


class WorkerSkillModelTests(SkillsTestCase):
    def test_the_same_skill_cannot_be_added_twice_to_one_worker(self):
        self.add(self.profile, self.glazing)
        with self.assertRaises(IntegrityError), transaction.atomic():
            self.add(self.profile, self.glazing)

    def test_two_workers_can_have_the_same_skill(self):
        self.add(self.profile, self.glazing)
        self.add(self.other_profile, self.glazing)
        self.assertEqual(self.glazing.worker_skills.count(), 2)

    def test_the_many_to_many_relation_works_both_ways(self):
        self.add(self.profile, self.glazing)
        self.assertEqual(list(self.profile.skills.all()), [self.glazing])
        self.assertEqual(list(self.glazing.workers.all()), [self.profile])

    def test_a_skill_that_workers_use_cannot_be_deleted(self):
        self.add(self.profile, self.glazing)
        with self.assertRaises(ProtectedError):
            self.glazing.delete()
        self.assertEqual(WorkerSkill.objects.count(), 1)  # nothing broken or silently lost

    def test_an_unused_skill_can_be_deleted(self):
        self.mirrors.delete()
        self.assertFalse(Skill.objects.filter(pk=self.mirrors.pk).exists())

    def test_deleting_a_worker_profile_removes_their_selections_only(self):
        self.add(self.profile, self.glazing)
        self.add(self.other_profile, self.glazing)
        self.profile.delete()
        self.assertEqual(WorkerSkill.objects.count(), 1)
        self.assertTrue(Skill.objects.filter(pk=self.glazing.pk).exists())

    def test_proficiency_choices_are_the_four_levels(self):
        self.assertEqual(
            dict(WorkerSkill.Proficiency.choices),
            {"beginner": "Beginner", "intermediate": "Intermediate", "advanced": "Advanced", "expert": "Expert"},
        )


class AddWorkerSkillTests(SkillsTestCase):
    def setUp(self):
        super().setUp()
        self.as_user(self.worker)

    def post(self, **payload):
        return self.client.post(self.list_url, payload, format="json")

    def test_worker_can_add_a_skill_with_experience_and_proficiency(self):
        response = self.post(skill=self.glazing.id, category=self.glass.id, experience_years=5, proficiency_level="advanced")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertEqual(response.data["skill"]["name"], "Window glazing")
        self.assertEqual(response.data["category"]["name"], "Glass Work")
        self.assertEqual(response.data["experience_years"], 5)
        self.assertEqual(response.data["proficiency_label"], "Advanced")
        saved = WorkerSkill.objects.get(worker=self.profile, skill=self.glazing)
        self.assertEqual(saved.experience_years, 5)

    def test_experience_and_proficiency_are_optional(self):
        response = self.post(skill=self.glazing.id)
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertIsNone(response.data["experience_years"])
        self.assertEqual(response.data["proficiency_level"], "")

    def test_a_blank_proficiency_and_null_experience_are_accepted(self):
        response = self.post(skill=self.glazing.id, experience_years=None, proficiency_level="")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)

    def test_worker_can_add_several_skills(self):
        self.post(skill=self.glazing.id)
        self.post(skill=self.mirrors.id)
        self.post(skill=self.lettering.id)
        self.assertEqual(self.profile.worker_skills.count(), 3)

    def test_the_skill_is_attached_to_the_signed_in_worker_even_if_another_is_named(self):
        self.post(skill=self.glazing.id, worker=self.other_profile.id)
        self.assertTrue(WorkerSkill.objects.filter(worker=self.profile, skill=self.glazing).exists())
        self.assertFalse(WorkerSkill.objects.filter(worker=self.other_profile).exists())

    def test_adding_the_same_skill_twice_is_rejected(self):
        self.post(skill=self.glazing.id)
        response = self.post(skill=self.glazing.id, experience_years=2)
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("already added", str(response.data["skill"]))
        self.assertEqual(self.profile.worker_skills.count(), 1)

    def test_a_skill_that_does_not_exist_is_rejected(self):
        response = self.post(skill=999999)
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("skill", response.data)

    def test_a_skill_id_that_is_not_a_number_is_rejected(self):
        response = self.post(skill="plumber")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("skill", response.data)

    def test_the_skill_is_required(self):
        response = self.post(experience_years=3)
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("skill", response.data)

    def test_a_skill_cannot_be_filed_under_the_wrong_category(self):
        response = self.post(skill=self.glazing.id, category=self.signs.id)
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("does not belong", str(response.data["skill"]))
        self.assertEqual(self.profile.worker_skills.count(), 0)

    def test_an_unknown_category_is_rejected(self):
        response = self.post(skill=self.glazing.id, category=999999)
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("category", response.data)

    def test_an_invalid_proficiency_is_rejected(self):
        response = self.post(skill=self.glazing.id, proficiency_level="legend")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("proficiency_level", response.data)

    def test_all_four_proficiency_levels_are_accepted(self):
        skills = [self.glazing, self.mirrors, self.lettering, Skill.objects.create(category=self.glass, name="Tinting")]
        for skill, level in zip(skills, ["beginner", "intermediate", "advanced", "expert"]):
            with self.subTest(level=level):
                self.assertEqual(self.post(skill=skill.id, proficiency_level=level).status_code, status.HTTP_201_CREATED)

    def test_negative_experience_is_rejected(self):
        response = self.post(skill=self.glazing.id, experience_years=-1)
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("experience_years", response.data)

    def test_unrealistic_experience_is_rejected(self):
        self.assertEqual(self.post(skill=self.glazing.id, experience_years=61).status_code, status.HTTP_400_BAD_REQUEST)

    def test_non_numeric_experience_is_rejected(self):
        self.assertEqual(self.post(skill=self.glazing.id, experience_years="lots").status_code, status.HTTP_400_BAD_REQUEST)

    def test_a_worker_without_a_profile_is_told_to_create_one_first(self):
        newcomer = make_user("newcomer")
        self.as_user(newcomer)
        response = self.post(skill=self.glazing.id)
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertIn("profile", response.data["detail"])
        self.assertEqual(WorkerSkill.objects.count(), 0)


class ListUpdateRemoveWorkerSkillTests(SkillsTestCase):
    def setUp(self):
        super().setUp()
        self.mine = self.add(self.profile, self.glazing, experience_years=2, proficiency_level="beginner")
        self.mine_two = self.add(self.profile, self.lettering)
        self.theirs = self.add(self.other_profile, self.glazing, experience_years=9, proficiency_level="expert")
        self.as_user(self.worker)

    def test_worker_lists_only_their_own_skills_ordered_by_category(self):
        response = self.client.get(self.list_url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual([r["skill"]["name"] for r in response.data], ["Window glazing", "Hand lettering"])
        self.assertEqual(response.data[0]["category"]["name"], "Glass Work")

    def test_a_worker_with_no_profile_gets_an_empty_list(self):
        self.as_user(make_user("newcomer"))
        response = self.client.get(self.list_url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data, [])

    def test_worker_can_read_one_of_their_skills(self):
        response = self.client.get(self.detail_url(self.mine))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["experience_years"], 2)

    def test_worker_can_update_experience_and_proficiency(self):
        response = self.client.patch(self.detail_url(self.mine), {"experience_years": 6, "proficiency_level": "expert"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.mine.refresh_from_db()
        self.assertEqual((self.mine.experience_years, self.mine.proficiency_level), (6, "expert"))
        self.assertEqual(response.data["proficiency_label"], "Expert")

    def test_patch_changes_only_the_fields_sent(self):
        self.client.patch(self.detail_url(self.mine), {"experience_years": 7}, format="json")
        self.mine.refresh_from_db()
        self.assertEqual(self.mine.experience_years, 7)
        self.assertEqual(self.mine.proficiency_level, "beginner")

    def test_the_optional_details_can_be_cleared(self):
        response = self.client.patch(self.detail_url(self.mine), {"experience_years": None, "proficiency_level": ""}, format="json")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.mine.refresh_from_db()
        self.assertIsNone(self.mine.experience_years)
        self.assertEqual(self.mine.proficiency_level, "")

    def test_the_skill_itself_cannot_be_swapped_by_an_update(self):
        self.client.patch(self.detail_url(self.mine), {"skill": self.mirrors.id, "experience_years": 3}, format="json")
        self.mine.refresh_from_db()
        self.assertEqual(self.mine.skill, self.glazing)
        self.assertEqual(self.mine.experience_years, 3)

    def test_update_validation(self):
        for payload, field in (
            ({"experience_years": -2}, "experience_years"),
            ({"experience_years": 99}, "experience_years"),
            ({"proficiency_level": "legend"}, "proficiency_level"),
        ):
            with self.subTest(payload=payload):
                response = self.client.patch(self.detail_url(self.mine), payload, format="json")
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertIn(field, response.data)
        self.mine.refresh_from_db()
        self.assertEqual((self.mine.experience_years, self.mine.proficiency_level), (2, "beginner"))

    def test_worker_can_remove_a_skill(self):
        response = self.client.delete(self.detail_url(self.mine))
        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(WorkerSkill.objects.filter(pk=self.mine.pk).exists())
        self.assertTrue(Skill.objects.filter(pk=self.glazing.pk).exists())  # the catalogue is untouched
        self.assertEqual(self.client.get(self.list_url).data[0]["skill"]["name"], "Hand lettering")

    def test_put_is_not_supported(self):
        response = self.client.put(self.detail_url(self.mine), {"experience_years": 1}, format="json")
        self.assertEqual(response.status_code, status.HTTP_405_METHOD_NOT_ALLOWED)

    def test_a_removed_skill_can_be_added_again(self):
        self.client.delete(self.detail_url(self.mine))
        response = self.client.post(self.list_url, {"skill": self.glazing.id}, format="json")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)


class SkillOwnershipAndPermissionTests(SkillsTestCase):
    def setUp(self):
        super().setUp()
        self.theirs = self.add(self.other_profile, self.glazing, experience_years=9, proficiency_level="expert")

    def assertTheirsUnchanged(self):
        self.theirs.refresh_from_db()
        self.assertEqual((self.theirs.experience_years, self.theirs.proficiency_level), (9, "expert"))

    def test_a_worker_cannot_read_update_or_delete_another_workers_skill(self):
        self.as_user(self.worker)
        url = self.detail_url(self.theirs)
        self.assertEqual(self.client.get(url).status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(self.client.patch(url, {"experience_years": 1, "proficiency_level": "beginner"}, format="json").status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(self.client.delete(url).status_code, status.HTTP_404_NOT_FOUND)
        self.assertTrueExists(self.theirs)
        self.assertTheirsUnchanged()

    def assertTrueExists(self, worker_skill):
        self.assertTrue(WorkerSkill.objects.filter(pk=worker_skill.pk).exists())

    def test_a_workers_list_never_includes_other_workers_skills(self):
        self.as_user(self.worker)
        self.assertEqual(self.client.get(self.list_url).data, [])

    def test_customer_cannot_use_any_worker_skill_endpoint(self):
        self.as_user(self.customer)
        url = self.detail_url(self.theirs)
        checks = (
            self.client.get(self.list_url),
            self.client.post(self.list_url, {"skill": self.glazing.id}, format="json"),
            self.client.get(url),
            self.client.patch(url, {"experience_years": 1}, format="json"),
            self.client.delete(url),
        )
        for response in checks:
            self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(WorkerSkill.objects.count(), 1)
        self.assertTheirsUnchanged()

    def test_administrator_role_cannot_add_worker_skills(self):
        self.as_user(make_user("boss", Role.ADMIN))
        response = self.client.post(self.list_url, {"skill": self.glazing.id}, format="json")
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_signed_out_visitors_cannot_use_any_worker_skill_endpoint(self):
        url = self.detail_url(self.theirs)
        for method, target in (("get", self.list_url), ("post", self.list_url), ("get", url), ("patch", url), ("delete", url)):
            with self.subTest(method=method, target=target):
                response = getattr(self.client, method)(target, {"skill": self.glazing.id}, format="json")
                self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertTheirsUnchanged()

    def test_the_public_profile_url_accepts_no_skill_changes(self):
        self.as_user(self.customer)
        url = reverse("worker-profile-public", args=[self.other_profile.pk])
        for method in ("post", "put", "patch", "delete"):
            with self.subTest(method=method):
                response = getattr(self.client, method)(url, {"skills": []}, format="json")
                self.assertEqual(response.status_code, status.HTTP_405_METHOD_NOT_ALLOWED)
        self.assertTheirsUnchanged()

    def test_real_login_works_for_adding_a_skill(self):
        login = self.client.post(reverse("auth-login"), {"username": "juma", "password": PASSWORD}, format="json")
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {login.data['access']}")
        response = self.client.post(self.list_url, {"skill": self.glazing.id}, format="json")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)


class PublicProfileSkillsTests(SkillsTestCase):
    def public(self, profile=None):
        return self.client.get(reverse("worker-profile-public", args=[(profile or self.profile).pk]))

    def test_public_profile_lists_skills_grouped_by_category(self):
        self.add(self.profile, self.lettering, experience_years=1, proficiency_level="beginner")
        self.add(self.profile, self.mirrors)
        self.add(self.profile, self.glazing, experience_years=8, proficiency_level="expert")

        groups = self.public().data["skills"]

        self.assertEqual([g["category"]["name"] for g in groups], ["Glass Work", "Sign Writing"])
        self.assertEqual([s["name"] for s in groups[0]["skills"]], ["Mirror fitting", "Window glazing"])
        glazing = groups[0]["skills"][1]
        self.assertEqual(glazing["experience_years"], 8)
        self.assertEqual(glazing["proficiency_label"], "Expert")
        self.assertEqual(groups[1]["skills"][0]["name"], "Hand lettering")

    def test_categories_without_this_workers_skills_do_not_appear(self):
        self.add(self.profile, self.glazing)
        names = [g["category"]["name"] for g in self.public().data["skills"]]
        self.assertEqual(names, ["Glass Work"])  # not Sign Writing, nor any seeded category

    def test_a_worker_with_no_skills_has_an_empty_list(self):
        self.assertEqual(self.public().data["skills"], [])

    def test_anyone_can_see_the_skills_signed_out_or_as_a_customer(self):
        self.add(self.profile, self.glazing)
        self.assertEqual(len(self.public().data["skills"]), 1)
        self.as_user(self.customer)
        self.assertEqual(len(self.public().data["skills"]), 1)

    def test_each_worker_sees_only_their_own_skills_on_their_profile(self):
        self.add(self.profile, self.glazing)
        self.add(self.other_profile, self.lettering)
        self.assertEqual(self.public().data["skills"][0]["skills"][0]["name"], "Window glazing")
        self.assertEqual(self.public(self.other_profile).data["skills"][0]["skills"][0]["name"], "Hand lettering")

    def test_removed_skills_disappear_from_the_public_profile(self):
        selection = self.add(self.profile, self.glazing)
        self.as_user(self.worker)
        self.client.delete(reverse("worker-skill-detail", args=[selection.pk]))
        self.client.force_authenticate(None)
        self.assertEqual(self.public().data["skills"], [])

    def test_the_public_skills_expose_no_private_or_account_details(self):
        self.add(self.profile, self.glazing)
        body = self.public().content.decode()
        for secret in ("juma@example.com", "username", "password", "account_status", "worker_skill", "created_at"):
            self.assertNotIn(secret, body)

    def test_the_public_profile_does_not_query_per_skill(self):
        def queries(count):
            WorkerSkill.objects.filter(worker=self.profile).delete()
            for index in range(count):
                self.add(self.profile, Skill.objects.create(category=self.glass, name=f"Extra {count}-{index}"))
            with CaptureQueriesContext(connection) as captured:
                self.public()
            return len(captured)

        self.assertEqual(queries(1), queries(8))
