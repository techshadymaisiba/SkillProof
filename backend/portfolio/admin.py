from django.contrib import admin

from .models import PortfolioProject, ProjectImage, ProjectSkill


class ProjectSkillInline(admin.TabularInline):
    model = ProjectSkill
    extra = 0
    autocomplete_fields = ("skill",)


class ProjectImageInline(admin.TabularInline):
    """Photographs can be reviewed and removed here but not uploaded: uploads go through
    the API, which checks and cleans every file."""

    model = ProjectImage
    extra = 0
    fields = ("file_name", "caption", "display_order", "uploaded_at")
    readonly_fields = ("file_name", "caption", "display_order", "uploaded_at")

    def has_add_permission(self, request, obj=None):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    @admin.display(description="File")
    def file_name(self, obj):
        return obj.image.name


@admin.register(PortfolioProject)
class PortfolioProjectAdmin(admin.ModelAdmin):
    list_display = ("title", "worker", "visibility", "completion_date", "photo_count", "created_at")
    list_filter = ("visibility", "completion_date")
    search_fields = ("title", "description", "worker__professional_name", "location")
    list_select_related = ("worker",)
    autocomplete_fields = ("worker",)
    readonly_fields = ("created_at", "updated_at")
    date_hierarchy = "completion_date"
    inlines = [ProjectSkillInline, ProjectImageInline]

    @admin.display(description="Photos")
    def photo_count(self, obj):
        return obj.images.count()
