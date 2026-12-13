from pathlib import Path

from PIL import Image
from rest_framework import status

from portfolio.tests.base import PortfolioTestCase, make_image


def jpeg_with_metadata():
    exif = Image.Exif()
    exif[0x010F] = "TestCamera"  # Make
    exif[0x010E] = "Taken at a customer's home"  # ImageDescription
    return make_image(name="me.jpg", fmt="JPEG", size=(60, 40), exif=exif.tobytes())


class ProfilePhotoPrivacyTests(PortfolioTestCase):
    """Profile photos are public, so they are re-encoded like portfolio photos."""

    def upload(self):
        self.as_user(self.worker)
        return self.client.patch("/api/workers/me/", {"profile_photo": jpeg_with_metadata()}, format="multipart")

    def test_uploaded_photo_has_its_metadata_removed(self):
        response = self.upload()
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.worker.account.refresh_from_db()
        with Image.open(self.worker.account.profile_photo.path) as stored:
            self.assertEqual(dict(stored.getexif()), {})

    def test_stored_name_does_not_reveal_the_original_name(self):
        self.upload()
        self.worker.account.refresh_from_db()
        self.assertNotIn("me", Path(self.worker.account.profile_photo.name).stem)

    def test_a_file_that_is_not_an_image_is_still_rejected(self):
        from django.core.files.uploadedfile import SimpleUploadedFile

        self.as_user(self.worker)
        fake = SimpleUploadedFile("me.png", b"not a picture", content_type="image/png")
        response = self.client.patch("/api/workers/me/", {"profile_photo": fake}, format="multipart")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("profile_photo", response.data)
