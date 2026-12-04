from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.test import TestCase

from accounts.choices import Role
from workers.models import WorkerProfile
from workers.serializers import WorkerProfileSerializer

User = get_user_model()


def make_user(username="wanjiru", role=Role.WORKER, location="Eldoret"):
    """A user whose Account (created automatically) has the given role."""
    user = User.objects.create_user(username=username, password="not-used-in-tests")
    account = user.account
    account.role = role
    account.location = location
    account.save()
    return user


def make_profile(user=None, **overrides):
    values = {
        "user": user or make_user(),
        "professional_name": "Wanjiru Electrical",
    }
    values.update(overrides)
    return WorkerProfile.objects.create(**values)


class WorkerProfileCreationTests(TestCase):
    def test_profile_can_be_created(self):
        profile = make_profile(
            headline="Residential electrician",
            years_of_experience=8,
        )
        profile.full_clean()
        self.assertEqual(WorkerProfile.objects.count(), 1)
        self.assertEqual(profile.years_of_experience, 8)
        self.assertIsNotNone(profile.created_at)
        self.assertIsNotNone(profile.updated_at)

    def test_profile_is_connected_to_django_user(self):
        user = make_user()
        profile = make_profile(user=user)
        self.assertEqual(profile.user, user)
        self.assertEqual(user.worker_profile, profile)

    def test_user_can_have_only_one_profile(self):
        user = make_user()
        make_profile(user=user)
        with self.assertRaises(IntegrityError), transaction.atomic():
            make_profile(user=user, professional_name="Second profile")

    def test_deleting_user_deletes_profile(self):
        user = make_user()
        make_profile(user=user)
        user.delete()
        self.assertEqual(WorkerProfile.objects.count(), 0)


class WorkerProfileValidationTests(TestCase):
    def setUp(self):
        self.user = make_user()

    def build(self, **overrides):
        values = {"user": self.user, "professional_name": "Test Worker"}
        values.update(overrides)
        return WorkerProfile(**values)

    def assertInvalid(self, profile, field):
        with self.assertRaises(ValidationError) as ctx:
            profile.full_clean()
        self.assertIn(field, ctx.exception.message_dict)

    def test_negative_years_of_experience_is_rejected(self):
        self.assertInvalid(self.build(years_of_experience=-1), "years_of_experience")

    def test_unrealistic_years_of_experience_is_rejected(self):
        self.assertInvalid(self.build(years_of_experience=61), "years_of_experience")

    def test_empty_professional_name_is_rejected(self):
        self.assertInvalid(self.build(professional_name=""), "professional_name")

    def test_whitespace_only_professional_name_is_rejected(self):
        self.assertInvalid(self.build(professional_name="   "), "professional_name")

    def test_overlong_professional_name_is_rejected(self):
        self.assertInvalid(self.build(professional_name="x" * 101), "professional_name")

    def test_overlong_bio_is_rejected(self):
        self.assertInvalid(self.build(bio="x" * 2001), "bio")


class WorkerRoleValidationTests(TestCase):
    def test_worker_role_can_have_a_profile(self):
        WorkerProfile(user=make_user(role=Role.WORKER), professional_name="Ok").full_clean()

    def test_customer_cannot_have_a_profile(self):
        customer = make_user("customer1", role=Role.CUSTOMER)
        profile = WorkerProfile(user=customer, professional_name="Nope")
        with self.assertRaises(ValidationError) as ctx:
            profile.full_clean()
        self.assertIn("user", ctx.exception.message_dict)

    def test_admin_cannot_have_a_profile(self):
        admin = make_user("admin1", role=Role.ADMIN)
        with self.assertRaises(ValidationError):
            WorkerProfile(user=admin, professional_name="Nope").full_clean()


class AvailabilityStatusTests(TestCase):
    def test_default_is_available(self):
        profile = make_profile()
        self.assertEqual(profile.availability_status, WorkerProfile.AvailabilityStatus.AVAILABLE)

    def test_stored_value_is_clean_and_label_is_readable(self):
        profile = make_profile(availability_status=WorkerProfile.AvailabilityStatus.BUSY)
        profile.refresh_from_db()
        self.assertEqual(profile.availability_status, "busy")
        self.assertEqual(profile.get_availability_status_display(), "Busy")

    def test_all_statuses_have_labels(self):
        labels = dict(WorkerProfile.AvailabilityStatus.choices)
        self.assertEqual(
            labels,
            {"available": "Available", "busy": "Busy", "unavailable": "Unavailable"},
        )

    def test_unknown_status_is_rejected(self):
        profile = WorkerProfile(
            user=make_user(), professional_name="Test", availability_status="on-holiday"
        )
        with self.assertRaises(ValidationError) as ctx:
            profile.full_clean()
        self.assertIn("availability_status", ctx.exception.message_dict)


class WorkerProfileStringTests(TestCase):
    def test_str_includes_name_and_account_location(self):
        self.assertEqual(str(make_profile()), "Wanjiru Electrical (Eldoret)")

    def test_str_without_location_is_just_the_name(self):
        profile = make_profile(user=make_user(location=""))
        self.assertEqual(str(profile), "Wanjiru Electrical")


class WorkerProfileSerializerTests(TestCase):
    def test_serializer_exposes_profile_fields_but_not_user_credentials(self):
        data = WorkerProfileSerializer(make_profile()).data
        self.assertEqual(data["professional_name"], "Wanjiru Electrical")
        self.assertEqual(data["availability_status"], "available")
        for forbidden in ("password", "user", "username"):
            self.assertNotIn(forbidden, data)

    def test_contact_fields_come_from_the_account_not_the_profile(self):
        user = make_user(location="Eldoret")
        user.account.phone_number = "+254712345678"
        user.account.save()
        profile = make_profile(user=user)

        data = WorkerProfileSerializer(profile).data

        self.assertEqual(data["location"], "Eldoret")
        self.assertEqual(data["phone_number"], "+254712345678")
        # They are still stored once, on the Account.
        profile_columns = {f.name for f in WorkerProfile._meta.get_fields()}
        self.assertFalse({"location", "phone_number", "profile_photo"} & profile_columns)
