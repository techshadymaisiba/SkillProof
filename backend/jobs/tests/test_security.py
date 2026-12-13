from accounts.choices import AccountStatus

from .base import make_request
from .test_api import JobAPITestCase, CREATE, MINE


class AnonymousAccessTests(JobAPITestCase):
    """Every protected endpoint of the application refuses a visitor who is not signed in."""

    def test_protected_endpoints_return_401(self):
        job = make_request(self.customer, self.wiring)
        protected = [
            ("get", "/api/auth/me/"),
            ("get", "/api/workers/me/"),
            ("get", "/api/workers/me/skills/"),
            ("get", "/api/workers/me/portfolio/"),
            ("post", "/api/workers/me/portfolio/"),
            ("get", MINE),
            ("post", CREATE),
            ("get", f"/api/jobs/{job.pk}/"),
            ("patch", f"/api/jobs/{job.pk}/"),
            ("post", f"/api/jobs/{job.pk}/cancel/"),
            ("get", f"/api/jobs/{job.pk}/responses/"),
            ("post", f"/api/jobs/{job.pk}/images/"),
            ("get", "/api/jobs/available/"),
            ("get", "/api/jobs/assigned-to-me/"),
            ("get", "/api/jobs/my-responses/"),
            ("post", f"/api/jobs/{job.pk}/respond/"),
            ("patch", "/api/jobs/responses/1/"),
            ("post", "/api/jobs/responses/1/withdraw/"),
        ]
        for method, url in protected:
            self.assertEqual(getattr(self.client, method)(url).status_code, 401, f"{method} {url}")

    def test_garbage_token_is_refused(self):
        self.client.credentials(HTTP_AUTHORIZATION="Bearer not-a-real-token")
        self.assertEqual(self.client.get(MINE).status_code, 401)


class InactiveAccountTests(JobAPITestCase):
    def test_suspended_customer_cannot_use_job_endpoints(self):
        job = make_request(self.customer, self.wiring)
        self.customer.account.account_status = AccountStatus.SUSPENDED
        self.customer.account.save()
        self.login(self.customer)
        self.assertEqual(self.client.get(MINE).status_code, 403)
        self.assertEqual(self.client.post(f"/api/jobs/{job.pk}/cancel/").status_code, 403)

    def test_suspended_worker_cannot_respond(self):
        job = make_request(self.customer, self.wiring)
        self.electrician.user.account.account_status = AccountStatus.SUSPENDED
        self.electrician.user.account.save()
        self.assertEqual(self.respond(job, self.electrician).status_code, 403)

    def test_requests_of_a_suspended_customer_are_hidden_from_workers(self):
        make_request(self.customer, self.wiring)
        self.customer.account.account_status = AccountStatus.SUSPENDED
        self.customer.account.save()
        self.login(self.electrician.user)
        self.assertEqual(self.client.get("/api/jobs/available/").data, [])


class FailedActionsChangeNothingTests(JobAPITestCase):
    """Rejected actions must leave existing records exactly as they were."""

    def test_rejected_edit_leaves_the_request_unchanged(self):
        job = make_request(self.customer, self.wiring, title="Original")
        self.login(self.customer)
        self.client.patch(f"/api/jobs/{job.pk}/", {"title": "Changed", "skill": self.pipes.pk}, format="json")
        self.client.patch(f"/api/jobs/{job.pk}/", {"title": "Changed", "budget_min": "9", "budget_max": "1"}, format="json")
        job.refresh_from_db()
        self.assertEqual((job.title, job.skill_id), ("Original", self.wiring.pk))

    def test_rejected_acceptance_leaves_everything_unchanged(self):
        job = make_request(self.customer, self.wiring)
        first = self.respond(job, self.electrician).data["id"]
        second = self.respond(job, self.electrician2).data["id"]
        self.login(self.customer)
        self.client.post(f"/api/jobs/{job.pk}/responses/{first}/accept/")
        job.refresh_from_db()
        snapshot = (job.status, job.assigned_worker_id, job.updated_at)
        self.client.post(f"/api/jobs/{job.pk}/responses/{second}/accept/")
        job.refresh_from_db()
        self.assertEqual((job.status, job.assigned_worker_id, job.updated_at), snapshot)


class ThrottleTests(JobAPITestCase):
    def test_request_creation_is_rate_limited_per_user(self):
        self.login(self.customer)
        for _ in range(20):
            self.assertEqual(self.client.post(CREATE, self.open_payload(), format="json").status_code, 201)
        self.assertEqual(self.client.post(CREATE, self.open_payload(), format="json").status_code, 429)
        self.login(self.customer2)  # another customer is not affected
        self.assertEqual(self.client.post(CREATE, self.open_payload(), format="json").status_code, 201)
