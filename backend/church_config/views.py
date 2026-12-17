from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer
from rest_framework_simplejwt.views import TokenObtainPairView
from django.contrib.auth.models import User
from django.contrib.auth import authenticate
from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from django.db import transaction
from members.models import InvitationCode


class RoleTokenObtainPairSerializer(TokenObtainPairSerializer):
    @classmethod
    def get_token(cls, user):
        token = super().get_token(user)
        token['is_staff'] = user.is_staff
        return token


class RoleTokenObtainPairView(TokenObtainPairView):
    serializer_class = RoleTokenObtainPairSerializer


@api_view(['POST'])
@permission_classes([AllowAny])
def register_user(request):
    """
    Register a new user account with invitation code.

    Required fields:
    - username: Unique username
    - email: Valid email address
    - password: Password for the account
    - password_confirm: Confirmation of password
    - invitation_code: Valid invitation code

    Optional fields:
    - first_name: User's first name
    - last_name: User's last name
    """
    data = request.data

    # Required fields validation
    required_fields = ['username', 'email', 'password', 'password_confirm', 'invitation_code']
    for field in required_fields:
        if not data.get(field):
            return Response(
                {'error': f'{field} is required'},
                status=status.HTTP_400_BAD_REQUEST
            )

    username = data['username'].strip()
    email = data['email'].strip().lower()
    password = data['password']
    password_confirm = data['password_confirm']
    invitation_code = data['invitation_code'].strip()
    first_name = data.get('first_name', '').strip()
    last_name = data.get('last_name', '').strip()

    # Validate invitation code FIRST
    try:
        code_obj = InvitationCode.objects.get(code=invitation_code)
    except InvitationCode.DoesNotExist:
        return Response(
            {'error': 'Invalid invitation code'},
            status=status.HTTP_400_BAD_REQUEST
        )

    # Check if code is valid
    if not code_obj.is_valid():
        return Response(
            {'error': 'Invitation code has expired or already been used'},
            status=status.HTTP_400_BAD_REQUEST
        )

    # If code is restricted to an email, verify it matches
    if code_obj.email and code_obj.email.lower() != email:
        return Response(
            {'error': f'This invitation code is only valid for {code_obj.email}'},
            status=status.HTTP_400_BAD_REQUEST
        )

    # Validate email format
    try:
        validate_email(email)
    except ValidationError:
        return Response(
            {'error': 'Invalid email format'},
            status=status.HTTP_400_BAD_REQUEST
        )

    # Check password confirmation
    if password != password_confirm:
        return Response(
            {'error': 'Passwords do not match'},
            status=status.HTTP_400_BAD_REQUEST
        )

    # Check password strength (basic)
    if len(password) < 8:
        return Response(
            {'error': 'Password must be at least 8 characters long'},
            status=status.HTTP_400_BAD_REQUEST
        )

    # Check if username already exists
    if User.objects.filter(username=username).exists():
        return Response(
            {'error': 'Username already exists'},
            status=status.HTTP_400_BAD_REQUEST
        )

    # Check if email already exists
    if User.objects.filter(email=email).exists():
        return Response(
            {'error': 'Email already registered'},
            status=status.HTTP_400_BAD_REQUEST
        )

    try:
        with transaction.atomic():
            code_obj = InvitationCode.objects.select_for_update().get(pk=code_obj.pk)
            if not code_obj.is_valid():
                return Response(
                    {'error': 'Invitation code has expired or already been used'},
                    status=status.HTTP_400_BAD_REQUEST
                )
            if code_obj.email and code_obj.email.lower() != email:
                return Response(
                    {'error': f'This invitation code is only valid for {code_obj.email}'},
                    status=status.HTTP_400_BAD_REQUEST
                )

            user = User.objects.create_user(
                username=username,
                email=email,
                password=password,
                first_name=first_name,
                last_name=last_name,
                is_active=True,
                is_staff=code_obj.role == InvitationCode.Role.ADMIN,
            )
            code_obj.mark_used(user)

            refresh = RoleTokenObtainPairSerializer.get_token(user)
            access_token = str(refresh.access_token)
            refresh_token = str(refresh)

        return Response({
            'message': 'User registered successfully',
            'user': {
                'id': user.id,
                'username': user.username,
                'email': user.email,
                'first_name': user.first_name,
                'last_name': user.last_name,
            },
            'tokens': {
                'access': access_token,
                'refresh': refresh_token,
            }
        }, status=status.HTTP_201_CREATED)

    except Exception as e:
        return Response(
            {'error': f'Registration failed: {str(e)}'},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR
        )


@api_view(['POST'])
@permission_classes([AllowAny])
def login_user(request):
    """
    Authenticate user and return JWT tokens.

    Required fields:
    - username: Username or email
    - password: User's password
    """
    data = request.data

    username = data.get('username', '').strip()
    password = data.get('password', '')

    if not username or not password:
        return Response(
            {'error': 'Username and password are required'},
            status=status.HTTP_400_BAD_REQUEST
        )

    # Try to authenticate with username first, then email
    user = None

    # Check if input looks like an email
    if '@' in username:
        try:
            user_obj = User.objects.get(email=username.lower())
            user = authenticate(username=user_obj.username, password=password)
        except User.DoesNotExist:
            pass
    else:
        user = authenticate(username=username, password=password)

    if user is None:
        return Response(
            {'error': 'Invalid credentials'},
            status=status.HTTP_401_UNAUTHORIZED
        )

    if not user.is_active:
        return Response(
            {'error': 'Account is disabled'},
            status=status.HTTP_401_UNAUTHORIZED
        )

    # Generate JWT tokens
    refresh = RoleTokenObtainPairSerializer.get_token(user)
    access_token = str(refresh.access_token)
    refresh_token = str(refresh)

    return Response({
        'message': 'Login successful',
        'user': {
            'id': user.id,
            'username': user.username,
            'email': user.email,
            'first_name': user.first_name,
            'last_name': user.last_name,
        },
        'tokens': {
            'access': access_token,
            'refresh': refresh_token,
        }
    }, status=status.HTTP_200_OK)