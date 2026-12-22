"""
FinGuard Customer Service.
Handles business logic for customer profile creation, retrieval, validation, and audit tracking.
"""

from decimal import Decimal
from typing import Any, Dict, List, Optional
from fastapi import HTTPException, status

from app.models import account as account_model
from app.models import customer as customer_model
from app.models import user as user_model
from app.models.db import get_db_cursor
from app.services.audit_service import log_audit
from app.utils.password_utils import hash_password
from app.utils.validation import validate_customer_data, validate_password_strength
from psycopg2 import IntegrityError
from psycopg2.extras import Json


def create_customer(
    user_id: Optional[int] = None, name: str = "", email: str = "",
    phone: str = "", city: str = "", address: Optional[str] = None,
    actor_id: Optional[int] = None, password: Optional[str] = None,
) -> Dict[str, Any]:
    """Register the login and customer profile in a single transaction."""
    cleaned = validate_customer_data(name=name, email=email, phone=phone, city=city, is_update=False)
    pw_hash = None
    if user_id:
        if password:
            raise HTTPException(422, "Do not provide a password when linking an existing login.")
    else:
        valid, message = validate_password_strength(password or "")
        if not valid:
            raise HTTPException(422, message)
        if len(password.encode("utf-8")) > 72:
            raise HTTPException(422, "Password is too long.")
        pw_hash = hash_password(password)
    try:
        with get_db_cursor(commit=True) as cur:
            if user_id:
                cur.execute("""SELECT u.user_id, u.email, u.is_active, r.name AS role FROM users u
                    JOIN roles r ON u.role_id=r.role_id WHERE u.user_id=%s FOR UPDATE OF u""", (user_id,))
                linked = cur.fetchone()
                if not linked or linked["role"] != "CUSTOMER" or not linked["is_active"]:
                    raise HTTPException(404, "Active customer login not found.")
                if linked["email"].lower() != cleaned["email"].lower():
                    raise HTTPException(422, "Email must match the existing customer login.")
                target_user_id = user_id
                cur.execute("UPDATE users SET name=%s, phone=%s, city=%s, address=%s, updated_at=CURRENT_TIMESTAMP WHERE user_id=%s",
                    (cleaned["name"], cleaned["phone"], cleaned["city"], address, target_user_id))
            else:
                cur.execute("SELECT role_id FROM roles WHERE name='CUSTOMER'")
                role = cur.fetchone()
                if not role:
                    raise HTTPException(503, "Customer role is not configured.")
                cur.execute("""INSERT INTO users(name,email,phone,city,address,password_hash,role_id,is_active,created_by)
                    VALUES(%s,LOWER(%s),%s,%s,%s,%s,%s,TRUE,%s) RETURNING user_id""",
                    (cleaned["name"],cleaned["email"],cleaned["phone"],cleaned["city"],address,
                     pw_hash,role["role_id"],actor_id))
                target_user_id = cur.fetchone()["user_id"]
            while True:
                cur.execute("SELECT nextval('customers_customer_id_seq') AS seq")
                seq = cur.fetchone()["seq"]
                number = f"CUST-{seq:06d}"
                cur.execute("SELECT 1 FROM customers WHERE customer_number=%s", (number,))
                if not cur.fetchone():
                    break
            cur.execute("""INSERT INTO customers(customer_id,user_id,customer_number,name,email,phone,city)
                VALUES(%s,%s,%s,%s,LOWER(%s),%s,%s)
                RETURNING customer_id,user_id,customer_number,name,email,phone,city,is_active,kyc_status,created_at""",
                (seq,target_user_id,number,cleaned["name"],cleaned["email"],cleaned["phone"],cleaned["city"]))
            created=dict(cur.fetchone())
            cur.execute("INSERT INTO audit_logs(user_id,action,details) VALUES(%s,'CUSTOMER_CREATED',%s)",
                        (actor_id, Json({"customer_id":created["customer_id"],"customer_number":number,"linked_user_id":target_user_id})))
            cur.execute("SELECT name FROM users WHERE user_id=%s", (actor_id,))
            actor=cur.fetchone()
            created["created_by"] = actor["name"] if actor else None
            created["address"] = address
            return created
    except IntegrityError:
        raise HTTPException(409, "A customer or user with this email or phone already exists.")


