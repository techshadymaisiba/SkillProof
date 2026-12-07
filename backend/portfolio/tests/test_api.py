from datetime import timedelta

from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.urls import reverse
from django.utils import timezone
from rest_framework import status

from accounts.choices import AccountStatus, Role
from portfolio.models import PortfolioProject, ProjectSkill
from workers.models import WorkerSkill

from .base import PortfolioTestCase, make_user


class CreateProjectTests(PortfolioTestCase):
    def setUp(self):
        super().setUp()
        self.as_user(self.worker)

    def post(self, **overrides):
        return self.client.post(self.list_url, self.payload(**overrides), format="json")

    def test_worker_can_create_a_project(self):
        response = self.post()
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        project = PortfolioProject.objects.get(worker=self.profile)
        self.assertEqual(project.title, "Shopfront glazing")
        self.assertEqual(response.data["skills"][0]["name"], "Window glazing")
        self.assertEqual(response.data["skills"][0]["category"]["name"], "Glass Work")
        self.assertEqual(response.data["images"], [])

    def test_a_new_project_is_private_unless_the_worker_says_otherwise(self):
        self.assertEqual(self.post().data["visibility"], "private")
        self.assertEqual(self.post(title="Second", visibility="public").data["visibility"], "public")

    def test_the_owner_is_always_the_signed_in_worker(self):
        self.post(worker=self.other_profile.id)
        self.assertEqual(PortfolioProject.objects.filter(worker=self.other_profile).count(), 0)
        self.assertEqual(PortfolioProject.objects.filter(worker=self.profile).count(), 1)

    def test_required_fields(self):
        for field in ("title", "description", "problem_statement", "solution_description", "completion_date"):
            with self.subTest(field=field):
                data = self.payload()
                del data[field]
                response = self.client.post(self.list_url, data, format="json")
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertIn(field, response.data)

    def test_blank_and_whitespace_text_is_rejected(self):
        for field in ("title", "description", "problem_statement", "solution_description"):
            for value in ("", "     "):
                with self.subTest(field=field, value=value):
                    response = self.post(**{field: value})
                    self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                    self.assertIn(field, response.data)
        self.assertEqual(PortfolioProject.objects.count(), 0)

    def test_an_empty_submission_is_rejected(self):
        response = self.client.post(self.list_url, {}, format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(
            set(response.data), {"title", "description", "problem_statement", "solution_description", "completion_date"}
        )

    def test_a_future_completion_date_is_rejected(self):
        tomorrow = str(timezone.localdate() + timedelta(days=1))
        response = self.post(completion_date=tomorrow)
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("future", str(response.data["completion_date"]))

    def test_today_and_the_past_are_accepted(self):
        self.assertEqual(self.post(completion_date=str(timezone.localdate())).status_code, status.HTTP_201_CREATED)
        self.assertEqual(self.post(completion_date="2019-05-01").status_code, status.HTTP_201_CREATED)

    def test_a_malformed_date_is_rejected(self):
        self.assertEqual(self.post(completion_date="last week").status_code, status.HTTP_400_BAD_REQUEST)

    def test_length_limits(self):
        for field, limit in (("title", 120), ("description", 2000), ("problem_statement", 1500),
                             ("solution_description", 1500), ("location", 100)):
            with self.subTest(field=field):
                self.assertEqual(self.post(**{field: "x" * (limit + 1)}).status_code, status.HTTP_400_BAD_REQUEST)
                self.assertEqual(self.post(**{field: "x" * limit}).status_code, status.HTTP_201_CREATED)

    def test_an_invalid_visibility_is_rejected(self):
        response = self.post(visibility="friends-only")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("visibility", response.data)

    def test_location_and_skills_are_optional(self):
        data = self.payload()
        del data["location"], data["skill_ids"]
        response = self.client.post(self.list_url, data, format="json")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["skills"], [])

    def test_a_worker_without_a_profile_is_told_to_create_one(self):
        self.as_user(make_user("newcomer"))
        response = self.post(skill_ids=[])
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertIn("profile", response.data["detail"])


