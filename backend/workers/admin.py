from django.contrib import admin

from .models import WorkerProfile


@admin.register(WorkerProfile)
class WorkerProfileAdmin(admin.ModelAdmin):
    list_display = (
        "professional_name",
        "user",
        "location",
        "years_of_experience",
        "availability_status",
        "created_at",
    )
    list_filter = ("availability_status", "created_at")
    search_fields = (
        "professional_name",
        "user__username",
        "user__email",
        "user__account__location",
        "user__account__phone_number",
    )
    list_select_related = ("user__account",)
    autocomplete_fields = ("user",)
    readonly_fields = ("created_at", "updated_at")
    date_hierarchy = "created_at"
    fieldsets = (
        (None, {"fields": ("user", "professional_name")}),
        ("Professional details", {
            "fields": ("headline", "bio", "years_of_experience", "availability_status"),
        }),
        ("Record", {"fields": ("created_at", "updated_at")}),
    )

    @admin.display(description="Location", ordering="user__account__location")
    def location(self, obj):
        return obj.user.account.location
