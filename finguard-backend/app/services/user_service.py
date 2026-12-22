"""
FinGuard User Management Service.
Handles user lifecycle, role-based transitions, security constraints,
brute-force account unlocking on password reset, soft-deactivation guards,
and comprehensive audit logging.
"""

from datetime import datetime
from typing import Any, Dict, List, Optional
from fastapi import HTTPException, status

from app.config.constants import (
    DEFAULT_USER_LIMIT,
    MAX_USER_LIMIT,
    STAFF_ASSIGNABLE_ROLES,
    USER_ROLES,
    USER_SORT_DIRECTIONS,
    USER_SORT_FIELDS,
    USER_STATUS_FILTERS,
)
from app.models import user as user_model
from app.schemas.user_schemas import UserCreate, UserUpdate
from app.services.audit_service import log_audit
from app.utils.password_utils import hash_password
from app.utils.validation import validate_customer_data, validate_password_strength


def get_profile(user_id: int) -> Dict[str, Any]:
    """Retrieve user profile by ID (used for /users/me)."""
    user = user_model.get_user_by_id(user_id)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found",
        )
    return user


def get_user_detail(user_id: int) -> Dict[str, Any]:
    """
    Retrieve full user details for Admin inspection.
    Includes creator, updater, deactivator, and for customers their account count and customer_number.
    """
    user = user_model.get_user_by_id(user_id)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found",
        )

    # Attach customer account metrics if customer role
    if user.get("role", "").upper() == "CUSTOMER":
        user["account_count"] = user_model.count_customer_accounts(user_id)
    else:
        user["account_count"] = 0

    return user


def list_users(
    role: Optional[str] = None,
    status_filter: str = "active",
    city: Optional[str] = None,
    created_from: Optional[datetime] = None,
    created_to: Optional[datetime] = None,
    created_by: Optional[int] = None,
    search: Optional[str] = None,
    sort_by: str = "created_at",
    sort_dir: str = "desc",
    limit: int = DEFAULT_USER_LIMIT,
    offset: int = 0,
) -> Dict[str, Any]:
    """
    Retrieve paginated and filtered list of users with whitelist-verified sort fields.
    """
    # Security decision: whitelist validation prevents parameter tampering and SQL injection
    if status_filter.lower() not in USER_STATUS_FILTERS:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Invalid status filter '{status_filter}'. Allowed: {', '.join(USER_STATUS_FILTERS)}",
        )

    if sort_by.lower() not in USER_SORT_FIELDS:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Invalid sort_by '{sort_by}'. Allowed: {', '.join(USER_SORT_FIELDS)}",
        )

    if sort_dir.lower() not in USER_SORT_DIRECTIONS:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Invalid sort_dir '{sort_dir}'. Allowed: {', '.join(USER_SORT_DIRECTIONS)}",
        )

    safe_limit = max(1, min(limit, MAX_USER_LIMIT))
    safe_offset = max(0, offset)

    total, items = user_model.list_users_paginated(
        role=role,
        status_filter=status_filter,
        city=city,
        created_from=created_from,
        created_to=created_to,
        created_by=created_by,
        search=search,
        sort_by=sort_by,
        sort_dir=sort_dir,
        limit=safe_limit,
        offset=safe_offset,
    )

    return {
        "total": total,
        "limit": safe_limit,
        "offset": safe_offset,
        "items": items,
    }


