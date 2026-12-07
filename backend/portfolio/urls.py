from django.urls import path

from . import views

urlpatterns = [
    # The signed-in worker's own portfolio
    path("workers/me/portfolio/", views.MyProjectListCreateView.as_view(), name="my-projects"),
    path("workers/me/portfolio/<int:pk>/", views.MyProjectDetailView.as_view(), name="my-project"),
    path(
        "workers/me/portfolio/<int:project_pk>/images/",
        views.MyProjectImageCreateView.as_view(),
        name="my-project-images",
    ),
    path(
        "workers/me/portfolio/<int:project_pk>/images/<int:pk>/",
        views.MyProjectImageDetailView.as_view(),
        name="my-project-image",
    ),
    # Public, read-only
    path("workers/<int:worker_id>/portfolio/", views.PublicWorkerPortfolioView.as_view(), name="worker-portfolio"),
    path("portfolio/<int:pk>/", views.PublicProjectView.as_view(), name="public-project"),
    path("portfolio/images/<int:pk>/", views.ProjectImageFileView.as_view(), name="portfolio-image-file"),
]
