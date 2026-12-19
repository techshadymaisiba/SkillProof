from django.core.cache import cache
from rest_framework.test import APITestCase

from jobs.tests.base import make_customer, make_skills, make_worker
from reviews import services as review_services
from reviews.tests.base import completed_job

URL = "/api/workers/"
CARD_FIELDS = {
    "id", "professional_name", "headline", "years_of_experience", "availability_status",
    "availability_label", "location", "profile_photo", "skills", "rating_average", "rating_count",
}


class DirectoryAPITests(APITestCase):
    def setUp(self):
        cache.clear()
        self.wiring, self.pipes = make_skills()
        self.customer = make_customer("cust")
        self.electrician = make_worker("sparky", self.wiring)
        self.electrician2 = make_worker("volta", self.wiring)
        self.plumber = make_worker("pipes", self.pipes)
        for worker, town, status in (
            (self.electrician, "Nairobi", "available"),
            (self.electrician2, "Mombasa", "busy"),
            (self.plumber, "Nairobi", "unavailable"),
        ):
            worker.availability_status = status
            worker.save()
            account = worker.user.account
            account.location = town
            account.phone_number = "+254712345678"
            account.save()

    # self.case-style attributes so the shared helper can drive the real workflow
    def rate(self, worker, rating):
        job = completed_job(self, worker=worker)
        review_services.create_review(job.pk, self.customer, rating, "ok")

    def names(self, query=""):
        response = self.client.get(URL + query)
        self.assertEqual(response.status_code, 200, response.data)
        return [w["professional_name"] for w in response.data["results"]]


class AccessAndPrivacyTests(DirectoryAPITests):
    def test_no_sign_in_needed(self):
        self.assertEqual(len(self.names()), 3)

    def test_stale_token_does_not_break_it(self):
        self.client.credentials(HTTP_AUTHORIZATION="Bearer not-a-token")
        self.assertEqual(self.client.get(URL).status_code, 200)

    def test_read_only(self):
        self.client.force_authenticate(user=self.electrician.user)
        for call in (self.client.post, self.client.put, self.client.patch, self.client.delete):
            self.assertEqual(call(URL, {}, format="json").status_code, 405)

    def test_cards_expose_only_the_public_fields(self):
        card = self.client.get(URL).data["results"][0]
        self.assertEqual(set(card), CARD_FIELDS)

    def test_no_private_data_anywhere_in_the_response(self):
        body = self.client.get(URL).content.decode()
        for secret in ("+254712345678", "example.com", "sparky@", "username", "password", "token",
                       "account_status", "bio", "portfolio", "is_staff", "email", "phone"):
            self.assertNotIn(secret, body)

    def test_inactive_accounts_are_not_listed(self):
        account = self.plumber.user.account
        account.account_status = "suspended"
        account.save()
        self.assertNotIn("Pipes", self.names())

    def test_customers_are_never_listed(self):
        self.assertNotIn("Cust", " ".join(self.names()))

    def test_a_worker_without_reviews_shows_no_rating(self):
        card = self.client.get(URL).data["results"][0]
        self.assertIsNone(card["rating_average"])
        self.assertEqual(card["rating_count"], 0)


class FilterTests(DirectoryAPITests):
    def test_search_by_name_and_skill(self):
        self.assertEqual(self.names("?q=sparky"), ["Sparky"])
        self.assertEqual(set(self.names("?q=wiring")), {"Sparky", "Volta"})

    def test_location(self):
        self.assertEqual(set(self.names("?location=nairobi")), {"Sparky", "Pipes"})

    def test_availability(self):
        self.assertEqual(self.names("?availability=busy"), ["Volta"])

    def test_skill_filter(self):
        self.assertEqual(self.names(f"?skill={self.pipes.pk}"), ["Pipes"])

    def test_combined(self):
        self.assertEqual(self.names("?q=wiring&location=nairobi&availability=available"), ["Sparky"])

    def test_bad_values_are_400_not_500(self):
        for query in ("?availability=maybe", "?skill=abc", "?category=x", "?sort=price"):
            self.assertEqual(self.client.get(URL + query).status_code, 400, query)

    def test_search_text_is_treated_as_text(self):
        for hostile in ("%27%3B%20DROP%20TABLE", "%25", "%3Cscript%3E"):
            self.assertEqual(self.client.get(URL + f"?q={hostile}").status_code, 200)


class SortAndPageTests(DirectoryAPITests):
    def test_newest_first_by_default(self):
        self.assertEqual(self.names(), ["Pipes", "Volta", "Sparky"])

    def test_highest_rated_with_unreviewed_last(self):
        self.rate(self.electrician, 3)
        self.rate(self.electrician2, 5)
        self.assertEqual(self.names("?sort=rating"), ["Volta", "Sparky", "Pipes"])
        card = self.client.get(URL + "?sort=rating").data["results"][0]
        self.assertEqual((card["rating_average"], card["rating_count"]), (5.0, 1))

    def test_pagination(self):
        data = self.client.get(URL + "?page_size=2").data
        self.assertEqual((data["count"], len(data["results"])), (3, 2))
        self.assertIsNotNone(data["next"])
        self.assertEqual(len(self.client.get(URL + "?page_size=2&page=2").data["results"]), 1)
        self.assertEqual(self.client.get(URL + "?page=99").status_code, 404)

    def test_page_size_is_capped(self):
        self.assertLessEqual(len(self.client.get(URL + "?page_size=5000").data["results"]), 50)

    def test_the_old_profile_route_still_works(self):
        self.assertEqual(self.client.get(f"{URL}{self.electrician.pk}/").status_code, 200)