def register_user(
    body_or_email: Any,
    password: Optional[str] = None,
    role_name: Optional[str] = None,
    actor_id: Optional[int] = None,
) -> Dict[str, Any]:
    """
    Register a new user (ADMIN only).
    If role is CUSTOMER, automatically generates a customer_number and creates
    the linked customers row with kyc_status VERIFIED in the SAME ACID transaction.
    Supports both UserCreate schema and legacy positional arguments for dynamic testing.
    """
    if isinstance(body_or_email, UserCreate):
        normalized_email = body_or_email.email.strip().lower()
        role_upper = body_or_email.role.strip().upper()
        name = body_or_email.name
        phone = body_or_email.phone
        city = body_or_email.city
        address = body_or_email.address
        raw_password = body_or_email.password
    else:
        normalized_email = str(body_or_email).strip().lower()
        raw_password = password or ""
        role_upper = (role_name or "CUSTOMER").strip().upper()
        name = normalized_email.split("@")[0]
        phone = None
        city = None
        address = None

    # Validate role dynamically from constants and database
    from app.authorization.permissions import is_valid_role
    if role_upper not in USER_ROLES and not is_valid_role(role_upper):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Invalid role '{role_upper}'. Allowed roles: {', '.join(USER_ROLES)}",
        )

    role_record = user_model.get_role_by_name(role_upper)
    if not role_record:
        if role_upper in USER_ROLES:
            role_record = user_model.create_role(role_upper)
        elif is_valid_role(role_upper):
            role_record = user_model.get_role_by_name(role_upper)

    if not role_record:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Invalid role '{role_upper}'. Allowed roles: {', '.join(USER_ROLES)}",
        )

    # Shared validation helper for customer creation in POST /users
    if role_upper == "CUSTOMER":
        cust_cleaned = validate_customer_data(
            name=name,
            email=normalized_email,
            phone=phone,
            city=city,
            is_update=False,
        )
        name = cust_cleaned["name"]
        normalized_email = cust_cleaned["email"]
        phone = cust_cleaned["phone"]
        city = cust_cleaned["city"]
    else:
        # Check duplicate email
        existing_email = user_model.get_user_by_email(normalized_email)
        if existing_email:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="A user with this email address already exists.",
            )

        # Check duplicate phone
        if phone and phone.strip():
            existing_phone = user_model.get_user_by_phone(phone.strip())
            if existing_phone:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="A user with this phone number already exists.",
                )

    # Validate password complexity
    valid, err_msg = validate_password_strength(raw_password)
    if not valid:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=err_msg,
        )

    hashed_pw = hash_password(raw_password)

    new_user = user_model.create_user_with_customer(
        name=name,
        email=normalized_email,
        password_hash=hashed_pw,
        role_id=role_record["role_id"],
        role_name=role_upper,
        phone=phone,
        city=city,
        address=address,
        actor_id=actor_id,
    )

    # Audit logging: never include passwords or hashes
    log_audit(
        action="USER_CREATED",
        user_id=actor_id,
        details={
            "target_user_id": new_user["user_id"],
            "name": new_user["name"],
            "email": normalized_email,
            "role": role_upper,
            "customer_number": new_user.get("customer_number"),
        },
    )

    return new_user


def update_user(
    user_id: int,
    body: UserUpdate,
    actor_id: Optional[int] = None,
) -> Dict[str, Any]:
    """
    Update user profile and roles (ADMIN only).
    - Email and role of CUSTOMER and ADMIN cannot be changed.
    - Staff roles can only be changed among STAFF_ASSIGNABLE_ROLES (BANK_OFFICER).
    - If user is a customer, customers table is kept in sync in the same transaction.
    - Locks row with SELECT ... FOR UPDATE.
    """
    existing = user_model.get_user_by_id(user_id)
    if not existing:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found",
        )

    # Check duplicate phone
    if body.phone and body.phone.strip():
        clean_phone = body.phone.strip()
        if clean_phone != (existing.get("phone") or "").strip():
            duplicate = user_model.get_user_by_phone(clean_phone)
            if duplicate and duplicate["user_id"] != user_id:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="A user with this phone number already exists.",
                )

    # Validate role transition rules
    new_role_id = None
    if body.role is not None:
        target_role = existing["role"].upper()
        requested_role = body.role.strip().upper()

        if target_role in ["CUSTOMER", "ADMIN"]:
            if requested_role != target_role:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail=f"The role of {target_role} accounts cannot be modified.",
                )
        else:
            # Staff account: can only transition to BANK_OFFICER
            if requested_role not in STAFF_ASSIGNABLE_ROLES:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail=f"Staff roles can only be updated to: {', '.join(STAFF_ASSIGNABLE_ROLES)}",
                )
            role_record = user_model.get_role_by_name(requested_role)
            if not role_record:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail=f"Role '{requested_role}' is not configured in the database.",
                )
            new_role_id = role_record["role_id"]

    try:
        before_state, after_state = user_model.update_user_profile_and_role(
            user_id=user_id,
            name=body.name,
            phone=body.phone,
            city=body.city,
            address=body.address,
            role_id=new_role_id,
            actor_id=actor_id,
        )
    except KeyError:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found",
        )

    # Audit logging with before/after state (excluding passwords/hashes)
    log_audit(
        action="USER_UPDATED",
        user_id=actor_id,
        details={
            "target_user_id": user_id,
            "before": {
                "name": before_state.get("name"),
                "phone": before_state.get("phone"),
                "city": before_state.get("city"),
                "address": before_state.get("address"),
                "role": before_state.get("role"),
            },
            "after": {
                "name": after_state.get("name"),
                "phone": after_state.get("phone"),
                "city": after_state.get("city"),
                "address": after_state.get("address"),
                "role": after_state.get("role"),
            },
        },
    )

    return after_state


