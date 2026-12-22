"""
FinGuard User Routes (/users).
Strict Role-Based Access Control (RBAC): Admin manages ALL user accounts.
"""

from datetime import datetime
from typing import Any, Dict, Optional
from fastapi import APIRouter, Depends, Query, status

from app.authorization.dependencies import get_current_user, require_role
from app.authorization.permissions import Role
from app.controllers import user_controller
from app.schemas.user_schemas import (
    UserCreate,
    UserDeleteResponse,
    UserDetailOut,
    UserListResponse,
    UserOptionsResponse,
    UserOut,
    UserResetPassword,
    UserUpdate,
)

router = APIRouter(prefix="/users", tags=["Users"])


@router.get(
    "/me",
    response_model=UserOut,
    status_code=status.HTTP_200_OK,
    summary="Get Current User Profile",
    description="Accessible by any authenticated user (CUSTOMER, BANK_OFFICER, ADMIN).",
)
def get_current_user_profile(
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> UserOut:
    """Return profile of authenticated caller."""
    return user_controller.handle_get_me(current_user)


@router.get(
    "/options",
    response_model=UserOptionsResponse,
    status_code=status.HTTP_200_OK,
    summary="Get User Management Options",
    description="Accessible ONLY by ADMIN. Returns allowed roles, status filters, and sort options.",
)
def get_user_options(
    _: Dict[str, Any] = Depends(require_role(Role.ADMIN)),
) -> UserOptionsResponse:
    """Return allowed roles and sort fields from constants module."""
    return user_controller.handle_get_options()


@router.get(
    "",
    response_model=UserListResponse,
    status_code=status.HTTP_200_OK,
    summary="List and Filter Users",
    description="Accessible ONLY by ADMIN role. Provides pagination, filtering, search, and sorting.",
)
def list_users(
    role: Optional[str] = Query(None, description="Filter by role (ADMIN, BANK_OFFICER, CUSTOMER)"),
    status: str = Query("active", description="Filter by status: active, inactive, all (default: active)"),
    city: Optional[str] = Query(None, description="Filter by city"),
    created_from: Optional[datetime] = Query(None, description="Filter created on or after this timestamp"),
    created_to: Optional[datetime] = Query(None, description="Filter created on or before this timestamp"),
    created_by: Optional[int] = Query(None, description="Filter by creator user ID"),
    search: Optional[str] = Query(None, description="Search across name, email, phone, and customer number"),
    sort_by: str = Query("created_at", description="Sort field: name, email, created_at, role"),
    sort_dir: str = Query("desc", description="Sort direction: asc or desc"),
    limit: int = Query(20, ge=1, le=100, description="Page size (1-100, default 20)"),
    offset: int = Query(0, ge=0, description="Pagination offset"),
    _: Dict[str, Any] = Depends(require_role(Role.ADMIN)),
) -> UserListResponse:
    """Return paginated list of users with total count and metadata."""
    return user_controller.handle_list_users(
        role=role,
        status_filter=status,
        city=city,
        created_from=created_from,
        created_to=created_to,
        created_by=created_by,
        search=search,
        sort_by=sort_by,
        sort_dir=sort_dir,
        limit=limit,
        offset=offset,
    )


@router.post(
    "",
    response_model=UserDetailOut,
    status_code=status.HTTP_201_CREATED,
    summary="Create New User",
    description="Accessible ONLY by ADMIN. Creates user across all roles. For CUSTOMER, auto-creates customer profile with customer_number in the same transaction.",
)
def create_new_user(
    body: UserCreate,
    current_user: Dict[str, Any] = Depends(require_role(Role.ADMIN)),
) -> UserDetailOut:
    """Create a new user with designated role and profile details."""
    return user_controller.handle_create_user(body, current_user)


@router.get(
    "/{user_id}",
    response_model=UserDetailOut,
    status_code=status.HTTP_200_OK,
    summary="Get User Detail",
    description="Accessible ONLY by ADMIN. Returns full detail; for a customer also their account count and customer_number.",
)
def get_user_detail(
    user_id: int,
    _: Dict[str, Any] = Depends(require_role(Role.ADMIN)),
) -> UserDetailOut:
    """Return comprehensive user details by ID."""
    return user_controller.handle_get_user_by_id(user_id)


@router.put(
    "/{user_id}",
    response_model=UserDetailOut,
    status_code=status.HTTP_200_OK,
    summary="Update User Account",
    description="Accessible ONLY by ADMIN. Update name, phone, city, address; role only among BANK_OFFICER (staff only). Customer and Admin email/role cannot be changed.",
)
def update_user(
    user_id: int,
    body: UserUpdate,
    current_user: Dict[str, Any] = Depends(require_role(Role.ADMIN)),
) -> UserDetailOut:
    """Update user information and keep linked customer profile in sync."""
    return user_controller.handle_update_user(user_id, body, current_user)


@router.post(
    "/{user_id}/reset-password",
    status_code=status.HTTP_200_OK,
    summary="Reset User Password",
    description="Accessible ONLY by ADMIN. Resets password, clears lockouts/failed attempts, and revokes all refresh tokens.",
)
def reset_user_password(
    user_id: int,
    body: UserResetPassword,
    current_user: Dict[str, Any] = Depends(require_role(Role.ADMIN)),
) -> Dict[str, Any]:
    """Reset user password and revoke active sessions."""
    return user_controller.handle_reset_password(user_id, body, current_user)


@router.post(
    "/{user_id}/deactivate",
    response_model=UserDeleteResponse,
    status_code=status.HTTP_200_OK,
    summary="Deactivate User (Soft Delete)",
    description="Accessible ONLY by ADMIN. Soft delete: sets is_active FALSE, deactivated_at, deactivated_by, and revokes refresh tokens. Prohibits deactivating self, last admin, or customer with open accounts.",
)
def deactivate_user(
    user_id: int,
    current_user: Dict[str, Any] = Depends(require_role(Role.ADMIN)),
) -> UserDeleteResponse:
    """Soft-delete user by setting is_active = FALSE."""
    return user_controller.handle_deactivate_user(user_id, current_user)


@router.delete(
    "/{user_id}",
    response_model=UserDeleteResponse,
    status_code=status.HTTP_200_OK,
    summary="Deactivate User (Soft Delete Alias)",
    description="Accessible ONLY by ADMIN. Soft delete alias pointing to deactivation logic.",
)
def delete_user(
    user_id: int,
    current_user: Dict[str, Any] = Depends(require_role(Role.ADMIN)),
) -> UserDeleteResponse:
    """Soft-delete user (DELETE method alias)."""
    return user_controller.handle_deactivate_user(user_id, current_user)


@router.post(
    "/{user_id}/reactivate",
    response_model=UserDeleteResponse,
    status_code=status.HTTP_200_OK,
    summary="Reactivate User",
    description="Accessible ONLY by ADMIN. Re-enables user and linked customer profile in the same transaction.",
)
def reactivate_user(
    user_id: int,
    current_user: Dict[str, Any] = Depends(require_role(Role.ADMIN)),
) -> UserDeleteResponse:
    """Reactivate a soft-deleted user."""
    return user_controller.handle_reactivate_user(user_id, current_user)
