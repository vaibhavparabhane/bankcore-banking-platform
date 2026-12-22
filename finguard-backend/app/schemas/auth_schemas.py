"""
Pydantic Request and Response Schemas for Authentication.
"""

from typing import Optional
import email_validator
from pydantic import BaseModel, ConfigDict, EmailStr, Field

# Enable test environment domains (.test, .local) for development and demo users
email_validator.TEST_ENVIRONMENT = True


class LoginRequest(BaseModel):
    """Schema for user login credentials."""
    model_config = ConfigDict(extra="forbid")

    email: EmailStr = Field(..., description="User email address")
    password: str = Field(..., min_length=8, description="User plaintext password (min 8 characters)")


class TokenResponse(BaseModel):
    """Schema returned upon successful authentication."""
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in: int = Field(default=900, description="Access token expiration in seconds (15 min)")


class RefreshRequest(BaseModel):
    """Schema for token refresh request."""
    model_config = ConfigDict(extra="forbid")

    refresh_token: str = Field(..., description="Valid JWT refresh token")


class RefreshTokenResponse(BaseModel):
    """Schema returned upon token refresh."""
    access_token: str
    token_type: str = "bearer"
    expires_in: int = Field(default=900, description="Access token expiration in seconds (15 min)")


class LogoutRequest(BaseModel):
    """Schema for user logout."""
    model_config = ConfigDict(extra="forbid")

    refresh_token: Optional[str] = Field(default=None, description="Optional refresh token to revoke")


class MessageResponse(BaseModel):
    """Generic message response."""
    message: str
