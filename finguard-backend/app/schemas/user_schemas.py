"""
Pydantic Schemas for FinGuard User Management.
Strict schema definitions, field validation, and data formatting.
"""

from datetime import datetime
from typing import List, Optional
import email_validator
from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.config.constants import (
    DEFAULT_USER_LIMIT,
    MAX_USER_LIMIT,
    STAFF_ASSIGNABLE_ROLES,
    USER_ROLES,
    USER_SORT_DIRECTIONS,
    USER_SORT_FIELDS,
    USER_STATUS_FILTERS,
)

# Enable test environment domains (.test, .local) for development and demo users
email_validator.TEST_ENVIRONMENT = True


class UserOut(BaseModel):
    """Public representation of user profile (used for /users/me and general user out)."""
    model_config = ConfigDict(from_attributes=True, extra="ignore")

    user_id: int
    name: Optional[str] = None
    email: str
    phone: Optional[str] = None
    city: Optional[str] = None
    address: Optional[str] = None
    role: str
    is_active: bool
    status: Optional[str] = None
    failed_attempts: int = 0
    locked_until: Optional[datetime] = None
    created_at: datetime
    updated_at: Optional[datetime] = None
    customer_number: Optional[str] = None


class UserDetailOut(BaseModel):
    """Detailed user profile representation with audit and customer metadata."""
    model_config = ConfigDict(from_attributes=True, extra="ignore")

    user_id: int
    name: Optional[str] = None
    email: str
    phone: Optional[str] = None
    city: Optional[str] = None
    address: Optional[str] = None
    role: str
    is_active: bool
    status: str
    failed_attempts: int = 0
    locked_until: Optional[datetime] = None
    created_at: datetime
    updated_at: Optional[datetime] = None
    deactivated_at: Optional[datetime] = None
    created_by: Optional[int] = None
    created_by_name: Optional[str] = None
    updated_by: Optional[int] = None
    updated_by_name: Optional[str] = None
    deactivated_by: Optional[int] = None
    deactivated_by_name: Optional[str] = None
    customer_number: Optional[str] = None
    kyc_status: Optional[str] = None
    account_count: int = 0


class UserListItem(BaseModel):
    """Summary item representation for user table listing."""
    model_config = ConfigDict(from_attributes=True, extra="ignore")

    user_id: int
    name: Optional[str] = None
    email: str
    phone: Optional[str] = None
    city: Optional[str] = None
    address: Optional[str] = None
    role: str
    is_active: bool
    status: str
    created_by: Optional[int] = None
    created_by_name: Optional[str] = None
    created_at: datetime
    customer_number: Optional[str] = None


class UserListResponse(BaseModel):
    """Paginated user listing response with total count."""
    total: int
    limit: int
    offset: int
    items: List[UserListItem]


class UserCreate(BaseModel):
    """Admin user creation schema."""
    model_config = ConfigDict(extra="forbid")

    name: str = Field(..., min_length=1, max_length=100, description="Full name of user")
    email: EmailStr = Field(..., description="Unique user email address")
    phone: Optional[str] = Field(None, max_length=30, description="Unique phone number")
    city: Optional[str] = Field(None, max_length=100, description="City of residence")
    address: Optional[str] = Field(None, max_length=255, description="Physical street address")
    role: str = Field(..., description="Role identifier from constants.USER_ROLES")
    password: str = Field(..., min_length=8, description="Password must be at least 8 characters")


class UserUpdate(BaseModel):
    """Admin user update schema. Email and role changes for CUSTOMER/ADMIN are prohibited."""
    model_config = ConfigDict(extra="forbid")

    name: Optional[str] = Field(None, min_length=1, max_length=100)
    phone: Optional[str] = Field(None, max_length=30)
    city: Optional[str] = Field(None, max_length=100)
    address: Optional[str] = Field(None, max_length=255)
    role: Optional[str] = Field(
        None,
        description="Assignable only among STAFF_ASSIGNABLE_ROLES for staff members",
    )


class UserResetPassword(BaseModel):
    """Admin password reset payload."""
    model_config = ConfigDict(extra="forbid")

    password: str = Field(..., min_length=8, description="New password with min 8 characters")


class UserOptionsResponse(BaseModel):
    """Constants options response for frontend forms and filters."""
    roles: List[str] = USER_ROLES
    staff_assignable_roles: List[str] = STAFF_ASSIGNABLE_ROLES
    status_filters: List[str] = USER_STATUS_FILTERS
    sort_fields: List[str] = USER_SORT_FIELDS
    sort_directions: List[str] = USER_SORT_DIRECTIONS
    default_limit: int = DEFAULT_USER_LIMIT
    max_limit: int = MAX_USER_LIMIT


class UserDeleteResponse(BaseModel):
    """Response confirming user status change (deactivation or reactivation)."""
    message: str
    user_id: int
    is_active: bool
