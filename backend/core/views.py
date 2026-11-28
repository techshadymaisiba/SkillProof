from rest_framework.decorators import api_view
from rest_framework.response import Response


@api_view(["GET"])
def health(request):
    """Tiny status endpoint so the frontend can confirm the backend is up."""
    return Response({"status": "ok", "service": "skillproof-backend"})
