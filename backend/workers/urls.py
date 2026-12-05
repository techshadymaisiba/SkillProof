from django.urls import path

from . import views

urlpatterns = [
    path("me/", views.MyWorkerProfileView.as_view(), name="worker-profile-me"),
    path("me/skills/", views.MyWorkerSkillListCreateView.as_view(), name="worker-skills"),
    path("me/skills/<int:pk>/", views.MyWorkerSkillDetailView.as_view(), name="worker-skill-detail"),
    path("<int:pk>/", views.PublicWorkerProfileView.as_view(), name="worker-profile-public"),
]