def get_customer(customer_id: int) -> Dict[str, Any]:
    """
    Retrieve customer details including linked banking accounts.
    """
    customer = customer_model.get_customer_by_id(customer_id)
    if not customer:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Customer not found.",
        )

    accounts = account_model.get_accounts_by_customer_id(customer_id)
    formatted_accounts = []
    for acc in accounts:
        acc_copy = dict(acc)
        acc_copy["balance"] = f"{Decimal(str(acc_copy['balance'])):.2f}"
        formatted_accounts.append(acc_copy)

    customer["accounts"] = formatted_accounts
    customer["account_count"] = len(formatted_accounts)
    return customer


def list_customers(
    search: Optional[str] = None,
    status_filter: str = "active",
    sort_by: str = "created_at",
    sort_dir: str = "desc",
    limit: int = 20,
    offset: int = 0,
) -> Dict[str, Any]:
    """
    List customers with pagination, search, sorting, and aggregate account metrics.
    """
    allowed_status = {"active", "inactive", "all"}
    if status_filter.lower() not in allowed_status:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Invalid status filter '{status_filter}'. Allowed: {', '.join(allowed_status)}",
        )

    allowed_sort_by = {"name", "created_at"}
    if sort_by.lower() not in allowed_sort_by:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Invalid sort_by '{sort_by}'. Allowed: {', '.join(allowed_sort_by)}",
        )

    allowed_sort_dir = {"asc", "desc"}
    if sort_dir.lower() not in allowed_sort_dir:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Invalid sort_dir '{sort_dir}'. Allowed: {', '.join(allowed_sort_dir)}",
        )

    safe_limit = max(1, min(limit, 100))
    safe_offset = max(0, offset)

    total, items = customer_model.list_customers(
        search=search,
        status=status_filter.lower(),
        sort_by=sort_by.lower(),
        sort_dir=sort_dir.lower(),
        limit=safe_limit,
        offset=safe_offset,
    )

    return {
        "total": total,
        "limit": safe_limit,
        "offset": safe_offset,
        "items": items,
        "customers": items,
    }


def update_customer(
    customer_id: int,
    name: Optional[str] = None,
    email: Optional[str] = None,
    phone: Optional[str] = None,
    city: Optional[str] = None,
    address: Optional[str] = None,
    actor_id: Optional[int] = None,
) -> Dict[str, Any]:
    """
    Update customer profile information and write audit log.
    Validates updated fields using shared customer validation helper.
    """
    existing = customer_model.get_customer_by_id(customer_id)
    if not existing:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Customer not found.",
        )

    cleaned = validate_customer_data(
        name=name,
        email=email,
        phone=phone,
        city=city,
        is_update=True,
        exclude_customer_id=customer_id,
        exclude_user_id=existing["user_id"],
    )

    updated = customer_model.update_customer(
        customer_id=customer_id,
        name=cleaned["name"],
        email=cleaned["email"],
        phone=cleaned["phone"],
        city=cleaned["city"],
        address=address,
    )

    if not updated:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Customer not found.",
        )

    log_audit(
        action="CUSTOMER_UPDATED",
        user_id=actor_id,
        details={
            "customer_id": customer_id,
            "customer_number": updated["customer_number"],
            "name": updated["name"],
            "email": updated["email"],
            "city": updated["city"],
        },
    )
    return updated


def delete_customer(customer_id: int, actor_id: Optional[int] = None) -> Dict[str, Any]:
    """
    Soft-delete customer profile (sets is_active = FALSE for customer and linked user).
    Refused if any linked account is not closed.
    Revokes all active refresh tokens.
    """
    try:
        cust = customer_model.deactivate_customer_tx(customer_id, actor_id)
    except LookupError:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Customer not found.",
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        )

    log_audit(
        action="CUSTOMER_DEACTIVATED",
        user_id=actor_id,
        details={
            "customer_id": customer_id,
            "customer_number": cust["customer_number"],
            "name": cust["name"],
        },
    )

    return {
        "message": f"Customer {customer_id} successfully deactivated.",
        "customer_id": customer_id,
        "is_active": False,
    }


def reactivate_customer(customer_id: int, actor_id: Optional[int] = None) -> Dict[str, Any]:
    """
    Reactivate customer profile and linked user account.
    Accounts remain CLOSED.
    """
    try:
        cust = customer_model.reactivate_customer_tx(customer_id, actor_id)
    except LookupError:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Customer not found.",
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        )

    log_audit(
        action="CUSTOMER_REACTIVATED",
        user_id=actor_id,
        details={
            "customer_id": customer_id,
            "customer_number": cust["customer_number"],
            "name": cust["name"],
        },
    )

    return {
        "message": f"Customer {customer_id} successfully reactivated.",
        "customer_id": customer_id,
        "is_active": True,
    }
