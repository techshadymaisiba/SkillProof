import io
import os
from pathlib import Path
from unittest import mock

from django.conf import settings
from django.core.files.uploadedfile import SimpleUploadedFile
from django.urls import reverse
from PIL import Image
from rest_framework import status

from accounts.choices import AccountStatus
from portfolio.models import ProjectImage

from .base import PortfolioTestCase, make_image, make_user


def exif_with_location(orientation=None):
    exif = Image.Exif()
    exif[0x010F] = "TestCameraMaker"
    exif[0x0110] = "TestCameraModel"
    gps = exif.get_ifd(0x8825)
    gps[1], gps[2], gps[3], gps[4] = "S", (0.0, 18.0, 0.0), "E", (37.0, 16.0, 0.0)
    if orientation:
        exif[0x0112] = orientation
    return exif


class UploadTests(PortfolioTestCase):
    def setUp(self):
        super().setUp()
        self.project = self.make_project()
        self.as_user(self.worker)

    def test_a_worker_can_upload_a_photograph_with_a_caption(self):
        response = self.upload(self.project, make_image(), caption="Finished frame")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertEqual(response.data["caption"], "Finished frame")
        self.assertRegex(response.data["url"], r"/api/portfolio/images/\d+/$")
        self.assertEqual(self.project.images.count(), 1)

    def test_the_caption_is_optional(self):
        self.assertEqual(self.upload(self.project).status_code, status.HTTP_201_CREATED)

    def test_several_photographs_keep_their_upload_order(self):
        for name in ("a", "b", "c"):
            self.upload(self.project, make_image(), caption=name)
        images = self.client.get(self.detail_url(self.project)).data["images"]
        self.assertEqual([i["caption"] for i in images], ["a", "b", "c"])
        self.assertEqual([i["display_order"] for i in images], [0, 1, 2])

    def test_the_project_lists_its_first_photograph_as_the_cover(self):
        self.upload(self.project, make_image(), caption="first")
        listing = self.client.get(self.list_url).data[0]
        first = self.project.images.first()
        self.assertTrue(listing["cover_image"].endswith(f"/api/portfolio/images/{first.pk}/"))
        self.assertEqual(listing["image_count"], 1)

    def test_files_are_stored_in_private_storage_under_random_names(self):
        self.upload(self.project, make_image(name="my-secret-site-photo.png"))
        stored = Path(self.project.images.first().image.path)
        self.assertTrue(str(stored).startswith(str(settings.PRIVATE_MEDIA_ROOT)))
        self.assertFalse(Path(settings.MEDIA_ROOT, "projects").exists())  # nothing under the public folder
        self.assertNotIn("secret", stored.name)
        self.assertRegex(stored.name, r"^[0-9a-f]{32}\.png$")

    def test_the_original_filename_never_appears_in_a_response(self):
        response = self.upload(self.project, make_image(name="client-house-street-name.png"))
        self.assertNotIn("client-house", response.content.decode())

    def test_uploads_must_be_multipart_not_json(self):
        response = self.client.post(self.images_url(self.project), {"image": "data"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_415_UNSUPPORTED_MEDIA_TYPE)

    def test_an_upload_without_a_file_is_rejected(self):
        response = self.client.post(self.images_url(self.project), {"caption": "x"}, format="multipart")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("image", response.data)

    def test_a_caption_that_is_too_long_is_rejected(self):
        response = self.upload(self.project, make_image(), caption="x" * 201)
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("caption", response.data)
        self.assertEqual(self.project.images.count(), 0)


class ImageValidationTests(PortfolioTestCase):
    def setUp(self):
        super().setUp()
        self.project = self.make_project()
        self.as_user(self.worker)

    def assertRejected(self, image, fragment=None):
        response = self.upload(self.project, image)
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST, response.data)
        self.assertIn("image", response.data)
        if fragment:
            self.assertIn(fragment, str(response.data["image"]))
        self.assertEqual(self.project.images.count(), 0)
        return response

    def test_jpg_png_and_webp_are_accepted(self):
        for index, (fmt, name) in enumerate((("JPEG", "a.jpg"), ("PNG", "b.png"), ("WEBP", "c.webp"))):
            with self.subTest(fmt=fmt):
                self.assertEqual(self.upload(self.project, make_image(name=name, fmt=fmt)).status_code, status.HTTP_201_CREATED)

    def test_other_file_types_are_rejected(self):
        self.assertRejected(SimpleUploadedFile("cv.pdf", b"%PDF-1.4 hello", content_type="application/pdf"))
        self.assertRejected(SimpleUploadedFile("page.html", b"<script>alert(1)</script>", content_type="text/html"))

    def test_a_gif_is_rejected_even_if_renamed_to_png(self):
        self.assertRejected(make_image(name="sneaky.png", fmt="GIF"), "JPG, PNG or WebP")

    def test_a_text_file_renamed_to_png_is_rejected(self):
        self.assertRejected(SimpleUploadedFile("photo.png", b"this is not a picture", content_type="image/png"))

    def test_a_corrupted_image_is_rejected(self):
        good = make_image().read()
        self.assertRejected(SimpleUploadedFile("broken.png", good[: len(good) // 2], content_type="image/png"))

    def test_an_oversized_file_is_rejected(self):
        big = make_image(name="big.png", size=(1800, 1800), noise=True)
        self.assertGreater(big.size, 5 * 1024 * 1024)
        self.assertRejected(big, "5 MB")

    def test_an_image_with_too_many_pixels_is_rejected_before_it_is_decoded(self):
        with mock.patch("portfolio.images.MAX_IMAGE_PIXELS", 100):
            self.assertRejected(make_image(size=(40, 40)), "too many pixels")

    def test_a_rejected_file_leaves_nothing_on_disk(self):
        self.upload(self.project, SimpleUploadedFile("photo.png", b"nope", content_type="image/png"))
        self.assertEqual(list(Path(settings.PRIVATE_MEDIA_ROOT).rglob("*.*")) if Path(settings.PRIVATE_MEDIA_ROOT).exists() else [], [])


class ImageLimitTests(PortfolioTestCase):
    def setUp(self):
        super().setUp()
        self.project = self.make_project()
        self.as_user(self.worker)

    def test_a_project_can_have_eight_photographs_but_not_nine(self):
        for _ in range(8):
            self.assertEqual(self.upload(self.project).status_code, status.HTTP_201_CREATED)
        response = self.upload(self.project)
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("at most 8", str(response.data["image"]))
        self.assertEqual(self.project.images.count(), 8)

    def test_the_limit_is_per_project(self):
        other_project = self.make_project(title="Another")
        for _ in range(8):
            self.upload(self.project)
        self.assertEqual(self.upload(other_project).status_code, status.HTTP_201_CREATED)

    def test_deleting_a_photograph_frees_a_slot(self):
        for _ in range(8):
            self.upload(self.project)
        first = self.project.images.first()
        self.client.delete(reverse("my-project-image", args=[self.project.pk, first.pk]))
        self.assertEqual(self.upload(self.project).status_code, status.HTTP_201_CREATED)

    def test_a_photograph_over_the_limit_is_not_written_to_disk(self):
        for _ in range(8):
            self.upload(self.project)
        before = sum(1 for _ in Path(settings.PRIVATE_MEDIA_ROOT).rglob("*.png"))
        self.upload(self.project)
        self.assertEqual(sum(1 for _ in Path(settings.PRIVATE_MEDIA_ROOT).rglob("*.png")), before)


class ImageProcessingTests(PortfolioTestCase):
    def setUp(self):
        super().setUp()
        self.project = self.make_project()
        self.as_user(self.worker)

    def stored(self):
        return Image.open(self.project.images.latest("id").image.path)

    def test_location_and_camera_metadata_are_removed(self):
        photo = make_image(name="phone.jpg", fmt="JPEG", size=(60, 40), exif=exif_with_location())
        sent = Image.open(io.BytesIO(photo.read()))
        self.assertIn(0x8825, sent.getexif(), "the test photo should carry GPS data")
        photo.seek(0)

        self.assertEqual(self.upload(self.project, photo).status_code, status.HTTP_201_CREATED)

        saved = self.stored()
        self.assertEqual(dict(saved.getexif()), {})
        self.assertNotIn("exif", saved.info)
        raw = Path(self.project.images.first().image.path).read_bytes()
        self.assertNotIn(b"TestCameraMaker", raw)

    def test_the_cameras_rotation_is_applied(self):
        photo = make_image(name="sideways.jpg", fmt="JPEG", size=(60, 30), exif=exif_with_location(orientation=6))
        self.upload(self.project, photo)
        self.assertEqual(self.stored().size, (30, 60))  # turned upright

    def test_large_photographs_are_reduced(self):
        self.upload(self.project, make_image(name="huge.png", size=(3200, 1000)))
        self.assertEqual(self.stored().size, (1600, 500))

    def test_small_photographs_are_not_enlarged(self):
        self.upload(self.project, make_image(size=(120, 80)))
        self.assertEqual(self.stored().size, (120, 80))

    def test_the_format_is_kept(self):
        for fmt, name in (("JPEG", "a.jpg"), ("PNG", "a.png"), ("WEBP", "a.webp")):
            with self.subTest(fmt=fmt):
                self.upload(self.project, make_image(name=name, fmt=fmt))
                self.assertEqual(self.stored().format, fmt)

    def test_transparency_is_kept_in_png(self):
        self.upload(self.project, make_image(name="logo.png", mode="RGBA"))
        self.assertEqual(self.stored().mode, "RGBA")


class ImageManagementTests(PortfolioTestCase):
    def setUp(self):
        super().setUp()
        self.project = self.make_project()
        self.as_user(self.worker)
        self.upload(self.project, make_image(), caption="before")
        self.image = self.project.images.get()

    def url(self, image=None, project=None):
        return reverse("my-project-image", args=[(project or self.project).pk, (image or self.image).pk])

    def test_the_caption_and_order_can_be_changed(self):
        response = self.client.patch(self.url(), {"caption": "after", "display_order": 3}, format="json")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.image.refresh_from_db()
        self.assertEqual((self.image.caption, self.image.display_order), ("after", 3))

    def test_a_photograph_can_be_deleted_and_its_file_is_removed(self):
        path = Path(self.image.image.path)
        self.assertTrue(path.exists())
        with self.captureOnCommitCallbacks(execute=True):
            response = self.client.delete(self.url())
        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(path.exists())
        self.assertEqual(self.project.images.count(), 0)

    def test_deleting_the_project_removes_every_photograph_file(self):
        self.upload(self.project, make_image())
        paths = [Path(i.image.path) for i in self.project.images.all()]
        with self.captureOnCommitCallbacks(execute=True):
            self.client.delete(self.detail_url(self.project))
        self.assertTrue(paths and not any(p.exists() for p in paths))

    def test_a_photograph_cannot_be_changed_through_the_wrong_project(self):
        other_project = self.make_project(title="Another")
        response = self.client.patch(self.url(project=other_project), {"caption": "x"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_another_worker_cannot_upload_to_change_or_delete(self):
        self.as_user(self.other)
        self.assertEqual(self.upload(self.project).status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(self.client.patch(self.url(), {"caption": "Hacked"}, format="json").status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(self.client.delete(self.url()).status_code, status.HTTP_404_NOT_FOUND)
        self.image.refresh_from_db()
        self.assertEqual(self.image.caption, "before")

    def test_a_customer_cannot_upload_change_or_delete(self):
        self.as_user(self.customer)
        self.assertEqual(self.upload(self.project).status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.patch(self.url(), {"caption": "Hacked"}, format="json").status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.delete(self.url()).status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.project.images.count(), 1)

    def test_signed_out_visitors_cannot_upload(self):
        self.client.force_authenticate(None)
        self.assertEqual(self.upload(self.project).status_code, status.HTTP_401_UNAUTHORIZED)


class PrivateImageAccessTests(PortfolioTestCase):
    """The core privacy guarantee: a private project's photographs cannot be fetched by anyone but its owner."""

    def setUp(self):
        super().setUp()
        self.private_project = self.make_project(title="Private job")
        self.public_project = self.make_project(title="Public job", visibility="public")
        self.as_user(self.worker)
        self.upload(self.private_project, make_image(size=(30, 30)), caption="private")
        self.upload(self.public_project, make_image(size=(31, 31)), caption="public")
        self.private_image = self.private_project.images.get()
        self.public_image = self.public_project.images.get()
        self.client.force_authenticate(None)

    def fetch(self, image):
        return self.client.get(reverse("portfolio-image-file", args=[image.pk]))

    def test_a_public_projects_photograph_can_be_fetched_by_anyone(self):
        response = self.fetch(self.public_image)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response["Content-Type"], "image/png")
        self.assertEqual(b"".join(response.streaming_content), Path(self.public_image.image.path).read_bytes())
        self.assertEqual(response["X-Content-Type-Options"], "nosniff")
        self.assertIn("public", response["Cache-Control"])

    def test_a_private_projects_photograph_is_a_404_for_a_signed_out_visitor(self):
        self.assertEqual(self.fetch(self.private_image).status_code, status.HTTP_404_NOT_FOUND)

    def test_a_private_projects_photograph_is_a_404_for_a_customer(self):
        self.as_user(self.customer)
        self.assertEqual(self.fetch(self.private_image).status_code, status.HTTP_404_NOT_FOUND)

    def test_a_private_projects_photograph_is_a_404_for_another_worker(self):
        self.as_user(self.other)
        self.assertEqual(self.fetch(self.private_image).status_code, status.HTTP_404_NOT_FOUND)

    def test_the_owner_can_fetch_it_when_signed_in(self):
        self.as_user(self.worker)
        response = self.fetch(self.private_image)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(b"".join(response.streaming_content), Path(self.private_image.image.path).read_bytes())

    def test_private_photographs_are_marked_not_to_be_cached(self):
        self.as_user(self.worker)
        self.assertEqual(self.fetch(self.private_image)["Cache-Control"], "private, no-store")

    def test_the_owner_can_fetch_it_with_a_real_access_token(self):
        token = self.login_token()
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
        self.assertEqual(self.fetch(self.private_image).status_code, status.HTTP_200_OK)

    def test_an_invalid_token_does_not_unlock_a_private_photograph(self):
        self.client.credentials(HTTP_AUTHORIZATION="Bearer not.a.token")
        self.assertNotEqual(self.fetch(self.private_image).status_code, status.HTTP_200_OK)

    def test_a_private_photograph_is_indistinguishable_from_one_that_does_not_exist(self):
        private = self.fetch(self.private_image)
        missing = self.client.get(reverse("portfolio-image-file", args=[999999]))
        self.assertEqual(private.status_code, missing.status_code)

    def test_making_a_project_private_closes_its_photographs_at_once(self):
        self.assertEqual(self.fetch(self.public_image).status_code, status.HTTP_200_OK)
        self.as_user(self.worker)
        self.client.patch(self.detail_url(self.public_project), {"visibility": "private"}, format="json")
        self.client.force_authenticate(None)
        self.assertEqual(self.fetch(self.public_image).status_code, status.HTTP_404_NOT_FOUND)

    def test_making_a_project_public_opens_its_photographs(self):
        self.as_user(self.worker)
        self.client.patch(self.detail_url(self.private_project), {"visibility": "public"}, format="json")
        self.client.force_authenticate(None)
        self.assertEqual(self.fetch(self.private_image).status_code, status.HTTP_200_OK)

    def test_photographs_of_a_suspended_workers_public_project_are_closed(self):
        self.worker.account.account_status = AccountStatus.SUSPENDED
        self.worker.account.save()
        self.assertEqual(self.fetch(self.public_image).status_code, status.HTTP_404_NOT_FOUND)

    def test_there_is_no_other_way_to_the_file(self):
        """Not under the public media folder, and the storage hands out no address."""
        self.assertFalse(os.path.exists(os.path.join(settings.MEDIA_ROOT, "projects")))
        self.assertEqual(self.private_image.image.url, "")
        self.assertEqual(self.client.get(f"/media/{self.private_image.image.name}").status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(self.client.get(f"/media/{Path(self.private_image.image.path).name}").status_code, status.HTTP_404_NOT_FOUND)

    def test_no_serializer_reveals_the_stored_file_name(self):
        stored_name = Path(self.private_image.image.path).name
        self.as_user(self.worker)
        bodies = [
            self.client.get(self.list_url).content,
            self.client.get(self.detail_url(self.private_project)).content,
        ]
        self.client.force_authenticate(None)
        bodies += [
            self.client.get(reverse("worker-portfolio", args=[self.profile.pk])).content,
            self.client.get(reverse("public-project", args=[self.public_project.pk])).content,
        ]
        for body in bodies:
            self.assertNotIn(stored_name.encode(), body)

    def test_a_public_project_hides_nothing_it_should_show_and_the_private_one_appears_nowhere_public(self):
        public_list = self.client.get(reverse("worker-portfolio", args=[self.profile.pk])).content.decode()
        self.assertIn(f"/api/portfolio/images/{self.public_image.pk}/", public_list)
        self.assertNotIn(f"/api/portfolio/images/{self.private_image.pk}/", public_list)
        detail = self.client.get(reverse("public-project", args=[self.public_project.pk])).content.decode()
        self.assertNotIn(f"/api/portfolio/images/{self.private_image.pk}/", detail)