def reset_password(
    user_id: int,
    new_password: str,
    actor_id: Optional[int] = None,
) -> Dict[str, Any]:
    """
    Reset user password (ADMIN only).
    - Sets new password hash.
    - Clears failed_attempts and locked_until (unlocks locked account).
    - Revokes all active refresh tokens.
    - Locks row with SELECT ... FOR UPDATE.
    """
    existing = user_model.get_user_by_id(user_id)
    if not existing:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found",
        )

    valid, err_msg = validate_password_strength(new_password)
    if not valid:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=err_msg,
        )

    hashed_pw = hash_password(new_password)

    try:
        user_model.reset_user_password_tx(
            user_id=user_id,
            password_hash=hashed_pw,
            actor_id=actor_id,
        )
    except KeyError:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found",
        )

    # Audit logging: never include plaintext or hashed password
    log_audit(
        action="USER_PASSWORD_RESET",
        user_id=actor_id,
        details={
            "target_user_id": user_id,
            "email": existing["email"],
            "security_action": "Password reset, lockout cleared, and all refresh tokens revoked.",
        },
    )

    return {
        "message": "Password successfully reset and all active sessions revoked.",
        "user_id": user_id,
    }


def deactivate_user(
    user_id: int,
    actor_id: Optional[int] = None,
) -> Dict[str, Any]:
    """
    Soft-delete/deactivate user (ADMIN only).
    - Admin cannot deactivate themselves.
    - The last active ADMIN cannot be deactivated.
    - A CUSTOMER with any non-CLOSED account cannot be deactivated (409 "Close all accounts first. Open accounts: N").
    - Never DELETE rows.
    - Locks row with SELECT ... FOR UPDATE.
    """
    existing = user_model.get_user_by_id(user_id)
    if not existing:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found",
        )

    # Rule 1: Admin cannot deactivate themselves
    if actor_id and user_id == actor_id:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Administrators cannot deactivate their own user account.",
        )

    # Rule 2: Last active ADMIN cannot be deactivated
    if existing["role"].upper() == "ADMIN" and existing.get("is_active"):
        other_admins = user_model.count_active_admins(exclude_user_id=user_id)
        if other_admins == 0:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Cannot deactivate the last active administrator.",
            )

    # Rule 3: Customer with open accounts cannot be deactivated
    if existing["role"].upper() == "CUSTOMER":
        open_accounts = user_model.count_customer_open_accounts(user_id)
        if open_accounts > 0:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Close all accounts first. Open accounts: {open_accounts}",
            )

    try:
        user_model.deactivate_user_tx(user_id=user_id, actor_id=actor_id)
    except KeyError:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found",
        )

    # Audit logging
    log_audit(
        action="USER_DEACTIVATED",
        user_id=actor_id,
        details={
            "target_user_id": user_id,
            "email": existing["email"],
            "role": existing["role"],
            "before": {"is_active": existing.get("is_active", True)},
            "after": {"is_active": False},
        },
    )

    return {
        "message": "User successfully deactivated.",
        "user_id": user_id,
        "is_active": False,
    }


def reactivate_user(
    user_id: int,
    actor_id: Optional[int] = None,
) -> Dict[str, Any]:
    """
    Reactivate deactivated user (ADMIN only).
    Re-enables the user and linked customer profile in the same transaction.
    Locks row with SELECT ... FOR UPDATE.
    """
    existing = user_model.get_user_by_id(user_id)
    if not existing:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found",
        )

    try:
        user_model.reactivate_user_tx(user_id=user_id, actor_id=actor_id)
    except KeyError:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found",
        )

    # Audit logging
    log_audit(
        action="USER_REACTIVATED",
        user_id=actor_id,
        details={
            "target_user_id": user_id,
            "email": existing["email"],
            "role": existing["role"],
            "before": {"is_active": existing.get("is_active", False)},
            "after": {"is_active": True},
        },
    )

    return {
        "message": "User successfully reactivated.",
        "user_id": user_id,
        "is_active": True,
    }
