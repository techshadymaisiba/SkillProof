from decimal import Decimal

from jobs.tests.test_services import JobRulesTestCase
from reviews import services
from reviews.stats import rating_fields, with_ratings
from workers.models import WorkerProfile

from .base import completed_job


class RatingAggregationTests(JobRulesTestCase):
    def rated(self, worker=None):
        return with_ratings(WorkerProfile.objects.filter(pk=(worker or self.electrician).pk)).get()

    def review(self, rating, worker=None):
        job = completed_job(self, worker=worker)
        services.create_review(job.pk, self.customer, rating, "ok")

    def test_unreviewed_worker_has_no_average_not_zero_or_five(self):
        profile = self.rated()
        self.assertIsNone(profile.rating_average)
        self.assertEqual(profile.rating_count, 0)
        self.assertEqual(rating_fields(profile), (None, 0))

    def test_average_and_count_come_from_the_reviews(self):
        for rating in (5, 4, 4):
            self.review(rating)
        average, count = rating_fields(self.rated())
        self.assertEqual((average, count), (4.3, 3))

    def test_editing_a_review_changes_the_average_straight_away(self):
        self.review(5)
        review = self.electrician.reviews.get()
        services.update_review(review.job_request_id, self.customer, 1, "Changed")
        self.assertEqual(rating_fields(self.rated()), (1.0, 1))

    def test_other_workers_reviews_do_not_leak_in(self):
        self.review(5)
        self.review(1, worker=self.electrician2)
        self.assertEqual(rating_fields(self.rated(self.electrician)), (5.0, 1))
        self.assertEqual(rating_fields(self.rated(self.electrician2)), (1.0, 1))

    def test_there_is_no_stored_average_field(self):
        names = {f.name for f in WorkerProfile._meta.get_fields()}
        self.assertFalse({"rating", "rating_average", "average_rating", "rating_count"} & names)
