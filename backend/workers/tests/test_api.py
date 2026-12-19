import io
import shutil
import tempfile
from pathlib import Path

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.urls import reverse
from PIL import Image
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.choices import AccountStatus, Role
from workers.models import WorkerProfile

User = get_user_model()

PASSWORD = "S3cure-Pass-9421"
TEMP_MEDIA = tempfile.mkdtemp(prefix="skillproof-test-media-")


def make_user(username, role=Role.WORKER):
    user = User.objects.create_user(username, f"{username}@example.com", PASSWORD)
    user.account.role = role
    user.account.save()
    return user


def make_profile(user, **overrides):
    values = {"professional_name": f"{user.username} Works", "headline": "Electrician"}
    values.update(overrides)
    return WorkerProfile.objects.create(user=user, **values)


def png_file(name="photo.png", size=(40, 40), noise=False):
    """A real image. With noise=True it is incompressible, so it can be made large."""
    buffer = io.BytesIO()
    if noise:
        import os

        Image.frombytes("RGB", size, os.urandom(size[0] * size[1] * 3)).save(buffer, "PNG")
    else:
        Image.new("RGB", size, (24, 60, 53)).save(buffer, "PNG")
    return SimpleUploadedFile(name, buffer.getvalue(), content_type="image/png")


VALID = {
    "professional_name": "Wanjiru Electrical",
    "headline": "Certified electrical installation technician",
    "bio": "Fifteen years wiring homes and small shops.",
    "years_of_experience": 15,
    "availability_status": "available",
    "location": "Eldoret",
    "phone_number": "+254 712 345 678",
}


@override_settings(MEDIA_ROOT=TEMP_MEDIA)
class ProfileApiTestCase(APITestCase):
    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        shutil.rmtree(TEMP_MEDIA, ignore_errors=True)

    def setUp(self):
        cache.clear()
        self.me_url = reverse("worker-profile-me")
        self.worker = make_user("juma")
        self.customer = make_user("amina", Role.CUSTOMER)

    def public_url(self, profile):
        return reverse("worker-profile-public", args=[profile.pk])

    def as_user(self, user):
        self.client.force_authenticate(user)


