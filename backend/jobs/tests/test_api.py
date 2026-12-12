import shutil
import tempfile
from datetime import timedelta

from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APITestCase

from jobs.models import JobRequest, JobRequestImage, JobResponse
from portfolio.tests.base import make_image

from .base import make_customer, make_request, make_skills, make_worker

TEMP_PRIVATE = tempfile.mkdtemp(prefix="skillproof-test-jobs-")
S = JobRequest.Status
R = JobResponse.Status

CREATE = "/api/jobs/"
MINE = "/api/jobs/my-requests/"


def detail(pk):
    return f"/api/jobs/{pk}/"


@override_settings(PRIVATE_MEDIA_ROOT=TEMP_PRIVATE)
class JobAPITestCase(APITestCase):
    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        shutil.rmtree(TEMP_PRIVATE, ignore_errors=True)

    def setUp(self):
        cache.clear()
        self.wiring, self.pipes = make_skills()
        self.customer = make_customer("cust")
        self.customer2 = make_customer("cust2")
        self.electrician = make_worker("sparky", self.wiring)
        self.electrician2 = make_worker("volta", self.wiring)
        self.plumber = make_worker("pipes", self.pipes)

    def login(self, user):
        self.client.force_authenticate(user=user)

    def open_payload(self, **extra):
        data = {
            "title": "Fix faulty wiring",
            "description": "Kitchen sockets trip the breaker.",
            "skill": self.wiring.pk,
            "location": "Nairobi",
            "request_type": "open",
        }
        data.update(extra)
        return data

    def respond(self, job, worker, **extra):
        self.login(worker.user)
        return self.client.post(
            f"/api/jobs/{job.pk}/respond/", {"message": "I can help", **extra}, format="json"
        )


class AccessTests(JobAPITestCase):
    def test_unauthenticated_requests_are_refused(self):
        job = make_request(self.customer, self.wiring)
        for method, url in [
            ("get", MINE), ("post", CREATE), ("get", detail(job.pk)), ("get", "/api/jobs/available/"),
            ("get", "/api/jobs/my-responses/"), ("post", f"/api/jobs/{job.pk}/respond/"),
            ("get", "/api/jobs/images/1/file/"),
        ]:
            self.assertEqual(getattr(self.client, method)(url).status_code, 401, url)

    def test_workers_cannot_use_customer_endpoints_and_vice_versa(self):
        self.login(self.electrician.user)
        self.assertEqual(self.client.get(MINE).status_code, 403)
        self.assertEqual(self.client.post(CREATE, self.open_payload(), format="json").status_code, 403)
        self.login(self.customer)
        self.assertEqual(self.client.get("/api/jobs/available/").status_code, 403)
        self.assertEqual(self.client.get("/api/jobs/my-responses/").status_code, 403)


