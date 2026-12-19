import io
import shutil
import tempfile

from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import IntegrityError, transaction
from django.test import override_settings
from PIL import Image

from jobs import services
from jobs.models import JobCompletion, JobCompletionImage, JobRequest
from jobs.services import JobRuleError

from .base import make_request
from .test_services import JobRulesTestCase

S = JobRequest.Status
C = JobCompletion.Status
TEMP = tempfile.mkdtemp(prefix="skillproof-test-completion-")


def photo(name="proof.png"):
    buffer = io.BytesIO()
    Image.new("RGB", (20, 20), "green").save(buffer, "PNG")
    return SimpleUploadedFile(name, buffer.getvalue(), content_type="image/png")


@override_settings(PRIVATE_MEDIA_ROOT=TEMP)
class CompletionRuleTests(JobRulesTestCase):
    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        shutil.rmtree(TEMP, ignore_errors=True)

    def setUp(self):
        super().setUp()
        self.job = make_request(self.customer, self.wiring)
        response = services.create_response(self.job.pk, self.electrician, "I can do it")
        services.accept_response(self.job.pk, response.pk)
        self.job.refresh_from_db()

    def submit(self, worker=None, text="Rewired the kitchen sockets.", images=()):
        return services.submit_completion(self.job.pk, worker or self.electrician, text, images)

    # --- submitting
    def test_assigned_worker_submits_and_job_awaits_confirmation(self):
        completion = self.submit(images=[photo(), photo("b.png")])
        self.job.refresh_from_db()
        self.assertEqual(self.job.status, S.AWAITING_CONFIRMATION)
        self.assertEqual(completion.status, C.SUBMITTED)
        self.assertIsNotNone(completion.submitted_at)
        self.assertEqual(completion.images.count(), 2)
        self.assertIsNone(self.job.completed_at)

    def test_submission_does_not_complete_the_job(self):
        self.submit()
        self.job.refresh_from_db()
        self.assertNotEqual(self.job.status, S.COMPLETED)

    def test_only_the_assigned_worker_can_submit(self):
        with self.assertRaises(JobRuleError):
            self.submit(worker=self.electrician2)
        self.job.refresh_from_db()
        self.assertEqual(self.job.status, S.ACCEPTED)
        self.assertEqual(JobCompletion.objects.count(), 0)

    def test_cannot_submit_unless_accepted(self):
        for status in (S.OPEN, S.PENDING, S.CANCELLED, S.DECLINED):
            JobRequest.objects.filter(pk=self.job.pk).update(status=status)
            with self.assertRaises(JobRuleError, msg=status):
                self.submit()

    def test_cannot_submit_twice_while_waiting(self):
        self.submit()
        with self.assertRaises(JobRuleError):
            self.submit(text="Again")
        self.assertEqual(JobCompletion.objects.count(), 1)

    def test_at_most_five_photographs(self):
        with self.assertRaises(JobRuleError):
            self.submit(images=[photo(f"{i}.png") for i in range(6)])
        self.assertEqual(JobCompletionImage.objects.count(), 0)

    def test_database_allows_only_one_waiting_submission(self):
        self.submit()
        with self.assertRaises(IntegrityError), transaction.atomic():
            JobCompletion.objects.create(job_request=self.job, submitted_by=self.electrician, description="x")

    # --- confirming
    def test_customer_confirmation_completes_the_job(self):
        self.submit()
        job, completion = services.confirm_completion(self.job.pk)
        self.assertEqual(job.status, S.COMPLETED)
        self.assertEqual(completion.status, C.CONFIRMED)
        self.assertIsNotNone(job.completed_at)
        self.assertIsNotNone(completion.responded_at)

    def test_cannot_confirm_without_a_submission(self):
        with self.assertRaises(JobRuleError):
            services.confirm_completion(self.job.pk)
        self.job.refresh_from_db()
        self.assertEqual(self.job.status, S.ACCEPTED)

    def test_cannot_confirm_twice(self):
        self.submit()
        services.confirm_completion(self.job.pk)
        with self.assertRaises(JobRuleError):
            services.confirm_completion(self.job.pk)

    def test_completed_job_cannot_be_submitted_again_or_cancelled(self):
        self.submit()
        services.confirm_completion(self.job.pk)
        with self.assertRaises(JobRuleError):
            self.submit()
        with self.assertRaises(JobRuleError):
            services.cancel_request(self.job.pk)

    # --- rejecting and resubmitting
    def test_rejection_needs_a_reason(self):
        self.submit()
        for reason in ("", "   ", None, "x" * 1001):
            with self.assertRaises(JobRuleError):
                services.reject_completion(self.job.pk, reason)
        self.job.refresh_from_db()
        self.assertEqual(self.job.status, S.AWAITING_CONFIRMATION)

    def test_rejection_returns_the_job_to_the_worker_and_keeps_history(self):
        self.submit()
        job, completion = services.reject_completion(self.job.pk, "The sockets still trip.")
        self.assertEqual(job.status, S.ACCEPTED)
        self.assertEqual(completion.status, C.REJECTED)
        self.assertEqual(completion.rejection_reason, "The sockets still trip.")
        self.assertIsNotNone(completion.responded_at)
        self.assertIsNone(job.completed_at)

    def test_worker_can_resubmit_after_rejection_and_history_is_kept(self):
        self.submit(text="First attempt")
        services.reject_completion(self.job.pk, "Not finished")
        self.submit(text="Second attempt")
        services.confirm_completion(self.job.pk)
        history = list(self.job.completions.order_by("id").values_list("description", "status"))
        self.assertEqual(history, [("First attempt", C.REJECTED), ("Second attempt", C.CONFIRMED)])

    def test_nothing_changes_automatically(self):
        completion = self.submit()
        self.job.refresh_from_db()
        completion.refresh_from_db()
        # No timeout exists: still waiting, however old the submission is.
        JobCompletion.objects.filter(pk=completion.pk).update(submitted_at="2020-01-01T00:00:00Z")
        self.job.refresh_from_db()
        self.assertEqual(self.job.status, S.AWAITING_CONFIRMATION)

    def test_assigned_worker_still_sees_the_job_in_every_completion_state(self):
        self.submit()
        self.assertIn(self.job, services.requests_visible_to(self.electrician))
        services.confirm_completion(self.job.pk)
        self.assertIn(self.job, services.requests_visible_to(self.electrician))
        self.assertNotIn(self.job, services.requests_visible_to(self.electrician2))