class WorkerOwnProfileTests(ProfileApiTestCase):
    def setUp(self):
        super().setUp()
        self.as_user(self.worker)

    def test_worker_can_create_their_profile(self):
        response = self.client.post(self.me_url, VALID, format="json")

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        profile = WorkerProfile.objects.get(user=self.worker)
        self.assertEqual(profile.professional_name, "Wanjiru Electrical")
        self.assertEqual(profile.years_of_experience, 15)
        self.assertEqual(response.data["availability_label"], "Available")

    def test_contact_details_are_stored_on_the_account(self):
        self.client.post(self.me_url, VALID, format="json")
        account = self.worker.account
        account.refresh_from_db()
        self.assertEqual(account.location, "Eldoret")
        self.assertEqual(account.phone_number, "+254 712 345 678")

    def test_creating_twice_is_a_conflict(self):
        self.client.post(self.me_url, VALID, format="json")
        response = self.client.post(self.me_url, VALID, format="json")
        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(WorkerProfile.objects.filter(user=self.worker).count(), 1)

    def test_get_before_creating_is_404(self):
        response = self.client.get(self.me_url)
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_worker_can_retrieve_their_own_profile_including_private_phone(self):
        self.client.post(self.me_url, VALID, format="json")
        response = self.client.get(self.me_url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["professional_name"], "Wanjiru Electrical")
        self.assertEqual(response.data["phone_number"], "+254 712 345 678")

    def test_patch_changes_only_the_fields_sent(self):
        self.client.post(self.me_url, VALID, format="json")
        response = self.client.patch(self.me_url, {"headline": "Solar installer"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        profile = WorkerProfile.objects.get(user=self.worker)
        self.assertEqual(profile.headline, "Solar installer")
        self.assertEqual(profile.professional_name, "Wanjiru Electrical")
        self.assertEqual(profile.years_of_experience, 15)
        self.assertEqual(self.worker.account.location, "Eldoret")

    def test_patch_can_change_account_owned_fields(self):
        self.client.post(self.me_url, VALID, format="json")
        self.client.patch(self.me_url, {"location": "Nakuru"}, format="json")
        self.worker.account.refresh_from_db()
        self.assertEqual(self.worker.account.location, "Nakuru")

    def test_put_replaces_the_profile(self):
        self.client.post(self.me_url, VALID, format="json")
        replacement = {**VALID, "professional_name": "Juma Fundi", "years_of_experience": 3, "availability_status": "busy"}
        response = self.client.put(self.me_url, replacement, format="json")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        profile = WorkerProfile.objects.get(user=self.worker)
        self.assertEqual(profile.professional_name, "Juma Fundi")
        self.assertEqual(profile.availability_status, "busy")

    def test_put_without_a_name_is_rejected(self):
        self.client.post(self.me_url, VALID, format="json")
        response = self.client.put(self.me_url, {"headline": "x"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("professional_name", response.data)

    def test_update_before_creating_is_404(self):
        response = self.client.patch(self.me_url, {"headline": "x"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_delete_is_not_available(self):
        self.client.post(self.me_url, VALID, format="json")
        response = self.client.delete(self.me_url)
        self.assertEqual(response.status_code, status.HTTP_405_METHOD_NOT_ALLOWED)
        self.assertTrue(WorkerProfile.objects.filter(user=self.worker).exists())

    def test_minimal_profile_needs_only_a_name(self):
        response = self.client.post(self.me_url, {"professional_name": "Juma"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["years_of_experience"], 0)
        self.assertEqual(response.data["availability_status"], "available")

    def test_account_and_credential_fields_cannot_be_changed_through_the_profile(self):
        self.client.post(self.me_url, VALID, format="json")
        self.client.patch(
            self.me_url,
            {
                "role": "admin",
                "account_status": "suspended",
                "username": "hacker",
                "email": "hacker@example.com",
                "password": "new-password-123",
                "user": 999,
            },
            format="json",
        )
        self.worker.refresh_from_db()
        self.worker.account.refresh_from_db()
        self.assertEqual(self.worker.account.role, Role.WORKER)
        self.assertEqual(self.worker.account.account_status, AccountStatus.ACTIVE)
        self.assertEqual(self.worker.username, "juma")
        self.assertEqual(self.worker.email, "juma@example.com")
        self.assertTrue(self.worker.check_password(PASSWORD))

    def test_response_never_contains_credentials(self):
        response = self.client.post(self.me_url, VALID, format="json")
        for forbidden in ("password", "username", "email", "role", "account_status", "user"):
            self.assertNotIn(forbidden, response.data)


class ProfileValidationTests(ProfileApiTestCase):
    def setUp(self):
        super().setUp()
        self.as_user(self.worker)

    def assertRejected(self, field, **bad):
        response = self.client.post(self.me_url, {**VALID, **bad}, format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST, response.data)
        self.assertIn(field, response.data)
        self.assertFalse(WorkerProfile.objects.filter(user=self.worker).exists())

    def test_negative_years_of_experience_is_rejected(self):
        self.assertRejected("years_of_experience", years_of_experience=-1)

    def test_unrealistic_years_of_experience_is_rejected(self):
        self.assertRejected("years_of_experience", years_of_experience=61)

    def test_non_numeric_years_of_experience_is_rejected(self):
        self.assertRejected("years_of_experience", years_of_experience="lots")

    def test_invalid_availability_is_rejected(self):
        self.assertRejected("availability_status", availability_status="on-holiday")

    def test_all_defined_availability_choices_are_accepted(self):
        for index, value in enumerate(["available", "busy", "unavailable"]):
            with self.subTest(value=value):
                worker = make_user(f"w{index}")
                self.as_user(worker)
                response = self.client.post(self.me_url, {**VALID, "availability_status": value}, format="json")
                self.assertEqual(response.status_code, status.HTTP_201_CREATED)

    def test_empty_name_is_rejected(self):
        self.assertRejected("professional_name", professional_name="")

    def test_whitespace_only_name_is_rejected(self):
        self.assertRejected("professional_name", professional_name="     ")

    def test_missing_name_is_rejected(self):
        data = {k: v for k, v in VALID.items() if k != "professional_name"}
        response = self.client.post(self.me_url, data, format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("professional_name", response.data)

    def test_overlong_name_is_rejected(self):
        self.assertRejected("professional_name", professional_name="x" * 101)

    def test_overlong_headline_is_rejected(self):
        self.assertRejected("headline", headline="x" * 151)

    def test_overlong_bio_is_rejected(self):
        self.assertRejected("bio", bio="x" * 2001)

    def test_bio_at_the_limit_is_accepted(self):
        response = self.client.post(self.me_url, {**VALID, "bio": "x" * 2000}, format="json")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)

    def test_invalid_phone_number_is_rejected(self):
        self.assertRejected("phone_number", phone_number="call me maybe")

    def test_blank_phone_and_location_are_allowed(self):
        response = self.client.post(
            self.me_url, {**VALID, "phone_number": "", "location": ""}, format="json"
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)

    def test_overlong_location_is_rejected(self):
        self.assertRejected("location", location="x" * 101)

    def test_errors_are_reported_per_field_in_one_response(self):
        response = self.client.post(
            self.me_url,
            {"professional_name": "", "years_of_experience": -5, "availability_status": "nope"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        for field in ("professional_name", "years_of_experience", "availability_status"):
            self.assertIn(field, response.data)


class ProfilePhotoTests(ProfileApiTestCase):
    def setUp(self):
        super().setUp()
        self.as_user(self.worker)

    def upload(self, photo, method="post", **fields):
        data = {**VALID, **fields, "profile_photo": photo}
        return getattr(self.client, method)(self.me_url, data, format="multipart")

    def test_worker_can_upload_a_photo_with_multipart(self):
        response = self.upload(png_file())
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertIn("/media/account_photos/", response.data["profile_photo"])
        self.worker.account.refresh_from_db()
        self.assertTrue(Path(self.worker.account.profile_photo.path).exists())

    def test_profile_can_be_saved_without_touching_the_photo(self):
        self.upload(png_file())
        name = self.worker.account.__class__.objects.get(user=self.worker).profile_photo.name
        self.client.patch(self.me_url, {"headline": "New headline"}, format="multipart")
        self.worker.account.refresh_from_db()
        self.assertEqual(self.worker.account.profile_photo.name, name)

    def test_wrong_file_type_is_rejected(self):
        pdf = SimpleUploadedFile("cv.pdf", b"%PDF-1.4 not an image", content_type="application/pdf")
        response = self.upload(pdf)
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("profile_photo", response.data)

    def test_a_text_file_renamed_to_png_is_rejected(self):
        fake = SimpleUploadedFile("photo.png", b"this is not really a picture", content_type="image/png")
        response = self.upload(fake)
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("profile_photo", response.data)

    def test_oversized_photo_is_rejected(self):
        big = png_file("big.png", size=(1200, 1200), noise=True)
        self.assertGreater(big.size, 2 * 1024 * 1024)
        response = self.upload(big)
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("2 MB", str(response.data["profile_photo"]))

    def test_a_rejected_photo_does_not_create_the_profile(self):
        self.upload(SimpleUploadedFile("cv.pdf", b"x", content_type="application/pdf"))
        self.assertFalse(WorkerProfile.objects.filter(user=self.worker).exists())

    def test_replacing_a_photo_removes_the_old_file(self):
        self.upload(png_file("first.png"))
        self.worker.account.refresh_from_db()
        first_path = Path(self.worker.account.profile_photo.path)
        self.assertTrue(first_path.exists())

        response = self.upload(png_file("second.png"), method="patch")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.worker.account.refresh_from_db()
        self.assertFalse(first_path.exists())
        self.assertTrue(Path(self.worker.account.profile_photo.path).exists())

    def test_photo_can_be_removed(self):
        self.upload(png_file())
        self.worker.account.refresh_from_db()
        path = Path(self.worker.account.profile_photo.path)

        response = self.client.patch(self.me_url, {"profile_photo": ""}, format="multipart")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIsNone(response.data["profile_photo"])
        self.worker.account.refresh_from_db()
        self.assertFalse(self.worker.account.profile_photo)
        self.assertFalse(path.exists())


class ProfilePermissionTests(ProfileApiTestCase):
    def setUp(self):
        super().setUp()
        self.worker_profile = make_profile(self.worker)
        self.other_worker = make_user("otieno")
        self.other_profile = make_profile(self.other_worker, professional_name="Otieno Plumbing")

    def assertUnchanged(self, profile, name):
        profile.refresh_from_db()
        self.assertEqual(profile.professional_name, name)

    def test_customer_cannot_create_a_profile(self):
        self.as_user(self.customer)
        response = self.client.post(self.me_url, VALID, format="json")
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(WorkerProfile.objects.filter(user=self.customer).exists())

    def test_customer_cannot_modify_a_profile(self):
        self.as_user(self.customer)
        for method in ("put", "patch", "delete"):
            with self.subTest(method=method):
                response = getattr(self.client, method)(self.me_url, {"professional_name": "Hacked"}, format="json")
                self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertUnchanged(self.worker_profile, "juma Works")

    def test_customer_cannot_modify_a_profile_through_its_public_url(self):
        self.as_user(self.customer)
        for method in ("put", "patch", "post", "delete"):
            with self.subTest(method=method):
                response = getattr(self.client, method)(self.public_url(self.worker_profile), {"professional_name": "Hacked"}, format="json")
                self.assertEqual(response.status_code, status.HTTP_405_METHOD_NOT_ALLOWED)
        self.assertUnchanged(self.worker_profile, "juma Works")

    def test_customer_cannot_read_the_private_endpoint(self):
        self.as_user(self.customer)
        self.assertEqual(self.client.get(self.me_url).status_code, status.HTTP_403_FORBIDDEN)

    def test_administrator_role_cannot_create_a_worker_profile(self):
        admin = make_user("boss", Role.ADMIN)
        self.as_user(admin)
        response = self.client.post(self.me_url, VALID, format="json")
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_worker_cannot_modify_another_workers_profile_through_its_url(self):
        self.as_user(self.worker)
        for method in ("put", "patch", "post", "delete"):
            with self.subTest(method=method):
                response = getattr(self.client, method)(self.public_url(self.other_profile), {"professional_name": "Hacked"}, format="json")
                self.assertEqual(response.status_code, status.HTTP_405_METHOD_NOT_ALLOWED)
        self.assertUnchanged(self.other_profile, "Otieno Plumbing")

    def test_worker_edits_through_me_only_ever_change_their_own_profile(self):
        self.as_user(self.worker)
        self.client.patch(self.me_url, {"professional_name": "Juma Renamed", "id": self.other_profile.pk}, format="json")
        self.assertUnchanged(self.worker_profile, "Juma Renamed")
        self.assertUnchanged(self.other_profile, "Otieno Plumbing")

    def test_unauthenticated_users_cannot_use_the_private_endpoint(self):
        for method in ("get", "post", "put", "patch", "delete"):
            with self.subTest(method=method):
                response = getattr(self.client, method)(self.me_url, VALID, format="json")
                self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_unauthenticated_users_cannot_modify_a_public_profile(self):
        for method in ("put", "patch", "post", "delete"):
            with self.subTest(method=method):
                response = getattr(self.client, method)(self.public_url(self.worker_profile), VALID, format="json")
                self.assertEqual(response.status_code, status.HTTP_405_METHOD_NOT_ALLOWED)

    def test_suspended_worker_cannot_use_the_private_endpoint(self):
        self.worker.account.account_status = AccountStatus.SUSPENDED
        self.worker.account.save()
        self.as_user(self.worker)
        for method in ("get", "patch"):
            with self.subTest(method=method):
                response = getattr(self.client, method)(self.me_url, {"headline": "x"}, format="json")
                self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertUnchanged(self.worker_profile, "juma Works")

    def test_real_jwt_login_works_for_the_private_endpoint(self):
        self.client.force_authenticate(None)
        login = self.client.post(reverse("auth-login"), {"username": "juma", "password": PASSWORD}, format="json")
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {login.data['access']}")
        response = self.client.get(self.me_url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["id"], self.worker_profile.pk)


class PublicProfileTests(ProfileApiTestCase):
    def setUp(self):
        super().setUp()
        self.profile = make_profile(
            self.worker, bio="Wires houses.", years_of_experience=8, availability_status="busy"
        )
        self.worker.account.location = "Eldoret"
        self.worker.account.phone_number = "+254712345678"
        self.worker.account.save()

    def test_anyone_can_read_a_public_profile(self):
        response = self.client.get(self.public_url(self.profile))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["professional_name"], "juma Works")
        self.assertEqual(response.data["location"], "Eldoret")
        self.assertEqual(response.data["years_of_experience"], 8)
        self.assertEqual(response.data["availability_status"], "busy")
        self.assertEqual(response.data["availability_label"], "Busy")

    def test_a_customer_sees_the_same_public_profile(self):
        self.as_user(self.customer)
        response = self.client.get(self.public_url(self.profile))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["professional_name"], "juma Works")

    def test_a_stale_or_bad_token_does_not_break_a_public_profile(self):
        self.client.credentials(HTTP_AUTHORIZATION="Bearer not.a.token")
        response = self.client.get(self.public_url(self.profile))
        self.assertEqual(response.status_code, status.HTTP_200_OK)

    def test_public_profile_hides_private_and_account_information(self):
        response = self.client.get(self.public_url(self.profile))
        allowed = {
            "id", "professional_name", "headline", "bio", "years_of_experience",
            "availability_status", "availability_label", "location", "profile_photo", "skills",
            "rating_average", "rating_count",
        }
        self.assertEqual(set(response.data), allowed)
        body = response.content.decode()
        for secret in ("+254712345678", "juma@example.com", "username", "password", "account_status"):
            self.assertNotIn(secret, body)

    def test_unreviewed_worker_has_no_rating_not_a_made_up_one(self):
        response = self.client.get(self.public_url(self.profile))
        self.assertIsNone(response.data["rating_average"])
        self.assertEqual(response.data["rating_count"], 0)

    def test_nonexistent_profile_is_404(self):
        response = self.client.get(reverse("worker-profile-public", args=[99999]))
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_profile_of_a_suspended_account_is_not_public(self):
        self.worker.account.account_status = AccountStatus.SUSPENDED
        self.worker.account.save()
        response = self.client.get(self.public_url(self.profile))
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_profile_of_a_deactivated_account_is_not_public(self):
        self.worker.account.account_status = AccountStatus.DEACTIVATED
        self.worker.account.save()
        response = self.client.get(self.public_url(self.profile))
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