class CustomerRequestTests(JobAPITestCase):
    def test_create_open_request(self):
        self.login(self.customer)
        response = self.client.post(CREATE, self.open_payload(budget_min="500"), format="json")
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data["status"], "open")
        self.assertIsNone(response.data["assigned_worker"])
        self.assertEqual(JobRequest.objects.get().customer, self.customer)

    def test_create_direct_request(self):
        self.login(self.customer)
        payload = self.open_payload(request_type="direct", worker=self.electrician.pk)
        response = self.client.post(CREATE, payload, format="json")
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data["status"], "pending")
        self.assertEqual(response.data["assigned_worker"]["id"], self.electrician.pk)

    def test_direct_request_validation(self):
        self.login(self.customer)
        no_worker = self.open_payload(request_type="direct")
        self.assertEqual(self.client.post(CREATE, no_worker, format="json").status_code, 400)
        wrong_skill = self.open_payload(request_type="direct", worker=self.plumber.pk)
        self.assertIn("worker", self.client.post(CREATE, wrong_skill, format="json").data)
        open_with_worker = self.open_payload(worker=self.electrician.pk)
        self.assertEqual(self.client.post(CREATE, open_with_worker, format="json").status_code, 400)

    def test_budget_and_date_validation(self):
        self.login(self.customer)
        bad_budget = self.open_payload(budget_min="900", budget_max="100")
        self.assertEqual(self.client.post(CREATE, bad_budget, format="json").status_code, 400)
        yesterday = (timezone.localdate() - timedelta(days=1)).isoformat()
        self.assertEqual(
            self.client.post(CREATE, self.open_payload(preferred_date=yesterday), format="json").status_code, 400
        )

    def test_customer_sees_only_their_own_requests(self):
        mine = make_request(self.customer, self.wiring)
        theirs = make_request(self.customer2, self.wiring)
        self.login(self.customer)
        self.assertEqual([r["id"] for r in self.client.get(MINE).data], [mine.pk])
        self.assertEqual(self.client.get(detail(mine.pk)).status_code, 200)
        self.assertEqual(self.client.get(detail(theirs.pk)).status_code, 404)

    def test_edit_own_request_but_not_locked_fields(self):
        job = make_request(self.customer, self.wiring)
        self.login(self.customer)
        ok = self.client.patch(detail(job.pk), {"title": "New title", "budget_max": "2000"}, format="json")
        self.assertEqual(ok.status_code, 200, ok.data)
        self.assertEqual(ok.data["title"], "New title")
        for field, value in [("skill", self.pipes.pk), ("status", "accepted"), ("worker", self.electrician.pk)]:
            self.assertEqual(self.client.patch(detail(job.pk), {field: value}, format="json").status_code, 400, field)
        job.refresh_from_db()
        self.assertEqual(job.status, S.OPEN)

    def test_cannot_edit_or_cancel_another_customers_request(self):
        job = make_request(self.customer2, self.wiring)
        self.login(self.customer)
        self.assertEqual(self.client.patch(detail(job.pk), {"title": "Hacked"}, format="json").status_code, 404)
        self.assertEqual(self.client.post(f"/api/jobs/{job.pk}/cancel/").status_code, 404)
        self.assertEqual(self.client.get(f"/api/jobs/{job.pk}/responses/").status_code, 404)

    def test_cancel_and_cancelled_restrictions(self):
        job = make_request(self.customer, self.wiring)
        self.login(self.customer)
        self.assertEqual(self.client.post(f"/api/jobs/{job.pk}/cancel/").data["status"], "cancelled")
        self.assertEqual(self.client.post(f"/api/jobs/{job.pk}/cancel/").status_code, 409)
        self.assertEqual(self.client.patch(detail(job.pk), {"title": "x"}, format="json").status_code, 409)
        self.assertEqual(self.respond(job, self.electrician).status_code, 404)  # no longer visible to new workers


