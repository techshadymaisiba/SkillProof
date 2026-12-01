from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response


@api_view(["GET"])
@authentication_classes([])
@permission_classes([AllowAny])
def health(request):
    """Public status endpoint so the frontend can confirm the backend is up."""
    return Response({"status": "ok", "service": "skillproof-backend"})
