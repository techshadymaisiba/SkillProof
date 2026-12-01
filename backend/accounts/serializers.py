from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError as DjangoValidationError
from django.contrib.auth.password_validation import validate_password
from rest_framework import serializers

from .choices import SELF_REGISTRATION_ROLES
from .services import register_user

User = get_user_model()


class CurrentUserSerializer(serializers.ModelSerializer):
    """Basic, read-only account information. Never includes credentials."""

    role = serializers.CharField(source="account.role", read_only=True)
    account_status = serializers.CharField(source="account.account_status", read_only=True)
    phone_number = serializers.CharField(source="account.phone_number", read_only=True)
    location = serializers.CharField(source="account.location", read_only=True)
    profile_photo = serializers.ImageField(source="account.profile_photo", read_only=True)

    class Meta:
        model = User
        fields = [
            "id",
            "username",
            "email",
            "role",
            "account_status",
            "phone_number",
            "location",
            "profile_photo",
            "date_joined",
        ]
        read_only_fields = fields


class RegistrationSerializer(serializers.ModelSerializer):
    role = serializers.ChoiceField(
        choices=[(role.value, role.label) for role in SELF_REGISTRATION_ROLES]
    )
    password = serializers.CharField(
        write_only=True, style={"input_type": "password"}, trim_whitespace=False
    )

    class Meta:
        model = User
        fields = ["username", "email", "password", "role"]
        extra_kwargs = {"email": {"required": True, "allow_blank": False}}

    def validate_email(self, value):
        if User.objects.filter(email__iexact=value).exists():
            raise serializers.ValidationError("A user with this email already exists.")
        return value

    def validate(self, attrs):
        # Run Django's configured password validators, including the check that
        # the password is not too similar to the username or email.
        candidate = User(username=attrs.get("username"), email=attrs.get("email"))
        try:
            validate_password(attrs["password"], user=candidate)
        except DjangoValidationError as exc:
            raise serializers.ValidationError({"password": list(exc.messages)})
        return attrs

    def create(self, validated_data):
        return register_user(**validated_data)

    def to_representation(self, instance):
        return CurrentUserSerializer(instance, context=self.context).data
