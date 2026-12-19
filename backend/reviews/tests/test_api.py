from django.contrib.auth import get_user_model

from jobs.models import JobRequest
from jobs.tests.base import make_request
from jobs.tests.test_api import JobAPITestCase, detail
from reviews.models import Review

from .base import completed_job

User = get_user_model()


class ReviewAPITestCase(JobAPITestCase):
    def setUp(self):
        super().setUp()
        self.job = completed_job(self)
        self.url = f"/api/jobs/{self.job.pk}/review/"

    def post(self, user, data=None):
        self.login(user)
        return self.client.post(self.url, data or {"rating": 5, "comment": "Neat and on time."}, format="json")


class CreateTests(ReviewAPITestCase):
    def test_customer_posts_a_review(self):
        response = self.post(self.customer)
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data["rating"], 5)
        self.assertEqual(Review.objects.count(), 1)
        review = Review.objects.get()
        self.assertEqual((review.customer, review.worker), (self.customer, self.electrician))

    def test_anonymous_is_refused(self):
        self.client.force_authenticate(user=None)
        self.assertEqual(self.client.post(self.url, {"rating": 5, "comment": "x"}, format="json").status_code, 401)

    def test_worker_is_forbidden(self):
        self.assertEqual(self.post(self.electrician.user).status_code, 403)
        self.assertEqual(Review.objects.count(), 0)

    def test_another_customer_gets_404(self):
        self.assertEqual(self.post(self.customer2).status_code, 404)
        self.assertEqual(Review.objects.count(), 0)

    def test_unknown_job_is_404(self):
        self.login(self.customer)
        response = self.client.post("/api/jobs/999999/review/", {"rating": 5, "comment": "x"}, format="json")
        self.assertEqual(response.status_code, 404)

    def test_second_review_is_409(self):
        self.assertEqual(self.post(self.customer).status_code, 201)
        self.assertEqual(self.post(self.customer, {"rating": 1, "comment": "again"}).status_code, 409)
        self.assertEqual(Review.objects.count(), 1)

    def test_job_that_is_not_completed_is_409(self):
        for status in ("open", "pending", "accepted", "awaiting_confirmation", "cancelled", "declined"):
            job = make_request(self.customer, self.wiring)
            JobRequest.objects.filter(pk=job.pk).update(status=status)
            self.login(self.customer)
            response = self.client.post(
                f"/api/jobs/{job.pk}/review/", {"rating": 5, "comment": "x"}, format="json"
            )
            self.assertEqual(response.status_code, 409, status)
        self.assertEqual(Review.objects.count(), 0)

    def test_bad_ratings_are_400(self):
        for bad in (0, 6, -2, 3.5, "abc", None, ""):
            response = self.post(self.customer, {"rating": bad, "comment": "ok"})
            self.assertEqual(response.status_code, 400, repr(bad))
        self.assertEqual(Review.objects.count(), 0)

    def test_missing_fields_and_blank_comment_are_400(self):
        self.assertEqual(self.post(self.customer, {"comment": "ok"}).status_code, 400)
        self.assertEqual(self.post(self.customer, {"rating": 4}).status_code, 400)
        self.assertEqual(self.post(self.customer, {"rating": 4, "comment": "   "}).status_code, 400)
        self.assertEqual(self.post(self.customer, {"rating": 4, "comment": "x" * 1501}).status_code, 400)
        self.assertEqual(Review.objects.count(), 0)

    def test_caller_cannot_choose_the_worker_or_customer(self):
        data = {"rating": 5, "comment": "ok", "worker": self.electrician2.pk, "customer": self.customer2.pk}
        self.assertEqual(self.post(self.customer, data).status_code, 201)
        review = Review.objects.get()
        self.assertEqual((review.customer, review.worker), (self.customer, self.electrician))

    def test_the_response_never_exposes_the_login_name_or_email(self):
        response = self.post(self.customer)
        text = str(response.data)
        self.assertNotIn(self.customer.username, text)
        self.assertNotIn(self.customer.email, text)
        self.assertEqual(response.data["reviewer_name"], "Customer")
        self.customer.first_name = "Wanjiru"
        self.customer.save()
        self.login(self.customer)
        shown = self.client.get(detail(self.job.pk)).data["review"]
        self.assertEqual(shown["reviewer_name"], "Wanjiru")


class EditTests(ReviewAPITestCase):
    def patch(self, user, data):
        self.login(user)
        return self.client.patch(self.url, data, format="json")

    def test_author_edits_their_review(self):
        self.post(self.customer, {"rating": 3, "comment": "Fine"})
        response = self.patch(self.customer, {"rating": 5, "comment": "Better on reflection"})
        self.assertEqual(response.status_code, 200, response.data)
        review = Review.objects.get()
        self.assertEqual((review.rating, review.comment), (5, "Better on reflection"))

    def test_others_cannot_edit(self):
        self.post(self.customer, {"rating": 3, "comment": "Fine"})
        self.assertEqual(self.patch(self.customer2, {"rating": 1, "comment": "x"}).status_code, 404)
        self.assertEqual(self.patch(self.electrician.user, {"rating": 5, "comment": "x"}).status_code, 403)
        self.assertEqual(Review.objects.get().rating, 3)

    def test_editing_without_a_review_is_409(self):
        self.assertEqual(self.patch(self.customer, {"rating": 5, "comment": "x"}).status_code, 409)

    def test_invalid_edit_is_400_and_changes_nothing(self):
        self.post(self.customer, {"rating": 3, "comment": "Fine"})
        self.assertEqual(self.patch(self.customer, {"rating": 7, "comment": "x"}).status_code, 400)
        self.assertEqual(self.patch(self.customer, {"rating": 4}).status_code, 400)
        self.assertEqual(Review.objects.get().rating, 3)

    def test_delete_is_not_offered(self):
        self.post(self.customer, {"rating": 3, "comment": "Fine"})
        self.login(self.customer)
        self.assertEqual(self.client.delete(self.url).status_code, 405)
        self.assertEqual(Review.objects.count(), 1)


