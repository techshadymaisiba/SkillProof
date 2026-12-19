from django.urls import path

from . import views, views_completion

urlpatterns = [
    # Customer
    path("", views.JobCreateView.as_view(), name="job-create"),
    path("my-requests/", views.MyRequestListView.as_view(), name="job-my-requests"),
    path("<int:pk>/cancel/", views.JobCancelView.as_view(), name="job-cancel"),
    path("<int:pk>/responses/", views.JobResponsesView.as_view(), name="job-responses"),
    path(
        "<int:pk>/responses/<int:response_id>/accept/",
        views.JobResponseAcceptView.as_view(),
        name="job-response-accept",
    ),
    path(
        "<int:pk>/responses/<int:response_id>/decline/",
        views.JobResponseDeclineView.as_view(),
        name="job-response-decline",
    ),
    path("<int:pk>/images/", views.JobImageCreateView.as_view(), name="job-images"),
    path("<int:pk>/images/<int:image_id>/", views.JobImageDeleteView.as_view(), name="job-image"),
    # Worker
    path("available/", views.AvailableJobsView.as_view(), name="job-available"),
    path("assigned-to-me/", views.AssignedToMeView.as_view(), name="job-assigned-to-me"),
    path("my-responses/", views.MyResponsesView.as_view(), name="job-my-responses"),
    path("<int:pk>/respond/", views.RespondView.as_view(), name="job-respond"),
    path("responses/<int:pk>/", views.ResponseUpdateView.as_view(), name="job-response-update"),
    path("responses/<int:pk>/withdraw/", views.ResponseWithdrawView.as_view(), name="job-response-withdraw"),
    # Completion: the assigned worker submits; only the owning customer confirms or rejects
    path("<int:pk>/completion/", views_completion.CompletionSubmitView.as_view(), name="job-completion"),
    path("<int:pk>/completion/confirm/", views_completion.CompletionConfirmView.as_view(), name="job-completion-confirm"),
    path("<int:pk>/completion/reject/", views_completion.CompletionRejectView.as_view(), name="job-completion-reject"),
    path(
        "completion-images/<int:pk>/file/",
        views_completion.CompletionImageFileView.as_view(),
        name="job-completion-image-file",
    ),
    # Shared (owner customer or authorised worker)
    path("images/<int:pk>/file/", views.JobImageFileView.as_view(), name="job-image-file"),
    path("<int:pk>/", views.JobDetailView.as_view(), name="job-detail"),
]
