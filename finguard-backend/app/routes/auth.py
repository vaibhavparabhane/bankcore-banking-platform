"""
FinGuard Authentication Routes (/auth).
Pure route mapping to controllers. All endpoints use def (sync) for non-blocking worker thread execution.
"""

from typing import Optional
from fastapi import APIRouter, Depends, Request, status
from fastapi.security import HTTPAuthorizationCredentials

from app.authorization.dependencies import bearer_scheme
from app.controllers import auth_controller
from app.schemas.auth_schemas import (
    LoginRequest,
    LogoutRequest,
    MessageResponse,
    RefreshRequest,
    RefreshTokenResponse,
    TokenResponse,
)

router = APIRouter(prefix="/auth", tags=["Authentication"])


@router.post(
    "/login",
    response_model=TokenResponse,
    status_code=status.HTTP_200_OK,
    summary="User Login",
    description="Authenticate with email and password. Returns an access token (15 min) and refresh token (7 days). Locks account for 15 min after 5 failed attempts.",
)
def login(request: Request, body: LoginRequest) -> TokenResponse:
    """Execute user login."""
    client_ip = request.client.host if request.client else None
    return auth_controller.handle_login(body, client_ip=client_ip)


@router.post(
    "/refresh",
    response_model=RefreshTokenResponse,
    status_code=status.HTTP_200_OK,
    summary="Refresh Access Token",
    description="Exchange a valid, unrevoked refresh token for a newly minted access token without re-login.",
)
def refresh(body: RefreshRequest) -> RefreshTokenResponse:
    """Execute access token refresh."""
    return auth_controller.handle_refresh(body)


@router.post(
    "/logout",
    response_model=MessageResponse,
    status_code=status.HTTP_200_OK,
    summary="User Logout",
    description="Revokes the provided refresh token and invalidates the session.",
)
def logout(
    body: LogoutRequest,
    auth: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
) -> MessageResponse:
    """Execute user logout."""
    current_user_id = None
    if auth and auth.credentials:
        try:
            from app.utils.jwt_utils import decode_token
            payload = decode_token(auth.credentials)
            current_user_id = int(payload.get("sub"))
        except Exception:
            pass
    return auth_controller.handle_logout(body, current_user_id)
