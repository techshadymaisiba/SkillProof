from jobs.models import JobCompletion, JobRequest
from portfolio.tests.base import make_image

from .base import make_request
from .test_api import JobAPITestCase, detail

S = JobRequest.Status
C = JobCompletion.Status


class CompletionAPITestCase(JobAPITestCase):
    def setUp(self):
        super().setUp()
        self.job = make_request(self.customer, self.wiring)
        response_id = self.respond(self.job, self.electrician).data["id"]
        self.login(self.customer)
        self.client.post(f"/api/jobs/{self.job.pk}/responses/{response_id}/accept/")
        self.url = f"/api/jobs/{self.job.pk}/completion/"

    def submit(self, worker=None, description="Rewired the kitchen sockets.", images=None):
        self.login((worker or self.electrician).user)
        data = {"description": description}
        if images is not None:
            data["images"] = images
        return self.client.post(self.url, data, format="multipart")

    def as_customer_detail(self):
        self.login(self.customer)
        return self.client.get(detail(self.job.pk)).data

    def as_worker_detail(self):
        self.login(self.electrician.user)
        return self.client.get(detail(self.job.pk)).data


class SubmissionTests(CompletionAPITestCase):
    def test_assigned_worker_submits_with_photos(self):
        response = self.submit(images=[make_image(name="a.png"), make_image(name="b.png")])
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data["status"], "submitted")
        self.assertEqual(len(response.data["images"]), 2)
        self.job.refresh_from_db()
        self.assertEqual(self.job.status, S.AWAITING_CONFIRMATION)

    def test_photographs_are_optional(self):
        self.assertEqual(self.submit().status_code, 201)

    def test_customer_sees_the_submission_and_can_load_the_photos(self):
        self.submit(images=[make_image(name="a.png")])
        data = self.as_customer_detail()
        self.assertEqual(data["status"], "awaiting_confirmation")
        completion = data["completions"][0]
        self.assertEqual(completion["description"], "Rewired the kitchen sockets.")
        image_id = completion["images"][0]["id"]
        self.assertEqual(self.client.get(f"/api/jobs/completion-images/{image_id}/file/").status_code, 200)

    def test_evidence_photographs_are_private_to_the_two_parties(self):
        self.submit(images=[make_image(name="a.png")])
        image_id = self.as_customer_detail()["completions"][0]["images"][0]["id"]
        url = f"/api/jobs/completion-images/{image_id}/file/"
        self.login(self.electrician.user)
        self.assertEqual(self.client.get(url).status_code, 200)
        for outsider in (self.customer2, self.electrician2.user, self.plumber.user):
            self.login(outsider)
            self.assertEqual(self.client.get(url).status_code, 404)
        self.client.force_authenticate(user=None)
        self.assertEqual(self.client.get(url).status_code, 401)

    def test_validation(self):
        self.assertEqual(self.submit(description="  ").status_code, 400)
        self.assertEqual(self.submit(images=[make_image(name=f"{i}.png") for i in range(6)]).status_code, 400)
        from django.core.files.uploadedfile import SimpleUploadedFile

        fake = SimpleUploadedFile("x.png", b"not an image", content_type="image/png")
        self.assertEqual(self.submit(images=[fake]).status_code, 400)
        self.assertEqual(JobCompletion.objects.count(), 0)
        self.job.refresh_from_db()
        self.assertEqual(self.job.status, S.ACCEPTED)

    def test_cannot_submit_twice_while_waiting(self):
        self.assertEqual(self.submit().status_code, 201)
        self.assertEqual(self.submit().status_code, 409)

    def test_a_worker_who_is_not_assigned_cannot_submit(self):
        self.assertEqual(self.submit(worker=self.electrician2).status_code, 404)  # cannot even see it
        open_job = make_request(self.customer, self.wiring)  # visible to skilled workers, but not theirs
        self.login(self.electrician.user)
        response = self.client.post(f"/api/jobs/{open_job.pk}/completion/", {"description": "Done"}, format="multipart")
        self.assertEqual(response.status_code, 403)

    def test_cannot_submit_before_the_request_is_accepted(self):
        direct = make_request(self.customer, self.wiring, "direct", worker=self.electrician)
        self.login(self.electrician.user)
        response = self.client.post(f"/api/jobs/{direct.pk}/completion/", {"description": "Done"}, format="multipart")
        self.assertEqual(response.status_code, 409)

    def test_customers_cannot_submit_completion(self):
        self.login(self.customer)
        self.assertEqual(self.client.post(self.url, {"description": "Done"}, format="multipart").status_code, 403)

    def test_worker_detail_shows_history_only_to_the_assigned_worker(self):
        self.submit()
        data = self.as_worker_detail()
        self.assertEqual(len(data["completions"]), 1)
        self.assertFalse(data["can_submit_completion"])  # already waiting


