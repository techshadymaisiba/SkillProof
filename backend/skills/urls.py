from django.urls import path

from . import views

urlpatterns = [
    path("categories/", views.CategoryListView.as_view(), name="skill-categories"),
    path("", views.SkillListView.as_view(), name="skills"),
]
