import time

from django.db import IntegrityError, transaction

from jobs import services as job_services
from jobs.models import JobRequest
from jobs.services import JobRuleError
from jobs.tests.base import make_request
from jobs.tests.test_services import JobRulesTestCase
from reviews import services
from reviews.models import Review

from .base import completed_job


class CreateReviewTests(JobRulesTestCase):
    def test_customer_reviews_a_completed_job(self):
        job = completed_job(self)
        review = services.create_review(job.pk, self.customer, 4, "  Tidy work.  ")
        self.assertEqual((review.rating, review.comment), (4, "Tidy work."))
        # customer and worker come from the job
        self.assertEqual(review.customer, self.customer)
        self.assertEqual(review.worker, self.electrician)

    def test_nothing_is_created_by_default(self):
        completed_job(self)
        self.assertEqual(Review.objects.count(), 0)

    def test_only_the_jobs_customer_can_review(self):
        job = completed_job(self)
        with self.assertRaises(JobRuleError):
            services.create_review(job.pk, self.other_customer, 5, "Great")
        self.assertEqual(Review.objects.count(), 0)

    def test_the_worker_cannot_review_their_own_job(self):
        job = completed_job(self)
        with self.assertRaises(JobRuleError):
            services.create_review(job.pk, self.electrician.user, 5, "I was great")

    def test_one_review_per_job(self):
        job = completed_job(self)
        services.create_review(job.pk, self.customer, 5, "Great")
        with self.assertRaises(JobRuleError):
            services.create_review(job.pk, self.customer, 1, "Changed my mind")
        self.assertEqual(Review.objects.count(), 1)

    def test_database_refuses_a_second_review_of_the_same_job(self):
        job = completed_job(self)
        services.create_review(job.pk, self.customer, 5, "Great")
        with self.assertRaises(IntegrityError), transaction.atomic():
            Review.objects.create(
                job_request=job, customer=self.customer, worker=self.electrician, rating=3, comment="x"
            )

    def test_database_refuses_out_of_range_ratings(self):
        job = completed_job(self)
        for bad in (0, 6):
            with self.assertRaises(IntegrityError), transaction.atomic():
                Review.objects.create(
                    job_request=job, customer=self.customer, worker=self.electrician, rating=bad, comment="x"
                )

    def test_rating_must_be_a_whole_number_from_1_to_5(self):
        job = completed_job(self)
        for bad in (0, 6, -1, 3.5, "4", None, True):
            with self.assertRaises(JobRuleError, msg=repr(bad)):
                services.create_review(job.pk, self.customer, bad, "ok")
        self.assertEqual(Review.objects.count(), 0)

    def test_comment_is_required_and_limited(self):
        job = completed_job(self)
        for bad in ("", "   ", None, "x" * 1501):
            with self.assertRaises(JobRuleError):
                services.create_review(job.pk, self.customer, 5, bad)
        self.assertEqual(Review.objects.count(), 0)

    def test_cannot_review_a_job_that_is_not_completed(self):
        for status in (
            JobRequest.Status.OPEN,
            JobRequest.Status.PENDING,
            JobRequest.Status.CANCELLED,
            JobRequest.Status.DECLINED,
        ):
            job = make_request(self.customer, self.wiring)
            JobRequest.objects.filter(pk=job.pk).update(status=status)
            with self.assertRaises(JobRuleError, msg=status):
                services.create_review(job.pk, self.customer, 5, "Great")
        self.assertEqual(Review.objects.count(), 0)

    def test_cannot_review_an_accepted_or_awaiting_job(self):
        job = make_request(self.customer, self.wiring)
        response = job_services.create_response(job.pk, self.electrician, "ok")
        job_services.accept_response(job.pk, response.pk)
        with self.assertRaises(JobRuleError):
            services.create_review(job.pk, self.customer, 5, "Early")
        job_services.submit_completion(job.pk, self.electrician, "Done", [])
        with self.assertRaises(JobRuleError):
            services.create_review(job.pk, self.customer, 5, "Early")

    def test_cannot_review_after_a_rejected_completion(self):
        job = make_request(self.customer, self.wiring)
        response = job_services.create_response(job.pk, self.electrician, "ok")
        job_services.accept_response(job.pk, response.pk)
        job_services.submit_completion(job.pk, self.electrician, "Done", [])
        job_services.reject_completion(job.pk, "Not finished")
        with self.assertRaises(JobRuleError):
            services.create_review(job.pk, self.customer, 5, "Early")


class UpdateReviewTests(JobRulesTestCase):
    def test_author_can_edit_and_created_at_is_kept(self):
        job = completed_job(self)
        review = services.create_review(job.pk, self.customer, 3, "Fine")
        created = review.created_at
        time.sleep(0.01)
        edited = services.update_review(job.pk, self.customer, 5, "Actually great")
        self.assertEqual((edited.rating, edited.comment), (5, "Actually great"))
        self.assertEqual(edited.created_at, created)
        self.assertGreater(edited.updated_at, created)
        self.assertEqual(Review.objects.count(), 1)

    def test_nobody_else_can_edit_it(self):
        job = completed_job(self)
        services.create_review(job.pk, self.customer, 3, "Fine")
        for other in (self.other_customer, self.electrician.user):
            with self.assertRaises(JobRuleError):
                services.update_review(job.pk, other, 1, "Bad")
        self.assertEqual(Review.objects.get().rating, 3)

    def test_editing_needs_an_existing_review(self):
        job = completed_job(self)
        with self.assertRaises(JobRuleError):
            services.update_review(job.pk, self.customer, 5, "Nothing to edit")

    def test_edit_is_validated(self):
        job = completed_job(self)
        services.create_review(job.pk, self.customer, 3, "Fine")
        with self.assertRaises(JobRuleError):
            services.update_review(job.pk, self.customer, 9, "Fine")
        self.assertEqual(Review.objects.get().rating, 3)