class WorkerTests(JobAPITestCase):
    def test_available_lists_only_matching_open_requests(self):
        wiring = make_request(self.customer, self.wiring)
        make_request(self.customer, self.pipes)
        make_request(self.customer, self.wiring, "direct", worker=self.electrician2)
        self.login(self.electrician.user)
        self.assertEqual([r["id"] for r in self.client.get("/api/jobs/available/").data], [wiring.pk])

    def test_worker_view_hides_customer_identity(self):
        job = make_request(self.customer, self.wiring)
        self.login(self.electrician.user)
        data = self.client.get(detail(job.pk)).data
        self.assertNotIn("customer", data)
        self.assertNotIn("customer_username", data)
        self.assertTrue(data["can_respond"])

    def test_assigned_to_me_and_privacy_of_direct_requests(self):
        direct = make_request(self.customer, self.wiring, "direct", worker=self.electrician)
        self.login(self.electrician.user)
        self.assertEqual([r["id"] for r in self.client.get("/api/jobs/assigned-to-me/").data], [direct.pk])
        self.assertEqual(self.client.get(detail(direct.pk)).status_code, 200)
        for other in (self.electrician2, self.plumber):
            self.login(other.user)
            self.assertEqual(self.client.get(detail(direct.pk)).status_code, 404)
            self.assertEqual(self.client.get("/api/jobs/assigned-to-me/").data, [])
            self.assertEqual(self.respond(direct, other).status_code, 404)

    def test_respond_to_open_and_direct_requests(self):
        open_job = make_request(self.customer, self.wiring)
        direct = make_request(self.customer, self.wiring, "direct", worker=self.electrician)
        first = self.respond(open_job, self.electrician, proposed_price="1500", estimated_completion_days=2)
        self.assertEqual(first.status_code, 201, first.data)
        self.assertEqual(self.respond(direct, self.electrician).status_code, 201)
        self.assertEqual(len(self.client.get("/api/jobs/my-responses/").data), 2)

    def test_worker_without_skill_cannot_respond(self):
        open_job = make_request(self.customer, self.wiring)
        self.assertEqual(self.respond(open_job, self.plumber).status_code, 404)

    def test_duplicate_response_is_refused(self):
        job = make_request(self.customer, self.wiring)
        self.assertEqual(self.respond(job, self.electrician).status_code, 201)
        self.assertEqual(self.respond(job, self.electrician).status_code, 409)

    def test_response_validation(self):
        job = make_request(self.customer, self.wiring)
        self.login(self.electrician.user)
        self.assertEqual(self.client.post(f"/api/jobs/{job.pk}/respond/", {"message": "  "}, format="json").status_code, 400)
        bad = {"message": "ok", "estimated_completion_days": 0}
        self.assertEqual(self.client.post(f"/api/jobs/{job.pk}/respond/", bad, format="json").status_code, 400)

    def test_update_and_withdraw_own_response_only(self):
        job = make_request(self.customer, self.wiring)
        response_id = self.respond(job, self.electrician).data["id"]
        patched = self.client.patch(f"/api/jobs/responses/{response_id}/", {"proposed_price": "900"}, format="json")
        self.assertEqual(patched.status_code, 200, patched.data)
        self.login(self.electrician2.user)
        self.assertEqual(self.client.post(f"/api/jobs/responses/{response_id}/withdraw/").status_code, 404)
        self.assertEqual(self.client.patch(f"/api/jobs/responses/{response_id}/", {"message": "x"}, format="json").status_code, 404)
        self.login(self.electrician.user)
        self.assertEqual(self.client.post(f"/api/jobs/responses/{response_id}/withdraw/").data["status"], "withdrawn")
        self.assertEqual(self.client.post(f"/api/jobs/responses/{response_id}/withdraw/").status_code, 409)

    def test_worker_cannot_modify_customer_request(self):
        job = make_request(self.customer, self.wiring)
        self.login(self.electrician.user)
        for payload in ({"title": "Mine now"}, {"budget_max": "1"}, {"customer": self.electrician.user.pk}):
            self.assertEqual(self.client.patch(detail(job.pk), payload, format="json").status_code, 403)
        self.assertEqual(self.client.post(f"/api/jobs/{job.pk}/cancel/").status_code, 403)


class ResponseDecisionTests(JobAPITestCase):
    def setUp(self):
        super().setUp()
        self.job = make_request(self.customer, self.wiring)
        self.first = self.respond(self.job, self.electrician).data["id"]
        self.second = self.respond(self.job, self.electrician2).data["id"]

    def url(self, response_id, action, job=None):
        return f"/api/jobs/{(job or self.job).pk}/responses/{response_id}/{action}/"

    def test_customer_sees_responses(self):
        self.login(self.customer)
        self.assertEqual(len(self.client.get(f"/api/jobs/{self.job.pk}/responses/").data), 2)

    def test_accept_then_conflicting_accept_is_refused(self):
        self.login(self.customer)
        ok = self.client.post(self.url(self.first, "accept"))
        self.assertEqual(ok.status_code, 200, ok.data)
        self.assertEqual(ok.data["request"]["status"], "accepted")
        self.assertEqual(ok.data["request"]["assigned_worker"]["id"], self.electrician.pk)
        self.assertEqual(self.client.post(self.url(self.second, "accept")).status_code, 409)
        self.assertEqual(JobResponse.objects.filter(job_request=self.job, status=R.ACCEPTED).count(), 1)

    def test_decline_keeps_open_request_open(self):
        self.login(self.customer)
        self.assertEqual(self.client.post(self.url(self.first, "decline")).status_code, 200)
        self.job.refresh_from_db()
        self.assertEqual(self.job.status, S.OPEN)
        self.assertEqual(self.client.post(self.url(self.first, "accept")).status_code, 409)

    def test_workers_and_other_customers_cannot_decide(self):
        for user in (self.electrician.user, self.customer2):
            self.login(user)
            for action in ("accept", "decline"):
                self.assertIn(self.client.post(self.url(self.first, action)).status_code, (403, 404))
        self.assertEqual(JobResponse.objects.get(pk=self.first).status, R.PENDING)

    def test_cannot_accept_a_response_belonging_to_another_request(self):
        other = make_request(self.customer, self.wiring)
        self.login(self.customer)
        self.assertEqual(self.client.post(self.url(self.first, "accept", job=other)).status_code, 404)

    def test_withdrawn_response_cannot_be_accepted(self):
        self.login(self.electrician.user)
        self.client.post(f"/api/jobs/responses/{self.first}/withdraw/")
        self.login(self.customer)
        self.assertEqual(self.client.post(self.url(self.first, "accept")).status_code, 409)

    def test_no_responses_after_acceptance(self):
        self.login(self.customer)
        self.client.post(self.url(self.first, "accept"))
        extra = make_worker("third", self.wiring)
        self.assertEqual(self.respond(self.job, extra).status_code, 404)

    def test_direct_request_decline_ends_it(self):
        direct = make_request(self.customer, self.wiring, "direct", worker=self.electrician)
        response_id = self.respond(direct, self.electrician).data["id"]
        self.login(self.customer)
        result = self.client.post(self.url(response_id, "decline", job=direct))
        self.assertEqual(result.data["request"]["status"], "declined")


