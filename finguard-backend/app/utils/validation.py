"""
FinGuard Input Validation Helpers.
Enforces banking-grade password strength and customer data quality constraints.
"""

import re
from typing import Any, Dict, Optional, Tuple
from fastapi import HTTPException, status


def validate_password_strength(password: str) -> Tuple[bool, str]:
    """
    Enforce banking-grade password complexity rules:
    - Minimum 8 characters
    - At least one uppercase letter
    - At least one lowercase letter
    - At least one number
    - At least one special character
    """
    if len(password) < 8:
        return False, "Password must be at least 8 characters long."
    if not re.search(r"[A-Z]", password):
        return False, "Password must contain at least one uppercase letter."
    if not re.search(r"[a-z]", password):
        return False, "Password must contain at least one lowercase letter."
    if not re.search(r"[0-9]", password):
        return False, "Password must contain at least one digit."
    if not re.search(r"[!@#$%^&*(),.?\":{}|<>]", password):
        return False, "Password must contain at least one special character."
    return True, ""


def validate_indian_mobile_number(phone: Optional[str], required: bool = True) -> Optional[str]:
    """
    Strip spaces, dashes and brackets, accept an optional +91 or leading 0,
    require exactly 10 digits starting with 6 to 9, store as +91XXXXXXXXXX;
    otherwise raise 422 'Enter a valid 10-digit Indian mobile number'.
    """
    if phone is None or not str(phone).strip():
        if required:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Enter a valid 10-digit Indian mobile number",
            )
        return None

    cleaned = re.sub(r"[\s\-\(\)\[\]]", "", str(phone).strip())

    if cleaned.startswith("+91"):
        digits = cleaned[3:]
    elif cleaned.startswith("0"):
        digits = cleaned[1:]
    elif cleaned.startswith("91") and len(cleaned) == 12:
        digits = cleaned[2:]
    else:
        digits = cleaned

    if not re.fullmatch(r"[6-9]\d{9}", digits):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Enter a valid 10-digit Indian mobile number",
        )

    return f"+91{digits}"


def normalize_customer_email(email: Optional[str], required: bool = True) -> Optional[str]:
    """Trim and lowercase email address."""
    if email is None or not str(email).strip():
        if required:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Email address is required",
            )
        return None
    return str(email).strip().lower()


def validate_customer_name(name: Optional[str], required: bool = True) -> Optional[str]:
    """Trim and collapse repeated spaces; require 2 to 80 characters."""
    if name is None or not str(name).strip():
        if required:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Name must be between 2 and 80 characters",
            )
        return None
    collapsed = re.sub(r"\s+", " ", str(name).strip())
    if len(collapsed) < 2 or len(collapsed) > 80:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Name must be between 2 and 80 characters",
        )
    return collapsed


def validate_customer_city(city: Optional[str], required: bool = True) -> Optional[str]:
    """Trim and collapse repeated spaces; require 2 to 50 characters."""
    if city is None or not str(city).strip():
        if required:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="City must be between 2 and 50 characters",
            )
        return None
    collapsed = re.sub(r"\s+", " ", str(city).strip())
    if len(collapsed) < 2 or len(collapsed) > 50:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="City must be between 2 and 50 characters",
        )
    return collapsed


def check_duplicate_email_or_phone(
    email: Optional[str] = None,
    phone: Optional[str] = None,
    exclude_customer_id: Optional[int] = None,
    exclude_user_id: Optional[int] = None,
) -> None:
    """
    Check if email or phone is already associated with another customer or user.
    Raises HTTP 409 naming the conflicting field.
    """
    from app.models.db import get_db_cursor

    with get_db_cursor() as cursor:
        if email:
            norm_email = email.strip().lower()
            # 1. Check customers table
            cursor.execute(
                """
                SELECT customer_id FROM customers 
                WHERE LOWER(email) = %s AND (customer_id != %s OR %s IS NULL);
                """,
                (norm_email, exclude_customer_id, exclude_customer_id),
            )
            if cursor.fetchone():
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="A customer with this email address already exists",
                )

            # 2. Check users table
            cursor.execute(
                """
                SELECT user_id FROM users 
                WHERE LOWER(email) = %s AND (user_id != %s OR %s IS NULL);
                """,
                (norm_email, exclude_user_id, exclude_user_id),
            )
            if cursor.fetchone():
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="A user with this email address already exists",
                )

        if phone:
            # 1. Check customers table
            cursor.execute(
                """
                SELECT customer_id FROM customers 
                WHERE phone = %s AND (customer_id != %s OR %s IS NULL);
                """,
                (phone, exclude_customer_id, exclude_customer_id),
            )
            if cursor.fetchone():
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="A customer with this phone number already exists",
                )

            # 2. Check users table
            cursor.execute(
                """
                SELECT user_id FROM users 
                WHERE phone = %s AND (user_id != %s OR %s IS NULL);
                """,
                (phone, exclude_user_id, exclude_user_id),
            )
            if cursor.fetchone():
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="A user with this phone number already exists",
                )


def validate_customer_data(
    name: Optional[str] = None,
    email: Optional[str] = None,
    phone: Optional[str] = None,
    city: Optional[str] = None,
    is_update: bool = False,
    exclude_customer_id: Optional[int] = None,
    exclude_user_id: Optional[int] = None,
) -> Dict[str, Any]:
    """
    Shared customer validation helper used across:
    - POST /customers
    - PUT /customers/{customer_id}
    - Customer creation in POST /users
    """
    clean_name = validate_customer_name(name, required=(not is_update)) if (name is not None or not is_update) else None
    clean_email = normalize_customer_email(email, required=(not is_update)) if (email is not None or not is_update) else None
    clean_phone = validate_indian_mobile_number(phone, required=(not is_update)) if (phone is not None or not is_update) else None
    clean_city = validate_customer_city(city, required=(not is_update)) if (city is not None or not is_update) else None

    check_duplicate_email_or_phone(
        email=clean_email,
        phone=clean_phone,
        exclude_customer_id=exclude_customer_id,
        exclude_user_id=exclude_user_id,
    )

    return {
        "name": clean_name,
        "email": clean_email,
        "phone": clean_phone,
        "city": clean_city,
    }
