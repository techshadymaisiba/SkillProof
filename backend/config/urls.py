from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import include, path

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/", include("core.urls")),
    path("api/auth/", include("accounts.urls")),
    path("api/skills/", include("skills.urls")),
    path("api/workers/", include("workers.urls")),
    path("api/", include("portfolio.urls")),
    path("api/jobs/", include("jobs.urls")),
    path("api/", include("reviews.urls")),
]

# Serve uploaded media (e.g. profile photos) from the dev server only.
if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
