"""The public worker directory: who may be listed, and how search, filters and sorting work."""

from django.db.models import Exists, F, OuterRef, Q

from accounts.choices import AccountStatus, Role
from reviews.stats import with_ratings

from .models import WorkerProfile, WorkerSkill

SORTS = {
    # Highest rated first. Unreviewed workers come last (never ranked as if they had a rating),
    # more reviews wins a tie, then the newer profile.
    "rating": [F("rating_average").desc(nulls_last=True), "-rating_count", "-created_at", "-id"],
    "newest": ["-created_at", "-id"],
}
DEFAULT_SORT = "newest"
MAX_TERMS = 6
MAX_TERM_LENGTH = 60


class DirectoryQueryError(ValueError):
    """A filter value that cannot be understood (reported to the caller as 400)."""


def listed_workers():
    """Only workers with an active account appear. Nothing else is selected from the account."""
    return with_ratings(
        WorkerProfile.objects.select_related("user__account")
        .prefetch_related("worker_skills__skill__category")
        .filter(
            user__account__role=Role.WORKER,
            user__account__account_status=AccountStatus.ACTIVE,
        )
    )


def _text_matches(term):
    skill_match = WorkerSkill.objects.filter(worker=OuterRef("pk")).filter(
        Q(skill__name__icontains=term) | Q(skill__category__name__icontains=term)
    )
    return (
        Q(professional_name__icontains=term)
        | Q(headline__icontains=term)
        | Exists(skill_match)
    )


def apply_filters(queryset, params):
    """params: a QueryDict-like mapping. Unknown keys are ignored; bad values raise."""
    text = (params.get("q") or "").strip()
    if text:
        # Every word must match somewhere (name, profession headline, skill or trade).
        for term in text.split()[:MAX_TERMS]:
            queryset = queryset.filter(_text_matches(term[:MAX_TERM_LENGTH]))

    location = (params.get("location") or "").strip()
    if location:
        queryset = queryset.filter(user__account__location__icontains=location[:100])

    availability = (params.get("availability") or "").strip()
    if availability:
        if availability not in WorkerProfile.AvailabilityStatus.values:
            raise DirectoryQueryError("Choose available, busy or unavailable.")
        queryset = queryset.filter(availability_status=availability)

    skill = (params.get("skill") or "").strip()
    if skill:
        if not skill.isdigit():
            raise DirectoryQueryError("Skill must be a skill id.")
        queryset = queryset.filter(
            Exists(WorkerSkill.objects.filter(worker=OuterRef("pk"), skill_id=int(skill)))
        )

    category = (params.get("category") or "").strip()
    if category:
        if not category.isdigit():
            raise DirectoryQueryError("Category must be a category id.")
        queryset = queryset.filter(
            Exists(WorkerSkill.objects.filter(worker=OuterRef("pk"), skill__category_id=int(category)))
        )
    return queryset


def apply_sort(queryset, params):
    key = (params.get("sort") or DEFAULT_SORT).strip()
    if key not in SORTS:
        raise DirectoryQueryError("Sort by rating or newest.")
    return queryset.order_by(*SORTS[key])