class ConfirmationTests(CompletionAPITestCase):
    def confirm(self, user=None):
        self.login(user or self.customer)
        return self.client.post(f"{self.url}confirm/")

    def test_customer_confirms_and_the_job_is_completed(self):
        self.submit()
        response = self.confirm()
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data["status"], "completed")
        self.assertIsNotNone(response.data["completed_at"])
        self.assertEqual(response.data["completions"][0]["status"], "confirmed")

    def test_worker_cannot_complete_the_job_themselves(self):
        self.submit()
        self.assertEqual(self.confirm(self.electrician.user).status_code, 403)
        self.job.refresh_from_db()
        self.assertEqual(self.job.status, S.AWAITING_CONFIRMATION)

    def test_another_customer_cannot_confirm_or_reject(self):
        self.submit()
        self.assertEqual(self.confirm(self.customer2).status_code, 404)
        self.login(self.customer2)
        self.assertEqual(self.client.post(f"{self.url}reject/", {"reason": "No"}, format="json").status_code, 404)
        self.job.refresh_from_db()
        self.assertEqual(self.job.status, S.AWAITING_CONFIRMATION)

    def test_anonymous_requests_are_refused(self):
        self.client.force_authenticate(user=None)
        for suffix in ("", "confirm/", "reject/"):
            self.assertEqual(self.client.post(f"{self.url}{suffix}").status_code, 401, suffix)

    def test_nothing_to_confirm_is_a_conflict(self):
        self.assertEqual(self.confirm().status_code, 409)
        self.submit()
        self.assertEqual(self.confirm().status_code, 200)
        self.assertEqual(self.confirm().status_code, 409)

    def test_completed_job_cannot_be_cancelled_or_resubmitted(self):
        self.submit()
        self.confirm()
        self.login(self.customer)
        self.assertEqual(self.client.post(f"/api/jobs/{self.job.pk}/cancel/").status_code, 409)
        self.assertEqual(self.submit().status_code, 409)


class RejectionTests(CompletionAPITestCase):
    def reject(self, reason="The sockets still trip the breaker.", user=None):
        self.login(user or self.customer)
        return self.client.post(f"{self.url}reject/", {"reason": reason}, format="json")

    def test_rejection_needs_a_reason(self):
        self.submit()
        self.assertEqual(self.reject(reason="").status_code, 400)
        self.assertEqual(self.reject(reason="   ").status_code, 400)
        self.assertEqual(self.client.post(f"{self.url}reject/", {}, format="json").status_code, 400)
        self.job.refresh_from_db()
        self.assertEqual(self.job.status, S.AWAITING_CONFIRMATION)

    def test_rejection_reopens_the_job_for_the_worker(self):
        self.submit()
        response = self.reject()
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data["status"], "accepted")
        record = response.data["completions"][0]
        self.assertEqual((record["status"], record["rejection_reason"]), ("rejected", "The sockets still trip the breaker."))
        worker_view = self.as_worker_detail()
        self.assertTrue(worker_view["can_submit_completion"])
        self.assertEqual(worker_view["completions"][0]["rejection_reason"], "The sockets still trip the breaker.")

    def test_resubmission_after_rejection_keeps_the_full_history(self):
        self.submit(description="First attempt")
        self.reject()
        self.assertEqual(self.submit(description="Second attempt").status_code, 201)
        self.login(self.customer)
        self.client.post(f"{self.url}confirm/")
        history = self.as_customer_detail()["completions"]
        self.assertEqual([(c["description"], c["status"]) for c in history], [("Second attempt", "confirmed"), ("First attempt", "rejected")])

    def test_worker_cannot_reject_and_nothing_to_reject_is_a_conflict(self):
        self.assertEqual(self.reject(user=self.customer).status_code, 409)
        self.submit()
        self.assertEqual(self.reject(user=self.electrician.user).status_code, 403)
