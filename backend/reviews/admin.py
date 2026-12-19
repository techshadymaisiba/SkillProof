from django.contrib import admin

from .models import Review


@admin.register(Review)
class ReviewAdmin(admin.ModelAdmin):
    list_display = ("worker", "customer", "rating", "created_at")
    list_filter = ("rating",)
    # Reviews are the customer's words about delivered work: staff can inspect but not rewrite them.
    readonly_fields = ("job_request", "customer", "worker", "rating", "comment", "created_at", "updated_at")

    def has_add_permission(self, request):
        return False
