from rest_framework.permissions import BasePermission

from .choices import Role
from .models import Account


class IsActiveAccount(BasePermission):
    """
    Allow only users whose Account is in good standing.

    Defence in depth: account_status already drives User.is_active, which the
    JWT library checks. This catches any case where the two ever disagree.
    """

    message = "This account is not active."

    def has_permission(self, request, view):
        user = request.user
        if not (user and user.is_authenticated):
            return False
        account = Account.objects.filter(user=user).only("account_status").first()
        return account is not None and account.is_active_account


class IsWorker(BasePermission):
    """Allow only accounts whose role is WORKER (customers and admins are refused)."""

    message = "Only worker accounts can manage a professional profile."

    def has_permission(self, request, view):
        user = request.user
        if not (user and user.is_authenticated):
            return False
        account = Account.objects.filter(user=user).only("role").first()
        return account is not None and account.role == Role.WORKER


class IsCustomer(BasePermission):
    """Allow only accounts whose role is CUSTOMER."""

    message = "Only customer accounts can create and manage job requests."

    def has_permission(self, request, view):
        user = request.user
        if not (user and user.is_authenticated):
            return False
        account = Account.objects.filter(user=user).only("role").first()
        return account is not None and account.role == Role.CUSTOMER