class ImageTests(JobAPITestCase):
    def upload(self, job, **kw):
        return self.client.post(
            f"/api/jobs/{job.pk}/images/", {"image": kw.pop("image", make_image()), **kw}, format="multipart"
        )

    def test_upload_and_access_rules(self):
        job = make_request(self.customer, self.wiring)
        self.login(self.customer)
        created = self.upload(job, caption="Fuse box")
        self.assertEqual(created.status_code, 201, created.data)
        url = f"/api/jobs/images/{created.data['id']}/file/"
        self.assertEqual(self.client.get(url).status_code, 200)
        self.login(self.electrician.user)  # skilled worker, request open: allowed
        self.assertEqual(self.client.get(url).status_code, 200)
        self.login(self.plumber.user)  # wrong skill
        self.assertEqual(self.client.get(url).status_code, 404)
        self.login(self.customer2)
        self.assertEqual(self.client.get(url).status_code, 404)

    def test_direct_request_photos_are_private_to_the_assigned_worker(self):
        job = make_request(self.customer, self.wiring, "direct", worker=self.electrician)
        self.login(self.customer)
        url = f"/api/jobs/images/{self.upload(job).data['id']}/file/"
        self.login(self.electrician2.user)
        self.assertEqual(self.client.get(url).status_code, 404)
        self.login(self.electrician.user)
        self.assertEqual(self.client.get(url).status_code, 200)

    def test_validation(self):
        job = make_request(self.customer, self.wiring)
        self.login(self.customer)
        not_image = SimpleUploadedFile("x.png", b"not an image", content_type="image/png")
        self.assertEqual(self.upload(job, image=not_image).status_code, 400)
        wrong_type = SimpleUploadedFile("x.gif", b"GIF89a", content_type="image/gif")
        self.assertEqual(self.upload(job, image=wrong_type).status_code, 400)
        huge = make_image(name="big.png", size=(2000, 2000), noise=True)
        self.assertEqual(self.upload(job, image=huge).status_code, 400)

    def test_maximum_images_per_request(self):
        job = make_request(self.customer, self.wiring)
        self.login(self.customer)
        for _ in range(5):
            self.assertEqual(self.upload(job).status_code, 201)
        self.assertEqual(self.upload(job).status_code, 400)
        self.assertEqual(JobRequestImage.objects.filter(job_request=job).count(), 5)

    def test_only_owner_uploads_and_deletes(self):
        job = make_request(self.customer, self.wiring)
        self.login(self.customer)
        image_id = self.upload(job).data["id"]
        for user in (self.customer2, self.electrician.user):
            self.login(user)
            self.assertIn(self.upload(job).status_code, (403, 404))
            self.assertIn(self.client.delete(f"/api/jobs/{job.pk}/images/{image_id}/").status_code, (403, 404))
        self.login(self.customer)
        self.assertEqual(self.client.delete(f"/api/jobs/{job.pk}/images/{image_id}/").status_code, 204)

    def test_photographs_cannot_change_after_request_is_cancelled(self):
        job = make_request(self.customer, self.wiring)
        self.login(self.customer)
        self.client.post(f"/api/jobs/{job.pk}/cancel/")
        self.assertEqual(self.upload(job).status_code, 409)
