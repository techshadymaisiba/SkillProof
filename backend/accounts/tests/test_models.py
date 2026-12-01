from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import IntegrityError, transaction
from django.test import TestCase

from accounts.choices import SELF_REGISTRATION_ROLES, AccountStatus, Role
from accounts.models import Account
from workers.models import WorkerProfile

User = get_user_model()


class AccountCreationTests(TestCase):
    def test_every_new_user_gets_an_account(self):
        user = User.objects.create_user("amina", password="x")
        self.assertIsInstance(user.account, Account)
        self.assertEqual(Account.objects.filter(user=user).count(), 1)

    def test_default_role_is_customer_and_status_active(self):
        account = User.objects.create_user("amina", password="x").account
        self.assertEqual(account.role, Role.CUSTOMER)
        self.assertEqual(account.account_status, AccountStatus.ACTIVE)

    def test_superuser_account_is_admin(self):
        user = User.objects.create_superuser("root", "root@example.com", "x")
        self.assertEqual(user.account.role, Role.ADMIN)

    def test_user_has_only_one_account(self):
        user = User.objects.create_user("amina", password="x")
        with self.assertRaises(IntegrityError), transaction.atomic():
            Account.objects.create(user=user)

    def test_account_holds_no_credentials(self):
        names = {f.name for f in Account._meta.get_fields()}
        self.assertFalse({"password", "username", "email"} & names)

    def test_str_shows_username_and_role(self):
        account = User.objects.create_user("amina", password="x").account
        self.assertEqual(str(account), "amina (Customer)")


class RoleDefinitionTests(TestCase):
    def test_roles_are_centralised(self):
        self.assertEqual(
            dict(Role.choices),
            {"worker": "Worker", "customer": "Customer", "admin": "Administrator"},
        )

    def test_admin_is_not_a_self_registration_role(self):
        self.assertNotIn(Role.ADMIN, SELF_REGISTRATION_ROLES)
        self.assertEqual(set(SELF_REGISTRATION_ROLES), {Role.WORKER, Role.CUSTOMER})


class AccountStatusTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user("amina", password="x")
        self.account = self.user.account

    def test_statuses_are_centralised(self):
        self.assertEqual(
            dict(AccountStatus.choices),
            {"active": "Active", "suspended": "Suspended", "deactivated": "Deactivated"},
        )

    def test_only_active_accounts_count_as_active(self):
        self.assertTrue(self.account.is_active_account)
        for status in (AccountStatus.SUSPENDED, AccountStatus.DEACTIVATED):
            self.account.account_status = status
            self.assertFalse(self.account.is_active_account)

    def test_suspending_disables_the_django_user(self):
        self.account.account_status = AccountStatus.SUSPENDED
        self.account.save()
        self.user.refresh_from_db()
        self.assertFalse(self.user.is_active)

    def test_deactivating_disables_the_django_user(self):
        self.account.account_status = AccountStatus.DEACTIVATED
        self.account.save()
        self.user.refresh_from_db()
        self.assertFalse(self.user.is_active)

    def test_reactivating_enables_the_django_user_again(self):
        self.account.account_status = AccountStatus.SUSPENDED
        self.account.save()
        self.account.account_status = AccountStatus.ACTIVE
        self.account.save()
        self.user.refresh_from_db()
        self.assertTrue(self.user.is_active)


class AccountRoleConsistencyTests(TestCase):
    def make_worker(self):
        user = User.objects.create_user("welder", password="x")
        user.account.role = Role.WORKER
        user.account.save()
        WorkerProfile.objects.create(user=user, professional_name="Welder Co")
        return user

    def test_worker_with_profile_keeps_worker_role(self):
        user = self.make_worker()
        user.account.full_clean()

    def test_role_cannot_change_away_from_worker_while_profile_exists(self):
        user = self.make_worker()
        account = Account.objects.get(user=user)
        account.role = Role.CUSTOMER
        with self.assertRaises(ValidationError) as ctx:
            account.full_clean()
        self.assertIn("role", ctx.exception.message_dict)

    def test_customer_can_change_role_freely_without_profile(self):
        account = User.objects.create_user("amina", password="x").account
        account.role = Role.WORKER
        account.full_clean()


class AccountContactValidationTests(TestCase):
    def setUp(self):
        self.account = User.objects.create_user("amina", password="x").account

    def assertInvalid(self, field):
        with self.assertRaises(ValidationError) as ctx:
            self.account.full_clean()
        self.assertIn(field, ctx.exception.message_dict)

    def test_valid_phone_formats_are_accepted(self):
        for number in ["+254712345678", "0712 345 678", "+254-712-345-678", "(020) 123 4567"]:
            with self.subTest(number=number):
                self.account.phone_number = number
                self.account.full_clean()

    def test_invalid_phone_numbers_are_rejected(self):
        for number in ["abc", "12345", "+", "0712 345 678 9012 3456"]:
            with self.subTest(number=number):
                self.account.phone_number = number
                self.assertInvalid("phone_number")

    def test_phone_number_is_optional(self):
        self.account.phone_number = ""
        self.account.full_clean()

    def test_photo_with_wrong_extension_is_rejected(self):
        self.account.profile_photo = SimpleUploadedFile("cv.pdf", b"data", content_type="application/pdf")
        self.assertInvalid("profile_photo")

    def test_oversized_photo_is_rejected(self):
        self.account.profile_photo = SimpleUploadedFile(
            "big.png", b"0" * (2 * 1024 * 1024 + 1), content_type="image/png"
        )
        self.assertInvalid("profile_photo")

    def test_small_photo_with_allowed_extension_passes_validators(self):
        self.account.profile_photo = SimpleUploadedFile("me.jpg", b"0" * 1024, content_type="image/jpeg")
        self.account.full_clean()
