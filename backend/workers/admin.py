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
        "location",
        "phone_number",
        "user__username",
        "user__email",
    )
    list_select_related = ("user",)
    autocomplete_fields = ("user",)
    readonly_fields = ("created_at", "updated_at")
    date_hierarchy = "created_at"
    fieldsets = (
        (None, {"fields": ("user", "professional_name", "profile_photo")}),
        ("Professional details", {
            "fields": ("headline", "bio", "years_of_experience", "availability_status"),
        }),
        ("Contact and location", {"fields": ("location", "phone_number")}),
        ("Record", {"fields": ("created_at", "updated_at")}),
    )
