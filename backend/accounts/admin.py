from django.contrib import admin
from django.contrib.auth import get_user_model
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin

from .models import Account

User = get_user_model()


class AccountInline(admin.StackedInline):
    model = Account
    can_delete = False
    extra = 0
    fields = ("role", "account_status", "phone_number", "location", "profile_photo")
    verbose_name_plural = "Account"


admin.site.unregister(User)


@admin.register(User)
class UserAdmin(BaseUserAdmin):
    inlines = [AccountInline]
    list_display = (
        "username",
        "email",
        "role",
        "account_status",
        "is_staff",
        "date_joined",
    )
    list_filter = (
        "account__role",
        "account__account_status",
        "is_staff",
        "is_superuser",
    )
    search_fields = (
        "username",
        "email",
        "first_name",
        "last_name",
        "account__phone_number",
        "account__location",
    )
    list_select_related = ("account",)

    # Account.account_status controls is_active; editing it here would let the
    # two disagree, so it is display-only.
    def get_readonly_fields(self, request, obj=None):
        return (*super().get_readonly_fields(request, obj), "is_active")

    # The Account is created automatically with the user, so the inline is only
    # offered once the user exists (otherwise it would create a duplicate).
    def get_inline_instances(self, request, obj=None):
        if obj is None:
            return []
        return super().get_inline_instances(request, obj)

    @admin.display(description="Role", ordering="account__role")
    def role(self, obj):
        return obj.account.get_role_display()

    @admin.display(description="Status", ordering="account__account_status")
    def account_status(self, obj):
        return obj.account.get_account_status_display()


@admin.register(Account)
class AccountAdmin(admin.ModelAdmin):
    list_display = (
        "username",
        "email",
        "role",
        "account_status",
        "location",
        "date_joined",
        "created_at",
    )
    list_filter = ("role", "account_status", "created_at")
    search_fields = (
        "user__username",
        "user__email",
        "phone_number",
        "location",
    )
    list_select_related = ("user",)
    readonly_fields = ("user", "created_at", "updated_at")
    fieldsets = (
        (None, {"fields": ("user", "role", "account_status")}),
        ("Contact", {"fields": ("phone_number", "location", "profile_photo")}),
        ("Record", {"fields": ("created_at", "updated_at")}),
    )

    # Accounts are created automatically with each user.
    def has_add_permission(self, request):
        return False

    @admin.display(description="Username", ordering="user__username")
    def username(self, obj):
        return obj.user.username

    @admin.display(description="Email", ordering="user__email")
    def email(self, obj):
        return obj.user.email

    @admin.display(description="Date joined", ordering="user__date_joined")
    def date_joined(self, obj):
        return obj.user.date_joined