class JobDetailTests(ReviewAPITestCase):
    def test_customer_can_review_flag_and_review_field(self):
        self.login(self.customer)
        data = self.client.get(detail(self.job.pk)).data
        self.assertTrue(data["can_review"])
        self.assertIsNone(data["review"])
        self.post(self.customer)
        self.login(self.customer)
        data = self.client.get(detail(self.job.pk)).data
        self.assertFalse(data["can_review"])
        self.assertEqual(data["review"]["rating"], 5)

    def test_can_review_is_false_before_completion(self):
        job = make_request(self.customer, self.wiring)
        self.login(self.customer)
        self.assertFalse(self.client.get(detail(job.pk)).data["can_review"])

    def test_assigned_worker_sees_the_feedback_other_workers_do_not(self):
        self.post(self.customer)
        self.login(self.electrician.user)
        self.assertEqual(self.client.get(detail(self.job.pk)).data["review"]["rating"], 5)
        # another worker cannot even open a completed job they were not assigned
        self.login(self.electrician2.user)
        response = self.client.get(detail(self.job.pk))
        if response.status_code == 200:
            self.assertIsNone(response.data["review"])
        else:
            self.assertEqual(response.status_code, 404)


class PublicRatingTests(ReviewAPITestCase):
    def profile(self, worker=None):
        self.client.force_authenticate(user=None)
        return self.client.get(f"/api/workers/{(worker or self.electrician).pk}/")

    def reviews(self, worker=None, query=""):
        self.client.force_authenticate(user=None)
        return self.client.get(f"/api/workers/{(worker or self.electrician).pk}/reviews/{query}")

    def test_no_reviews_means_no_rating_at_all(self):
        data = self.profile(self.electrician2).data
        self.assertIsNone(data["rating_average"])
        self.assertEqual(data["rating_count"], 0)
        self.assertEqual(self.reviews(self.electrician2).data["results"], [])

    def test_profile_shows_aggregated_rating(self):
        self.post(self.customer, {"rating": 5, "comment": "Great"})
        second = completed_job(self)
        self.login(self.customer)
        self.client.post(f"/api/jobs/{second.pk}/review/", {"rating": 4, "comment": "Good"}, format="json")
        data = self.profile().data
        self.assertEqual(data["rating_average"], 4.5)
        self.assertEqual(data["rating_count"], 2)

    def test_reviews_are_public_newest_first_without_private_data(self):
        self.post(self.customer, {"rating": 5, "comment": "First"})
        second = completed_job(self)
        self.login(self.customer)
        self.client.post(f"/api/jobs/{second.pk}/review/", {"rating": 3, "comment": "Second"}, format="json")
        response = self.reviews()
        self.assertEqual(response.status_code, 200)
        self.assertEqual([r["comment"] for r in response.data["results"]], ["Second", "First"])
        text = str(response.data)
        self.assertNotIn(self.customer.username, text)
        self.assertNotIn(self.customer.email, text)
        self.assertEqual(set(response.data["results"][0]), {
            "id", "rating", "comment", "reviewer_name", "skill", "created_at", "updated_at"})

    def test_reviews_are_paginated(self):
        for _ in range(3):
            job = completed_job(self)
            self.login(self.customer)
            self.client.post(f"/api/jobs/{job.pk}/review/", {"rating": 4, "comment": "ok"}, format="json")
        data = self.reviews(query="?page_size=2").data
        self.assertEqual((data["count"], len(data["results"])), (3, 2))
        self.assertIsNotNone(data["next"])

    def test_stale_token_does_not_break_the_public_list(self):
        self.client.credentials(HTTP_AUTHORIZATION="Bearer not-a-real-token")
        self.assertEqual(self.client.get(f"/api/workers/{self.electrician.pk}/reviews/").status_code, 200)
        self.client.credentials()

    def test_unknown_or_inactive_worker_is_404(self):
        self.post(self.customer)
        self.assertEqual(self.client.get("/api/workers/999999/reviews/").status_code, 404)
        account = self.electrician.user.account
        account.account_status = "suspended"
        account.save()
        self.assertEqual(self.reviews().status_code, 404)
        self.assertEqual(self.profile().status_code, 404)

    def test_reviews_cannot_be_written_through_the_public_route(self):
        self.login(self.customer)
        url = f"/api/workers/{self.electrician.pk}/reviews/"
        for call in (self.client.post, self.client.patch, self.client.delete):
            self.assertEqual(call(url, {"rating": 5, "comment": "x"}, format="json").status_code, 405)
