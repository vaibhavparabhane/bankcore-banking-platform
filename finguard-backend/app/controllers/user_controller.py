"""
FinGuard User Management Controller.
Coordinates request/response lifecycle for user management endpoints.
"""

from datetime import datetime
from typing import Any, Dict, Optional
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
from app.services import user_service


def handle_get_me(current_user: Dict[str, Any]) -> UserOut:
    """Return profile data of authenticated caller."""
    profile = user_service.get_profile(current_user["user_id"])
    return UserOut.model_validate(profile)


def handle_get_options() -> UserOptionsResponse:
    """Return configured user roles, sort fields, and options."""
    return UserOptionsResponse()


def handle_list_users(
    role: Optional[str] = None,
    status_filter: str = "active",
    city: Optional[str] = None,
    created_from: Optional[datetime] = None,
    created_to: Optional[datetime] = None,
    created_by: Optional[int] = None,
    search: Optional[str] = None,
    sort_by: str = "created_at",
    sort_dir: str = "desc",
    limit: int = 20,
    offset: int = 0,
) -> UserListResponse:
    """Return filtered and paginated user list."""
    res = user_service.list_users(
        role=role,
        status_filter=status_filter,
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
    return UserListResponse.model_validate(res)


def handle_get_user_by_id(user_id: int) -> UserDetailOut:
    """Return detailed user profile including linked customer metrics."""
    user = user_service.get_user_detail(user_id)
    return UserDetailOut.model_validate(user)


def handle_create_user(body: UserCreate, current_user: Dict[str, Any]) -> UserDetailOut:
    """Register a new user and auto-generate linked customer if role is CUSTOMER."""
    created = user_service.register_user(body, actor_id=current_user["user_id"])
    return UserDetailOut.model_validate(created)


def handle_update_user(user_id: int, body: UserUpdate, current_user: Dict[str, Any]) -> UserDetailOut:
    """Update user information and sync linked customer row."""
    updated = user_service.update_user(user_id, body, actor_id=current_user["user_id"])
    return UserDetailOut.model_validate(updated)


def handle_reset_password(
    user_id: int,
    body: UserResetPassword,
    current_user: Dict[str, Any],
) -> Dict[str, Any]:
    """Reset user password, clear lockouts, and revoke active sessions."""
    return user_service.reset_password(user_id, body.password, actor_id=current_user["user_id"])


def handle_deactivate_user(user_id: int, current_user: Dict[str, Any]) -> UserDeleteResponse:
    """Soft-delete user by setting is_active = FALSE."""
    res = user_service.deactivate_user(user_id, actor_id=current_user["user_id"])
    return UserDeleteResponse.model_validate(res)


def handle_reactivate_user(user_id: int, current_user: Dict[str, Any]) -> UserDeleteResponse:
    """Reactivate a soft-deleted user and linked customer profile."""
    res = user_service.reactivate_user(user_id, actor_id=current_user["user_id"])
    return UserDeleteResponse.model_validate(res)
