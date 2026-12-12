from django.contrib import admin

from .models import JobRequest, JobRequestImage, JobResponse


class JobRequestImageInline(admin.TabularInline):
    model = JobRequestImage
    extra = 0


@admin.register(JobRequest)
class JobRequestAdmin(admin.ModelAdmin):
    list_display = ("title", "customer", "request_type", "status", "skill", "assigned_worker", "created_at")
    list_filter = ("request_type", "status")
    search_fields = ("title", "customer__username")
    inlines = [JobRequestImageInline]


@admin.register(JobResponse)
class JobResponseAdmin(admin.ModelAdmin):
    list_display = ("job_request", "worker", "status", "proposed_price", "created_at")
    list_filter = ("status",)