class ProjectSkillRuleTests(PortfolioTestCase):
    def setUp(self):
        super().setUp()
        self.as_user(self.worker)

    def test_several_of_the_workers_skills_can_be_linked(self):
        response = self.client.post(self.list_url, self.payload(skill_ids=[self.glazing.id, self.mirrors.id]), format="json")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual({s["name"] for s in response.data["skills"]}, {"Window glazing", "Mirror fitting"})

    def test_a_catalogue_skill_that_is_not_on_the_workers_profile_is_rejected(self):
        response = self.client.post(self.list_url, self.payload(skill_ids=[self.unowned.id]), format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("on your profile", str(response.data["skill_ids"]))
        self.assertEqual(PortfolioProject.objects.count(), 0)

    def test_another_workers_skill_is_rejected(self):
        response = self.client.post(self.list_url, self.payload(skill_ids=[self.lettering.id]), format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_a_skill_that_does_not_exist_is_rejected(self):
        response = self.client.post(self.list_url, self.payload(skill_ids=[999999]), format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("skill_ids", response.data)

    def test_one_bad_skill_rejects_the_whole_request(self):
        response = self.client.post(self.list_url, self.payload(skill_ids=[self.glazing.id, self.unowned.id]), format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(PortfolioProject.objects.count(), 0)

    def test_repeated_ids_are_linked_once(self):
        response = self.client.post(self.list_url, self.payload(skill_ids=[self.glazing.id, self.glazing.id]), format="json")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(len(response.data["skills"]), 1)

    def test_an_update_replaces_the_skills(self):
        project = self.make_project()
        ProjectSkill.objects.create(project=project, skill=self.glazing)
        response = self.client.patch(self.detail_url(project), {"skill_ids": [self.mirrors.id]}, format="json")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual([s["name"] for s in response.data["skills"]], ["Mirror fitting"])

    def test_an_update_can_clear_the_skills(self):
        project = self.make_project()
        ProjectSkill.objects.create(project=project, skill=self.glazing)
        response = self.client.patch(self.detail_url(project), {"skill_ids": []}, format="json")
        self.assertEqual(response.data["skills"], [])

    def test_an_update_without_skill_ids_leaves_them_alone(self):
        project = self.make_project()
        ProjectSkill.objects.create(project=project, skill=self.glazing)
        response = self.client.patch(self.detail_url(project), {"title": "Renamed"}, format="json")
        self.assertEqual(len(response.data["skills"]), 1)

    def test_an_update_cannot_add_a_skill_the_worker_does_not_have(self):
        project = self.make_project()
        response = self.client.patch(self.detail_url(project), {"skill_ids": [self.unowned.id]}, format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(project.skills.count(), 0)

    def test_removing_the_skill_from_the_profile_removes_it_from_projects(self):
        project = self.make_project()
        ProjectSkill.objects.create(project=project, skill=self.glazing)
        selection = WorkerSkill.objects.get(worker=self.profile, skill=self.glazing)
        self.client.delete(reverse("worker-skill-detail", args=[selection.pk]))
        self.assertEqual(project.skills.count(), 0)


class OwnerProjectManagementTests(PortfolioTestCase):
    def setUp(self):
        super().setUp()
        self.project = self.make_project(title="Mine", visibility="public")
        self.private = self.make_project(title="Mine, private")
        self.theirs = self.make_project(self.other_profile, title="Theirs")
        self.as_user(self.worker)

    def test_the_list_shows_only_the_workers_own_projects_public_and_private(self):
        response = self.client.get(self.list_url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual({p["title"] for p in response.data}, {"Mine", "Mine, private"})
        item = next(p for p in response.data if p["title"] == "Mine")
        self.assertEqual(item["visibility"], "public")
        self.assertEqual(item["visibility_label"], "Public")
        self.assertIsNone(item["cover_image"])
        self.assertEqual(item["image_count"], 0)

    def test_the_owner_can_read_a_project_in_full(self):
        response = self.client.get(self.detail_url(self.private))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["problem_statement"], "The problem.")
        self.assertEqual(response.data["visibility"], "private")

    def test_patch_changes_only_the_fields_sent(self):
        response = self.client.patch(self.detail_url(self.project), {"title": "Renamed"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.project.refresh_from_db()
        self.assertEqual(self.project.title, "Renamed")
        self.assertEqual(self.project.description, "What was done.")
        self.assertEqual(self.project.visibility, "public")

    def test_visibility_can_be_changed_both_ways(self):
        self.client.patch(self.detail_url(self.project), {"visibility": "private"}, format="json")
        self.project.refresh_from_db()
        self.assertEqual(self.project.visibility, "private")
        self.client.patch(self.detail_url(self.project), {"visibility": "public"}, format="json")
        self.project.refresh_from_db()
        self.assertEqual(self.project.visibility, "public")

    def test_update_validation(self):
        for payload, field in (
            ({"title": ""}, "title"),
            ({"completion_date": str(timezone.localdate() + timedelta(days=3))}, "completion_date"),
            ({"visibility": "everyone"}, "visibility"),
            ({"description": "x" * 2001}, "description"),
        ):
            with self.subTest(payload=payload):
                response = self.client.patch(self.detail_url(self.project), payload, format="json")
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertIn(field, response.data)
        self.project.refresh_from_db()
        self.assertEqual(self.project.title, "Mine")

    def test_the_owner_cannot_be_changed_by_an_update(self):
        self.client.patch(self.detail_url(self.project), {"worker": self.other_profile.id}, format="json")
        self.project.refresh_from_db()
        self.assertEqual(self.project.worker, self.profile)

    def test_the_owner_can_delete_a_project(self):
        response = self.client.delete(self.detail_url(self.project))
        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(PortfolioProject.objects.filter(pk=self.project.pk).exists())
        self.assertTrue(PortfolioProject.objects.filter(pk=self.private.pk).exists())

    def test_put_is_not_supported(self):
        self.assertEqual(self.client.put(self.detail_url(self.project), self.payload(), format="json").status_code, status.HTTP_405_METHOD_NOT_ALLOWED)


class OwnershipAndPermissionTests(PortfolioTestCase):
    def setUp(self):
        super().setUp()
        self.theirs = self.make_project(self.other_profile, title="Theirs, private")
        self.theirs_public = self.make_project(self.other_profile, title="Theirs, public", visibility="public")

    def assertUntouched(self):
        self.theirs.refresh_from_db()
        self.assertEqual(self.theirs.title, "Theirs, private")
        self.assertTrue(PortfolioProject.objects.filter(pk=self.theirs.pk).exists())

    def test_a_worker_cannot_read_change_or_delete_another_workers_project(self):
        self.as_user(self.worker)
        url = self.detail_url(self.theirs)
        self.assertEqual(self.client.get(url).status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(self.client.patch(url, {"title": "Hacked"}, format="json").status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(self.client.delete(url).status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(self.client.get(self.detail_url(self.theirs_public)).status_code, status.HTTP_404_NOT_FOUND)
        self.assertUntouched()

    def test_a_workers_list_never_contains_other_workers_projects(self):
        self.as_user(self.worker)
        self.assertEqual(self.client.get(self.list_url).data, [])

    def test_customers_cannot_use_any_owner_endpoint(self):
        self.as_user(self.customer)
        url = self.detail_url(self.theirs)
        responses = (
            self.client.get(self.list_url),
            self.client.post(self.list_url, self.payload(), format="json"),
            self.client.get(url),
            self.client.patch(url, {"title": "Hacked"}, format="json"),
            self.client.delete(url),
        )
        for response in responses:
            self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertUntouched()
        self.assertEqual(PortfolioProject.objects.filter(title="Shopfront glazing").count(), 0)

    def test_the_administrator_role_cannot_create_projects(self):
        self.as_user(make_user("boss", Role.ADMIN))
        self.assertEqual(self.client.post(self.list_url, self.payload(), format="json").status_code, status.HTTP_403_FORBIDDEN)

    def test_signed_out_visitors_cannot_use_any_owner_endpoint(self):
        url = self.detail_url(self.theirs)
        for method, target in (("get", self.list_url), ("post", self.list_url), ("get", url), ("patch", url), ("delete", url)):
            with self.subTest(method=method, target=target):
                self.assertEqual(getattr(self.client, method)(target, {}, format="json").status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertUntouched()

    def test_the_public_urls_accept_no_changes_from_anyone(self):
        urls = (
            reverse("public-project", args=[self.theirs_public.pk]),
            reverse("worker-portfolio", args=[self.other_profile.pk]),
        )
        for user in (None, self.customer, self.worker, self.other):
            self.client.force_authenticate(user)
            for url in urls:
                for method in ("post", "put", "patch", "delete"):
                    with self.subTest(user=getattr(user, "username", None), url=url, method=method):
                        response = getattr(self.client, method)(url, {"title": "Hacked"}, format="json")
                        self.assertEqual(response.status_code, status.HTTP_405_METHOD_NOT_ALLOWED)
        self.theirs_public.refresh_from_db()
        self.assertEqual(self.theirs_public.title, "Theirs, public")

    def test_a_suspended_worker_cannot_use_the_owner_endpoints(self):
        self.worker.account.account_status = AccountStatus.SUSPENDED
        self.worker.account.save()
        self.as_user(self.worker)
        self.assertEqual(self.client.get(self.list_url).status_code, status.HTTP_403_FORBIDDEN)

    def test_real_login_works_for_creating_a_project(self):
        token = self.login_token()
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
        self.assertEqual(self.client.post(self.list_url, self.payload(), format="json").status_code, status.HTTP_201_CREATED)


class PublicVisibilityTests(PortfolioTestCase):
    def setUp(self):
        super().setUp()
        self.public = self.make_project(title="Public job", visibility="public")
        self.hidden = self.make_project(title="Private job", visibility="private")
        ProjectSkill.objects.create(project=self.public, skill=self.glazing)
        self.theirs = self.make_project(self.other_profile, title="Other worker's public job", visibility="public")
        self.worker_list = reverse("worker-portfolio", args=[self.profile.pk])

    def detail(self, project):
        return reverse("public-project", args=[project.pk])

    def test_anyone_sees_only_a_workers_public_projects(self):
        response = self.client.get(self.worker_list)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual([p["title"] for p in response.data], ["Public job"])

    def test_the_same_list_for_customers_and_other_workers(self):
        for user in (self.customer, self.other):
            self.client.force_authenticate(user)
            self.assertEqual([p["title"] for p in self.client.get(self.worker_list).data], ["Public job"])

    def test_even_the_owner_gets_only_public_projects_from_the_public_endpoints(self):
        self.as_user(self.worker)
        self.assertEqual([p["title"] for p in self.client.get(self.worker_list).data], ["Public job"])
        self.assertEqual(self.client.get(self.detail(self.hidden)).status_code, status.HTTP_404_NOT_FOUND)

    def test_a_private_project_is_a_404_for_everyone_on_the_public_detail_endpoint(self):
        for user in (None, self.customer, self.other):
            with self.subTest(user=getattr(user, "username", None)):
                self.client.force_authenticate(user)
                self.assertEqual(self.client.get(self.detail(self.hidden)).status_code, status.HTTP_404_NOT_FOUND)

    def test_a_private_project_is_indistinguishable_from_one_that_does_not_exist(self):
        private = self.client.get(self.detail(self.hidden))
        missing = self.client.get(reverse("public-project", args=[999999]))
        self.assertEqual(private.status_code, missing.status_code)
        self.assertEqual(private.data, missing.data)

    def test_a_public_project_can_be_read_in_full(self):
        response = self.client.get(self.detail(self.public))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["title"], "Public job")
        self.assertEqual(response.data["problem_statement"], "The problem.")
        self.assertEqual(response.data["skills"][0]["category"]["name"], "Glass Work")
        self.assertEqual(response.data["worker"], {"id": self.profile.pk, "professional_name": "Juma Glass"})

    def test_publishing_and_unpublishing_takes_effect_immediately(self):
        self.as_user(self.worker)
        self.client.patch(self.detail_url(self.hidden), {"visibility": "public"}, format="json")
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(self.detail(self.hidden)).status_code, status.HTTP_200_OK)
        self.as_user(self.worker)
        self.client.patch(self.detail_url(self.hidden), {"visibility": "private"}, format="json")
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(self.detail(self.hidden)).status_code, status.HTTP_404_NOT_FOUND)

    def test_the_public_responses_expose_no_private_or_account_details(self):
        for response in (self.client.get(self.worker_list), self.client.get(self.detail(self.public))):
            body = response.content.decode()
            for secret in ("visibility", "created_at", "updated_at", "juma@example.com", "username", "password", "account_status"):
                self.assertNotIn(secret, body)

    def test_the_public_project_has_no_invented_reputation_fields(self):
        data = self.client.get(self.detail(self.public)).data
        for invented in ("rating", "reviews", "verified", "customer", "price", "cost", "testimonial"):
            self.assertFalse([k for k in data if invented in k.lower()], invented)

    def test_projects_of_a_suspended_account_are_not_public(self):
        self.worker.account.account_status = AccountStatus.SUSPENDED
        self.worker.account.save()
        self.assertEqual(self.client.get(self.worker_list).data, [])
        self.assertEqual(self.client.get(self.detail(self.public)).status_code, status.HTTP_404_NOT_FOUND)

    def test_a_stale_token_does_not_break_the_public_pages(self):
        self.client.credentials(HTTP_AUTHORIZATION="Bearer not.a.token")
        self.assertEqual(self.client.get(self.worker_list).status_code, status.HTTP_200_OK)
        self.assertEqual(self.client.get(self.detail(self.public)).status_code, status.HTTP_200_OK)

    def test_an_unknown_worker_has_an_empty_public_portfolio(self):
        response = self.client.get(reverse("worker-portfolio", args=[999999]))
        self.assertEqual((response.status_code, response.data), (status.HTTP_200_OK, []))

    def test_the_public_list_does_not_query_per_project(self):
        def queries(count):
            PortfolioProject.objects.filter(worker=self.profile).delete()
            for index in range(count):
                project = self.make_project(title=f"Job {count}-{index}", visibility="public")
                ProjectSkill.objects.create(project=project, skill=self.glazing)
            with CaptureQueriesContext(connection) as captured:
                self.client.get(self.worker_list)
            return len(captured)

        self.assertEqual(queries(1), queries(6))
