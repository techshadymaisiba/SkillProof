from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.choices import AccountStatus, Role
from accounts.models import Account
from workers.models import WorkerProfile

User = get_user_model()

PASSWORD = "S3cure-Pass-9421"


class AuthTestCase(APITestCase):
    """Shared helpers. The throttle cache is cleared so tests don't affect each other."""

    def setUp(self):
        cache.clear()
        self.register_url = reverse("auth-register")
        self.login_url = reverse("auth-login")
        self.refresh_url = reverse("auth-refresh")
        self.me_url = reverse("auth-me")

    def register(self, role=Role.CUSTOMER, username="amina", email="amina@example.com", **extra):
        payload = {"username": username, "email": email, "password": PASSWORD, "role": role}
        payload.update(extra)
        return self.client.post(self.register_url, payload, format="json")

    def create_user(self, username="amina", role=Role.CUSTOMER):
        user = User.objects.create_user(username, f"{username}@example.com", PASSWORD)
        user.account.role = role
        user.account.save()
        return user

    def login(self, username="amina", password=PASSWORD):
        return self.client.post(
            self.login_url, {"username": username, "password": password}, format="json"
        )

    def authenticate(self, access):
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {access}")


class RegistrationTests(AuthTestCase):
    def test_customer_can_register(self):
        response = self.register(Role.CUSTOMER)
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["role"], "customer")
        self.assertEqual(User.objects.get(username="amina").account.role, Role.CUSTOMER)

    def test_worker_can_register(self):
        response = self.register(Role.WORKER, username="juma", email="juma@example.com")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["role"], "worker")
        self.assertEqual(User.objects.get(username="juma").account.role, Role.WORKER)

    def test_admin_cannot_be_created_through_public_registration(self):
        response = self.register(Role.ADMIN, username="sneaky", email="s@example.com")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("role", response.data)
        self.assertFalse(User.objects.filter(username="sneaky").exists())

    def test_staff_and_superuser_flags_are_ignored(self):
        response = self.register(is_staff=True, is_superuser=True, is_active=False)
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        user = User.objects.get(username="amina")
        self.assertFalse(user.is_staff)
        self.assertFalse(user.is_superuser)
        self.assertTrue(user.is_active)
        self.assertEqual(user.account.role, Role.CUSTOMER)

    def test_role_is_required(self):
        response = self.client.post(
            self.register_url,
            {"username": "amina", "email": "amina@example.com", "password": PASSWORD},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("role", response.data)

    def test_password_is_hashed_and_never_returned(self):
        response = self.register()
        self.assertNotIn("password", response.data)
        self.assertNotIn(PASSWORD, response.content.decode())
        user = User.objects.get(username="amina")
        self.assertNotEqual(user.password, PASSWORD)
        self.assertTrue(user.check_password(PASSWORD))

    def test_weak_password_is_rejected(self):
        response = self.register(password="12345678")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("password", response.data)
        self.assertFalse(User.objects.filter(username="amina").exists())

    def test_password_similar_to_username_is_rejected(self):
        response = self.register(username="amina_k", password="amina_k1234")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_duplicate_username_is_rejected(self):
        self.register()
        response = self.register(email="other@example.com")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("username", response.data)

    def test_duplicate_email_is_rejected_case_insensitively(self):
        self.register()
        response = self.register(username="other", email="AMINA@example.com")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("email", response.data)

    def test_email_is_required(self):
        response = self.register(email="")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("email", response.data)

    def test_registering_does_not_log_in_or_return_tokens(self):
        response = self.register()
        self.assertNotIn("access", response.data)
        self.assertNotIn("refresh", response.data)


class LoginTests(AuthTestCase):
    def test_valid_credentials_return_tokens(self):
        self.create_user()
        response = self.login()
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn("access", response.data)
        self.assertIn("refresh", response.data)

    def test_wrong_password_fails(self):
        self.create_user()
        response = self.login(password="wrong-password")
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertNotIn("access", response.data)

    def test_unknown_user_fails(self):
        response = self.login(username="nobody")
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_login_works_after_registration(self):
        self.register(Role.WORKER)
        self.assertEqual(self.login().status_code, status.HTTP_200_OK)

    def test_repeated_failed_logins_are_throttled(self):
        self.create_user()
        codes = [self.login(password="wrong").status_code for _ in range(12)]
        self.assertEqual(codes[0], status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(codes[-1], status.HTTP_429_TOO_MANY_REQUESTS)


class TokenRefreshTests(AuthTestCase):
    def test_refresh_token_returns_a_working_access_token(self):
        self.create_user()
        tokens = self.login().data
        response = self.client.post(self.refresh_url, {"refresh": tokens["refresh"]}, format="json")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.authenticate(response.data["access"])
        self.assertEqual(self.client.get(self.me_url).status_code, status.HTTP_200_OK)

    def test_invalid_refresh_token_is_rejected(self):
        response = self.client.post(self.refresh_url, {"refresh": "not-a-token"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_access_token_cannot_be_used_as_refresh_token(self):
        self.create_user()
        access = self.login().data["access"]
        response = self.client.post(self.refresh_url, {"refresh": access}, format="json")
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_suspended_account_cannot_refresh(self):
        user = self.create_user()
        refresh = self.login().data["refresh"]
        user.account.account_status = AccountStatus.SUSPENDED
        user.account.save()
        response = self.client.post(self.refresh_url, {"refresh": refresh}, format="json")
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)


class CurrentUserTests(AuthTestCase):
    def test_authenticated_user_can_read_their_account(self):
        self.create_user()
        self.authenticate(self.login().data["access"])
        response = self.client.get(self.me_url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["username"], "amina")
        self.assertEqual(response.data["email"], "amina@example.com")
        self.assertEqual(response.data["account_status"], "active")
        self.assertIn("date_joined", response.data)

    def test_unauthenticated_user_is_rejected(self):
        response = self.client.get(self.me_url)
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_invalid_token_is_rejected(self):
        self.authenticate("garbage.token.value")
        self.assertEqual(self.client.get(self.me_url).status_code, status.HTTP_401_UNAUTHORIZED)

    def test_response_never_contains_credentials(self):
        self.create_user()
        self.authenticate(self.login().data["access"])
        response = self.client.get(self.me_url)
        for forbidden in ("password", "is_staff", "is_superuser"):
            self.assertNotIn(forbidden, response.data)
        self.assertNotIn(PASSWORD, response.content.decode())

    def test_me_is_read_only(self):
        self.create_user()
        self.authenticate(self.login().data["access"])
        response = self.client.patch(self.me_url, {"role": "admin"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_405_METHOD_NOT_ALLOWED)
        self.assertEqual(Account.objects.get(user__username="amina").role, Role.CUSTOMER)


class RoleTests(AuthTestCase):
    def test_worker_receives_worker_role_end_to_end(self):
        self.register(Role.WORKER, username="juma", email="juma@example.com")
        self.authenticate(self.login("juma").data["access"])
        self.assertEqual(self.client.get(self.me_url).data["role"], "worker")

    def test_customer_receives_customer_role_end_to_end(self):
        self.register(Role.CUSTOMER)
        self.authenticate(self.login().data["access"])
        self.assertEqual(self.client.get(self.me_url).data["role"], "customer")

    def test_admin_role_is_returned_for_administrators(self):
        self.create_user("boss", role=Role.ADMIN)
        self.authenticate(self.login("boss").data["access"])
        self.assertEqual(self.client.get(self.me_url).data["role"], "admin")


class AccountStatusApiTests(AuthTestCase):
    def set_status(self, user, account_status):
        user.account.account_status = account_status
        user.account.save()

    def test_active_account_can_authenticate(self):
        self.create_user()
        self.authenticate(self.login().data["access"])
        self.assertEqual(self.client.get(self.me_url).status_code, status.HTTP_200_OK)

    def test_suspended_account_cannot_log_in(self):
        user = self.create_user()
        self.set_status(user, AccountStatus.SUSPENDED)
        response = self.login()
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertNotIn("access", response.data)

    def test_deactivated_account_cannot_log_in(self):
        user = self.create_user()
        self.set_status(user, AccountStatus.DEACTIVATED)
        self.assertEqual(self.login().status_code, status.HTTP_401_UNAUTHORIZED)

    def test_existing_token_stops_working_when_account_is_suspended(self):
        user = self.create_user()
        self.authenticate(self.login().data["access"])
        self.assertEqual(self.client.get(self.me_url).status_code, status.HTTP_200_OK)
        self.set_status(user, AccountStatus.SUSPENDED)
        self.assertEqual(self.client.get(self.me_url).status_code, status.HTTP_401_UNAUTHORIZED)

    def test_reactivated_account_can_log_in_again(self):
        user = self.create_user()
        self.set_status(user, AccountStatus.SUSPENDED)
        self.set_status(user, AccountStatus.ACTIVE)
        self.assertEqual(self.login().status_code, status.HTTP_200_OK)

    def test_permission_blocks_inactive_account_even_if_user_flag_disagrees(self):
        """Defence in depth: bypass Account.save() so User.is_active stays True."""
        self.create_user()
        self.authenticate(self.login().data["access"])
        Account.objects.filter(user__username="amina").update(
            account_status=AccountStatus.SUSPENDED
        )
        self.assertTrue(User.objects.get(username="amina").is_active)
        response = self.client.get(self.me_url)
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)


class WorkerRelationshipTests(AuthTestCase):
    def test_registered_worker_can_have_a_worker_profile(self):
        self.register(Role.WORKER, username="juma", email="juma@example.com")
        user = User.objects.get(username="juma")
        profile = WorkerProfile(user=user, professional_name="Juma Fundi")
        profile.full_clean()
        profile.save()
        self.assertEqual(user.worker_profile, profile)

    def test_registered_customer_does_not_receive_a_worker_profile(self):
        self.register(Role.CUSTOMER)
        user = User.objects.get(username="amina")
        self.assertFalse(hasattr(user, "worker_profile"))
        self.assertEqual(WorkerProfile.objects.count(), 0)

    def test_registered_worker_does_not_get_an_empty_profile_automatically(self):
        self.register(Role.WORKER, username="juma", email="juma@example.com")
        self.assertEqual(WorkerProfile.objects.count(), 0)

    def test_customer_cannot_be_given_a_worker_profile(self):
        from django.core.exceptions import ValidationError

        self.register(Role.CUSTOMER)
        user = User.objects.get(username="amina")
        with self.assertRaises(ValidationError):
            WorkerProfile(user=user, professional_name="Nope").full_clean()


class ProtectedByDefaultTests(AuthTestCase):
    def test_public_endpoints_stay_public(self):
        self.assertEqual(self.client.get("/api/health/").status_code, status.HTTP_200_OK)

    def test_health_ignores_a_bad_token(self):
        self.authenticate("garbage.token.value")
        self.assertEqual(self.client.get("/api/health/").status_code, status.HTTP_200_OK)
