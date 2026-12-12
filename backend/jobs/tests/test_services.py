from decimal import Decimal

from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.test import TestCase

from jobs import services
from jobs.models import JobRequest, JobResponse
from jobs.services import JobRuleError

from .base import make_customer, make_request, make_skills, make_worker

S = JobRequest.Status
R = JobResponse.Status


class JobRulesTestCase(TestCase):
    def setUp(self):
        self.wiring, self.pipes = make_skills()
        self.customer = make_customer("cust")
        self.other_customer = make_customer("cust2")
        self.electrician = make_worker("sparky", self.wiring)
        self.electrician2 = make_worker("volta", self.wiring)
        self.plumber = make_worker("pipes", self.pipes)


class ModelConstraintTests(JobRulesTestCase):
    def test_direct_request_needs_a_worker(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            make_request(self.customer, self.wiring, "direct", worker=None)
        job = make_request(self.customer, self.wiring, "direct", worker=self.electrician)
        job.assigned_worker = None
        with self.assertRaises(ValidationError):
            job.full_clean()

    def test_open_request_needs_no_worker_and_budget_is_optional(self):
        job = make_request(self.customer, self.wiring)
        job.full_clean()
        self.assertIsNone(job.budget_min)

    def test_budget_range_must_be_ordered(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            make_request(self.customer, self.wiring, budget_min=Decimal("500"), budget_max=Decimal("100"))

    def test_one_accepted_response_per_request_is_enforced_by_the_database(self):
        job = make_request(self.customer, self.wiring)
        JobResponse.objects.create(job_request=job, worker=self.electrician, message="a", status=R.ACCEPTED)
        with self.assertRaises(IntegrityError), transaction.atomic():
            JobResponse.objects.create(job_request=job, worker=self.electrician2, message="b", status=R.ACCEPTED)


class ResponseRuleTests(JobRulesTestCase):
    def respond(self, job, worker, **kw):
        return services.create_response(job.pk, worker, kw.pop("message", "I can do it"), **kw)

    def test_worker_with_skill_can_respond_to_open_request(self):
        job = make_request(self.customer, self.wiring)
        response = self.respond(job, self.electrician, proposed_price=Decimal("1500"), estimated_completion_days=2)
        self.assertEqual(response.status, R.PENDING)
        job.refresh_from_db()
        self.assertEqual(job.status, S.OPEN)

    def test_worker_without_skill_cannot_respond(self):
        job = make_request(self.customer, self.wiring)
        with self.assertRaises(JobRuleError):
            self.respond(job, self.plumber)

    def test_only_assigned_worker_can_respond_to_direct_request(self):
        job = make_request(self.customer, self.wiring, "direct", worker=self.electrician)
        with self.assertRaises(JobRuleError):
            self.respond(job, self.electrician2)
        self.assertEqual(self.respond(job, self.electrician).status, R.PENDING)

    def test_no_duplicate_response(self):
        job = make_request(self.customer, self.wiring)
        self.respond(job, self.electrician)
        with self.assertRaises(JobRuleError):
            self.respond(job, self.electrician)

    def test_cannot_respond_again_after_withdrawing(self):
        job = make_request(self.customer, self.wiring)
        response = self.respond(job, self.electrician)
        services.withdraw_response(response.pk)
        with self.assertRaises(JobRuleError):
            self.respond(job, self.electrician)

    def test_cancelled_request_takes_no_responses(self):
        job = make_request(self.customer, self.wiring)
        services.cancel_request(job.pk)
        with self.assertRaises(JobRuleError):
            self.respond(job, self.electrician)

    def test_withdraw_only_while_pending(self):
        job = make_request(self.customer, self.wiring)
        response = self.respond(job, self.electrician)
        services.accept_response(job.pk, response.pk)
        with self.assertRaises(JobRuleError):
            services.withdraw_response(response.pk)

    def test_update_only_while_pending(self):
        job = make_request(self.customer, self.wiring)
        response = self.respond(job, self.electrician)
        updated = services.update_response(response.pk, message="Updated", proposed_price=Decimal("900"))
        self.assertEqual(updated.message, "Updated")
        services.withdraw_response(response.pk)
        with self.assertRaises(JobRuleError):
            services.update_response(response.pk, message="Too late")


class CustomerActionTests(JobRulesTestCase):
    def test_accept_assigns_worker_and_declines_the_rest(self):
        job = make_request(self.customer, self.wiring)
        first = services.create_response(job.pk, self.electrician, "one")
        second = services.create_response(job.pk, self.electrician2, "two")
        services.accept_response(job.pk, first.pk)
        job.refresh_from_db()
        first.refresh_from_db()
        second.refresh_from_db()
        self.assertEqual((job.status, job.assigned_worker), (S.ACCEPTED, self.electrician))
        self.assertEqual((first.status, second.status), (R.ACCEPTED, R.DECLINED))

    def test_conflicting_acceptance_is_refused(self):
        job = make_request(self.customer, self.wiring)
        first = services.create_response(job.pk, self.electrician, "one")
        second = services.create_response(job.pk, self.electrician2, "two")
        services.accept_response(job.pk, first.pk)
        with self.assertRaises(JobRuleError):
            services.accept_response(job.pk, second.pk)
        self.assertEqual(JobResponse.objects.filter(job_request=job, status=R.ACCEPTED).count(), 1)

    def test_declined_or_withdrawn_response_cannot_be_accepted(self):
        job = make_request(self.customer, self.wiring)
        a = services.create_response(job.pk, self.electrician, "one")
        b = services.create_response(job.pk, self.electrician2, "two")
        services.decline_response(job.pk, a.pk)
        services.withdraw_response(b.pk)
        for response in (a, b):
            with self.assertRaises(JobRuleError):
                services.accept_response(job.pk, response.pk)

    def test_response_from_another_request_cannot_be_used(self):
        job = make_request(self.customer, self.wiring)
        other = make_request(self.other_customer, self.wiring)
        foreign = services.create_response(other.pk, self.electrician, "hi")
        with self.assertRaises(JobResponse.DoesNotExist):
            services.accept_response(job.pk, foreign.pk)

    def test_declining_on_open_request_keeps_it_open(self):
        job = make_request(self.customer, self.wiring)
        response = services.create_response(job.pk, self.electrician, "hi")
        services.decline_response(job.pk, response.pk)
        job.refresh_from_db()
        self.assertEqual(job.status, S.OPEN)
        self.assertEqual(services.create_response(job.pk, self.electrician2, "me").status, R.PENDING)

    def test_declining_on_direct_request_ends_it(self):
        job = make_request(self.customer, self.wiring, "direct", worker=self.electrician)
        response = services.create_response(job.pk, self.electrician, "hi")
        services.decline_response(job.pk, response.pk)
        job.refresh_from_db()
        self.assertEqual(job.status, S.DECLINED)

    def test_cancel_rules(self):
        job = make_request(self.customer, self.wiring)
        response = services.create_response(job.pk, self.electrician, "hi")
        services.cancel_request(job.pk)
        job.refresh_from_db()
        response.refresh_from_db()
        self.assertEqual((job.status, response.status), (S.CANCELLED, R.DECLINED))
        with self.assertRaises(JobRuleError):
            services.cancel_request(job.pk)

    def test_accepted_request_cannot_be_cancelled_or_edited(self):
        job = make_request(self.customer, self.wiring)
        response = services.create_response(job.pk, self.electrician, "hi")
        services.accept_response(job.pk, response.pk)
        job.refresh_from_db()
        with self.assertRaises(JobRuleError):
            services.cancel_request(job.pk)
        with self.assertRaises(JobRuleError):
            services.ensure_editable(job)

    def test_direct_request_requires_worker_with_skill(self):
        with self.assertRaises(JobRuleError):
            services.validate_direct_worker(self.plumber, self.wiring)
        services.validate_direct_worker(self.electrician, self.wiring)


class VisibilityTests(JobRulesTestCase):
    def test_available_requests_match_worker_skills_only(self):
        open_wiring = make_request(self.customer, self.wiring)
        make_request(self.customer, self.pipes)
        make_request(self.customer, self.wiring, "direct", worker=self.electrician2)
        self.assertEqual(list(services.available_requests_for(self.electrician)), [open_wiring])

    def test_direct_requests_are_private_to_the_assigned_worker(self):
        direct = make_request(self.customer, self.wiring, "direct", worker=self.electrician)
        self.assertIn(direct, services.requests_visible_to(self.electrician))
        self.assertNotIn(direct, services.requests_visible_to(self.electrician2))
        self.assertNotIn(direct, services.requests_visible_to(self.plumber))

    def test_worker_keeps_access_to_requests_they_answered(self):
        job = make_request(self.customer, self.wiring)
        services.create_response(job.pk, self.electrician, "hi")
        services.cancel_request(job.pk)
        self.assertIn(job, services.requests_visible_to(self.electrician))
        self.assertNotIn(job, services.requests_visible_to(self.electrician2))
