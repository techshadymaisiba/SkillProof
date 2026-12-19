from django.urls import path

from . import views

urlpatterns = [
    path("jobs/<int:pk>/review/", views.JobReviewView.as_view(), name="job-review"),
    path("workers/<int:pk>/reviews/", views.WorkerReviewListView.as_view(), name="worker-reviews"),
]
