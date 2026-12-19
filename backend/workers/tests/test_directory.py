"""Directory rules (filtering, search, sorting, who is listed) tested without HTTP."""

from django.http import QueryDict

from jobs.tests.test_services import JobRulesTestCase
from reviews import services as review_services
from reviews.tests.base import completed_job
from workers import directory
from workers.models import WorkerProfile


def run(**params):
    query = QueryDict(mutable=True)
    query.update(params)
    queryset = directory.apply_filters(directory.listed_workers(), query)
    return list(directory.apply_sort(queryset, query))


class DirectoryRuleTests(JobRulesTestCase):
    def setUp(self):
        super().setUp()
        for worker, town, headline, status in (
            (self.electrician, "Nairobi, Westlands", "Licensed electrician", "available"),
            (self.electrician2, "Mombasa", "House wiring and repairs", "busy"),
            (self.plumber, "nairobi - Kilimani", "Plumber for leaks", "unavailable"),
        ):
            worker.headline = headline
            worker.availability_status = status
            worker.save()
            worker.user.account.location = town
            worker.user.account.save()

    def names(self, **params):
        return [w.professional_name for w in run(**params)]

    def rate(self, worker, rating):
        job = completed_job(self, worker=worker)
        review_services.create_review(job.pk, self.customer, rating, "ok")

    # --- who is listed
    def test_lists_only_active_worker_accounts(self):
        self.assertEqual(len(run()), 3)
        account = self.plumber.user.account
        account.account_status = "suspended"
        account.save()
        self.assertNotIn(self.plumber, run())
        account.account_status = "deactivated"
        account.save()
        self.assertNotIn(self.plumber, run())

    def test_search_finds_name_headline_skill_and_trade(self):
        self.assertEqual(self.names(q="sparky"), ["Sparky"])          # name
        self.assertEqual(self.names(q="leaks"), ["Pipes"])            # headline
        self.assertEqual(set(self.names(q="wiring")), {"Sparky", "Volta"})  # skill name (and headline)
        self.assertEqual(set(self.names(q="test trade")), {"Sparky", "Volta", "Pipes"})  # category name
        self.assertEqual(self.names(q="zzzz"), [])

    def test_search_is_case_insensitive_and_every_word_must_match(self):
        self.assertEqual(self.names(q="SPARKY"), ["Sparky"])
        self.assertEqual(self.names(q="sparky wiring"), ["Sparky"])
        self.assertEqual(self.names(q="sparky leaks"), [])

    def test_search_never_duplicates_a_worker(self):
        from skills.models import Skill
        from workers.models import WorkerSkill

        extra = Skill.objects.create(category=self.wiring.category, name="Wiring extras")
        WorkerSkill.objects.create(worker=self.electrician, skill=extra)
        self.assertEqual(self.names(q="wiring").count("Sparky"), 1)

    def test_location_filter_is_partial_and_case_insensitive(self):
        self.assertEqual(set(self.names(location="nairobi")), {"Sparky", "Pipes"})
        self.assertEqual(self.names(location="MOMBASA"), ["Volta"])
        self.assertEqual(self.names(location="Kisumu"), [])

    def test_availability_filter(self):
        self.assertEqual(self.names(availability="busy"), ["Volta"])
        with self.assertRaises(directory.DirectoryQueryError):
            run(availability="whenever")

    def test_skill_and_category_filters(self):
        self.assertEqual(set(self.names(skill=str(self.wiring.pk))), {"Sparky", "Volta"})
        self.assertEqual(self.names(skill=str(self.pipes.pk)), ["Pipes"])
        self.assertEqual(len(run(category=str(self.wiring.category_id))), 3)
        for bad in ("abc", "1; drop"):
            with self.assertRaises(directory.DirectoryQueryError):
                run(skill=bad)
            with self.assertRaises(directory.DirectoryQueryError):
                run(category=bad)

    def test_filters_combine(self):
        self.assertEqual(self.names(location="nairobi", availability="available"), ["Sparky"])
        self.assertEqual(self.names(q="wiring", location="mombasa", availability="available"), [])

    # --- sorting
    def test_newest_is_the_default_order(self):
        self.assertEqual(self.names(), ["Pipes", "Volta", "Sparky"])
        self.assertEqual(self.names(sort="newest"), ["Pipes", "Volta", "Sparky"])

    def test_highest_rated_puts_unreviewed_workers_last(self):
        self.rate(self.electrician, 3)
        self.rate(self.electrician2, 5)
        self.assertEqual(self.names(sort="rating"), ["Volta", "Sparky", "Pipes"])

    def test_rating_ties_go_to_the_worker_with_more_reviews(self):
        self.rate(self.electrician, 4)
        self.rate(self.electrician, 4)
        self.rate(self.electrician2, 4)
        self.assertEqual(self.names(sort="rating")[:2], ["Sparky", "Volta"])

    def test_rating_figures_are_computed_per_worker(self):
        self.rate(self.electrician, 5)
        self.rate(self.electrician, 4)
        sparky = [w for w in run() if w.pk == self.electrician.pk][0]
        self.assertEqual((float(sparky.rating_average), sparky.rating_count), (4.5, 2))
        other = [w for w in run() if w.pk == self.plumber.pk][0]
        self.assertIsNone(other.rating_average)

    def test_unknown_sort_is_rejected(self):
        with self.assertRaises(directory.DirectoryQueryError):
            run(sort="price")

    def test_filters_do_not_break_rating_figures(self):
        self.rate(self.electrician, 5)
        found = run(q="wiring", location="nairobi")
        self.assertEqual([(w.professional_name, w.rating_count) for w in found], [("Sparky", 1)])
