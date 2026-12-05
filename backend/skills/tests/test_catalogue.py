from django.db import IntegrityError, transaction
from django.db.models import ProtectedError
from django.test import TestCase
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from skills.models import Skill, SkillCategory


class CatalogueModelTests(TestCase):
    def test_slugs_are_created_from_names(self):
        category = SkillCategory.objects.create(name="Glass Work")
        skill = Skill.objects.create(category=category, name="Window glazing")
        self.assertEqual(category.slug, "glass-work")
        self.assertEqual(skill.slug, "window-glazing")

    def test_a_skill_must_belong_to_a_category(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            Skill.objects.create(name="Orphan")

    def test_skill_names_are_unique_within_a_category_but_not_across_categories(self):
        a = SkillCategory.objects.create(name="Cat A")
        b = SkillCategory.objects.create(name="Cat B")
        Skill.objects.create(category=a, name="Installation")
        Skill.objects.create(category=b, name="Installation")  # fine in another category
        with self.assertRaises(IntegrityError), transaction.atomic():
            Skill.objects.create(category=a, name="Installation")

    def test_a_category_with_skills_cannot_be_deleted(self):
        category = SkillCategory.objects.create(name="Cat A")
        Skill.objects.create(category=category, name="Something")
        with self.assertRaises(ProtectedError):
            category.delete()

    def test_the_starting_catalogue_is_seeded(self):
        expected = {
            "Electrical Services", "Plumbing", "Automotive Repair", "Carpentry", "Tailoring",
            "Electronics Repair", "Welding", "Painting", "Masonry", "Appliance Repair",
        }
        self.assertTrue(expected <= set(SkillCategory.objects.values_list("name", flat=True)))
        for category in SkillCategory.objects.filter(name__in=expected):
            self.assertGreater(category.skills.count(), 0, category.name)


class CatalogueApiTests(APITestCase):
    def setUp(self):
        self.glass = SkillCategory.objects.create(name="Glass Work", description="Cutting and fitting glass.")
        self.signs = SkillCategory.objects.create(name="Sign Writing")
        self.glazing = Skill.objects.create(category=self.glass, name="Window glazing")
        self.mirrors = Skill.objects.create(category=self.glass, name="Mirror fitting")
        self.lettering = Skill.objects.create(category=self.signs, name="Hand lettering")

    def test_anyone_can_list_categories(self):
        response = self.client.get(reverse("skill-categories"))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        names = [c["name"] for c in response.data]
        self.assertIn("Glass Work", names)
        self.assertIn("Plumbing", names)  # seeded
        self.assertEqual(len(response.data), SkillCategory.objects.count())
        glass = next(c for c in response.data if c["name"] == "Glass Work")
        self.assertEqual(set(glass), {"id", "name", "slug", "description"})
        self.assertEqual(glass["description"], "Cutting and fitting glass.")

    def test_categories_are_listed_alphabetically(self):
        names = [c["name"] for c in self.client.get(reverse("skill-categories")).data]
        self.assertEqual(names, sorted(names))

    def test_anyone_can_list_skills_with_their_category(self):
        response = self.client.get(reverse("skills"))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), Skill.objects.count())
        item = next(s for s in response.data if s["name"] == "Window glazing")
        self.assertEqual(item["category"], {"id": self.glass.id, "name": "Glass Work", "slug": "glass-work"})

    def test_skills_can_be_filtered_by_category_id(self):
        response = self.client.get(reverse("skills"), {"category": self.glass.id})
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual({s["name"] for s in response.data}, {"Window glazing", "Mirror fitting"})

    def test_skills_can_be_filtered_by_category_slug(self):
        response = self.client.get(reverse("skills"), {"category": "sign-writing"})
        self.assertEqual([s["name"] for s in response.data], ["Hand lettering"])

    def test_filtering_by_an_unknown_category_returns_an_empty_list(self):
        response = self.client.get(reverse("skills"), {"category": 999999})
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data, [])

    def test_a_malformed_category_filter_is_rejected(self):
        response = self.client.get(reverse("skills"), {"category": "a b;c"})
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_the_catalogue_is_read_only_for_everyone(self):
        for url in (reverse("skill-categories"), reverse("skills")):
            for method in ("post", "put", "patch", "delete"):
                with self.subTest(url=url, method=method):
                    response = getattr(self.client, method)(url, {"name": "Hacked"}, format="json")
                    self.assertEqual(response.status_code, status.HTTP_405_METHOD_NOT_ALLOWED)
        self.assertFalse(SkillCategory.objects.filter(name="Hacked").exists())

    def test_a_stale_token_does_not_break_browsing(self):
        self.client.credentials(HTTP_AUTHORIZATION="Bearer not.a.token")
        self.assertEqual(self.client.get(reverse("skills")).status_code, status.HTTP_200_OK)
