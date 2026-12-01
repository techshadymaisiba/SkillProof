from rest_framework import generics
from rest_framework.permissions import AllowAny
from rest_framework.throttling import ScopedRateThrottle
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

from .serializers import CurrentUserSerializer, RegistrationSerializer


class RegisterView(generics.CreateAPIView):
    """Public registration as a worker or customer. Administrators are never created here."""

    serializer_class = RegistrationSerializer
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth_register"


class LoginView(TokenObtainPairView):
    """Exchange username and password for an access and a refresh token."""

    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth_login"


class RefreshView(TokenRefreshView):
    """Exchange a refresh token for a new access token."""

    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth_refresh"


class CurrentUserView(generics.RetrieveAPIView):
    """Basic account information for the authenticated user."""

    serializer_class = CurrentUserSerializer

    def get_object(self):
        return self.request.user
