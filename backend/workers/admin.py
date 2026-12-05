from django.contrib import admin

from .models import WorkerProfile, WorkerSkill


class WorkerSkillInline(admin.TabularInline):
    model = WorkerSkill
    extra = 0
    fields = ("skill", "experience_years", "proficiency_level")
    autocomplete_fields = ("skill",)


@admin.register(WorkerProfile)
class WorkerProfileAdmin(admin.ModelAdmin):
    inlines = [WorkerSkillInline]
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


@admin.register(WorkerSkill)
class WorkerSkillAdmin(admin.ModelAdmin):
    list_display = ("worker", "skill", "category", "experience_years", "proficiency_level", "created_at")
    list_filter = ("skill__category", "proficiency_level")
    search_fields = ("worker__professional_name", "skill__name", "skill__category__name")
    list_select_related = ("worker", "skill__category")
    autocomplete_fields = ("worker", "skill")
    readonly_fields = ("created_at",)

    @admin.display(description="Category", ordering="skill__category__name")
    def category(self, obj):
        return obj.skill.category
