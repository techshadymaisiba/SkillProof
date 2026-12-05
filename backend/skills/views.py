from rest_framework import generics
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import AllowAny

from .models import Skill, SkillCategory
from .serializers import CategorySerializer, SkillSerializer


class PublicCatalogueMixin:
    """Anyone may browse the catalogue. Read-only, and a stale token must not break it."""

    authentication_classes = []
    permission_classes = [AllowAny]
    pagination_class = None  # the catalogue is small


class CategoryListView(PublicCatalogueMixin, generics.ListAPIView):
    queryset = SkillCategory.objects.all()
    serializer_class = CategorySerializer


class SkillListView(PublicCatalogueMixin, generics.ListAPIView):
    """
    All skills, or only one category's with ?category=<id>.
    A non-numeric value is read as a category slug, so ?category=plumbing works too.
    """

    serializer_class = SkillSerializer

    def get_queryset(self):
        queryset = Skill.objects.select_related("category")
        category = self.request.query_params.get("category")
        if category in (None, ""):
            return queryset
        if category.isdigit():
            return queryset.filter(category_id=int(category))
        if category.replace("-", "").replace("_", "").isalnum():
            return queryset.filter(category__slug=category)
        raise ValidationError({"category": ["Enter a category id or slug."]})
