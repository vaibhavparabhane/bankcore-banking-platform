"""
FinGuard Authentication Controller.
Coordinates request/response lifecycle for authentication endpoints.
"""

from typing import Optional
from app.schemas.auth_schemas import (
    LoginRequest,
    LogoutRequest,
    MessageResponse,
    RefreshRequest,
    RefreshTokenResponse,
    TokenResponse,
)
from app.services.auth_service import authenticate_user, logout_user, refresh_access_token


def handle_login(payload: LoginRequest, client_ip: Optional[str] = None) -> TokenResponse:
    """Handle user login request."""
    return authenticate_user(
        email=payload.email,
        password=payload.password,
        ip_address=client_ip,
    )


def handle_refresh(payload: RefreshRequest) -> RefreshTokenResponse:
    """Handle token refresh request."""
    return refresh_access_token(payload.refresh_token)


def handle_logout(
    payload: LogoutRequest,
    current_user_id: Optional[int] = None,
) -> MessageResponse:
    """Handle user logout and refresh token revocation."""
    logout_user(payload.refresh_token, current_user_id)
    return MessageResponse(message="Successfully logged out and revoked refresh token")
