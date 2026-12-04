from django.urls import path

from . import views

urlpatterns = [
    path("me/", views.MyWorkerProfileView.as_view(), name="worker-profile-me"),
    path("<int:pk>/", views.PublicWorkerProfileView.as_view(), name="worker-profile-public"),
]
