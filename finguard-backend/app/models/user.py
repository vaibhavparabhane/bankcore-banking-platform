"""
FinGuard User, Role, Login Attempt, and Refresh Token Model.
Pure parameterized SQL execution. No string formatting.
ACID-compliant state transactions with row-level locking (SELECT ... FOR UPDATE).
"""

from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple
from app.config.constants import USER_SORT_FIELDS
from app.models.db import get_db_cursor


def get_role_by_name(name: str) -> Optional[Dict[str, Any]]:
    """Fetch role record by role name."""
    query = "SELECT role_id, name FROM roles WHERE UPPER(name) = UPPER(%s);"
    with get_db_cursor() as cursor:
        cursor.execute(query, (name.strip(),))
        result = cursor.fetchone()
        return dict(result) if result else None


def get_all_roles() -> List[Dict[str, Any]]:
    """Retrieve all available roles."""
    query = "SELECT role_id, name FROM roles ORDER BY role_id ASC;"
    with get_db_cursor() as cursor:
        cursor.execute(query)
        return [dict(row) for row in cursor.fetchall()]


def create_role(name: str) -> Dict[str, Any]:
    """Insert a new role."""
    query = "INSERT INTO roles (name) VALUES (%s) RETURNING role_id, name;"
    with get_db_cursor(commit=True) as cursor:
        cursor.execute(query, (name.strip().upper(),))
        return dict(cursor.fetchone())


def get_user_by_email(email: str) -> Optional[Dict[str, Any]]:
    """
    Fetch user with joined role name and profile details by email.
    Uses parameterized query to prevent SQL injection.
    """
    query = """
        SELECT u.user_id, u.name, u.email, u.phone, u.city, u.address,
               u.password_hash, u.role_id, r.name AS role,
               u.is_active, u.failed_attempts, u.locked_until,
               u.created_at, u.updated_at, u.deactivated_at,
               u.created_by, u.updated_by, u.deactivated_by,
               c.customer_number, c.kyc_status
        FROM users u
        JOIN roles r ON u.role_id = r.role_id
        LEFT JOIN customers c ON u.user_id = c.user_id
        WHERE LOWER(u.email) = LOWER(%s);
    """
    with get_db_cursor() as cursor:
        cursor.execute(query, (email.strip(),))
        result = cursor.fetchone()
        if not result:
            return None
        res_dict = dict(result)
        res_dict["status"] = "ACTIVE" if res_dict.get("is_active") else "INACTIVE"
        return res_dict


def get_user_by_phone(phone: str) -> Optional[Dict[str, Any]]:
    """Check existence of user by phone number for uniqueness verification."""
    query = """
        SELECT u.user_id, u.email, u.phone, r.name AS role
        FROM users u
        JOIN roles r ON u.role_id = r.role_id
        WHERE u.phone = %s;
    """
    with get_db_cursor() as cursor:
        cursor.execute(query, (phone.strip(),))
        result = cursor.fetchone()
        return dict(result) if result else None


def get_user_by_id(user_id: int) -> Optional[Dict[str, Any]]:
    """
    Fetch comprehensive user details by user_id with joined creator/updater names.
    """
    query = """
        SELECT u.user_id, u.name, u.email, u.phone, u.city, u.address,
               u.password_hash, u.role_id, r.name AS role,
               u.is_active, u.failed_attempts, u.locked_until,
               u.created_at, u.updated_at, u.deactivated_at,
               u.created_by, cb.name AS created_by_name,
               u.updated_by, ub.name AS updated_by_name,
               u.deactivated_by, db.name AS deactivated_by_name,
               c.customer_number, c.kyc_status
        FROM users u
        JOIN roles r ON u.role_id = r.role_id
        LEFT JOIN users cb ON u.created_by = cb.user_id
        LEFT JOIN users ub ON u.updated_by = ub.user_id
        LEFT JOIN users db ON u.deactivated_by = db.user_id
        LEFT JOIN customers c ON u.user_id = c.user_id
        WHERE u.user_id = %s;
    """
    with get_db_cursor() as cursor:
        cursor.execute(query, (user_id,))
        result = cursor.fetchone()
        if not result:
            return None
        res_dict = dict(result)
        res_dict["status"] = "ACTIVE" if res_dict.get("is_active") else "INACTIVE"
        return res_dict


def count_customer_accounts(user_id: int) -> int:
    """Count all accounts belonging to a customer user."""
    query = """
        SELECT COUNT(*) AS cnt
        FROM accounts a
        JOIN customers c ON a.customer_id = c.customer_id
        WHERE c.user_id = %s;
    """
    with get_db_cursor() as cursor:
        cursor.execute(query, (user_id,))
        res = cursor.fetchone()
        return res["cnt"] if res else 0


def count_customer_open_accounts(user_id: int) -> int:
    """
    Count open (non-CLOSED) accounts belonging to a customer.
    Used to prevent deactivating customers with active balances/accounts.
    """
    query = """
        SELECT COUNT(*) AS cnt
        FROM accounts a
        JOIN customers c ON a.customer_id = c.customer_id
        WHERE c.user_id = %s AND a.status != 'CLOSED';
    """
    with get_db_cursor() as cursor:
        cursor.execute(query, (user_id,))
        res = cursor.fetchone()
        return res["cnt"] if res else 0


def count_active_admins(exclude_user_id: Optional[int] = None) -> int:
    """
    Count active administrators excluding a specified user ID.
    Enforces the rule that the last active administrator cannot be deactivated.
    """
    if exclude_user_id:
        query = """
            SELECT COUNT(*) AS cnt
            FROM users u
            JOIN roles r ON u.role_id = r.role_id
            WHERE r.name = 'ADMIN' AND u.is_active = TRUE AND u.user_id != %s;
        """
        params = (exclude_user_id,)
    else:
        query = """
            SELECT COUNT(*) AS cnt
            FROM users u
            JOIN roles r ON u.role_id = r.role_id
            WHERE r.name = 'ADMIN' AND u.is_active = TRUE;
        """
        params = ()

    with get_db_cursor() as cursor:
        cursor.execute(query, params)
        res = cursor.fetchone()
        return res["cnt"] if res else 0


def get_all_users() -> List[Dict[str, Any]]:
    """Retrieve all users in system (backward compatibility)."""
    query = """
        SELECT u.user_id, u.name, u.email, u.phone, u.city, u.role_id, r.name AS role,
               u.is_active, u.failed_attempts, u.locked_until, u.created_at,
               c.customer_number
        FROM users u
        JOIN roles r ON u.role_id = r.role_id
        LEFT JOIN customers c ON u.user_id = c.user_id
        ORDER BY u.user_id ASC;
    """
    with get_db_cursor() as cursor:
        cursor.execute(query)
        return [dict(row) for row in cursor.fetchall()]


def list_users_paginated(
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
) -> Tuple[int, List[Dict[str, Any]]]:
    """
    Search and filter users with whitelist-verified sorting and pagination.
    Parameterized SQL ensures complete defense against injection.
    """
    conditions: List[str] = []
    params: List[Any] = []

    # 1. Role filter
    if role and role.strip():
        conditions.append("UPPER(r.name) = UPPER(%s)")
        params.append(role.strip())

    # 2. Status filter
    if status_filter.lower() == "active":
        conditions.append("u.is_active = TRUE")
    elif status_filter.lower() == "inactive":
        conditions.append("u.is_active = FALSE")
    # "all" applies no status predicate

    # 3. City filter
    if city and city.strip():
        conditions.append("LOWER(u.city) = LOWER(%s)")
        params.append(city.strip())

    # 4. Date range filters
    if created_from:
        conditions.append("u.created_at >= %s")
        params.append(created_from)
    if created_to:
        conditions.append("u.created_at <= %s")
        params.append(created_to)

    # 5. Created by filter
    if created_by:
        conditions.append("u.created_by = %s")
        params.append(created_by)

    # 6. Search across name, email, phone, and customer_number
    if search and search.strip():
        search_escaped = search.strip().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        search_pattern = f"%{search_escaped}%"
        conditions.append(
            "(u.name ILIKE %s OR u.email ILIKE %s OR u.phone ILIKE %s OR c.customer_number ILIKE %s)"
        )
        params.extend([search_pattern, search_pattern, search_pattern, search_pattern])

    where_clause = f"WHERE {' AND '.join(conditions)}" if conditions else ""

    # Whitelist-based sort column mapping
    sort_column_map = {
        "name": "COALESCE(u.name, '')",
        "email": "u.email",
        "created_at": "u.created_at",
        "role": "r.name",
    }
    safe_sort_col = sort_column_map.get(sort_by.lower(), "u.created_at")
    safe_direction = "ASC" if sort_dir.lower() == "asc" else "DESC"

    # Count query
    count_query = f"""
        SELECT COUNT(*) AS total
        FROM users u
        JOIN roles r ON u.role_id = r.role_id
        LEFT JOIN customers c ON u.user_id = c.user_id
        {where_clause};
    """

    # Data query
    data_query = f"""
        SELECT u.user_id, u.name, u.email, u.phone, u.city, u.address,
               u.role_id, r.name AS role, u.is_active,
               u.created_by, cb.name AS created_by_name,
               u.created_at, u.updated_at,
               c.customer_number
        FROM users u
        JOIN roles r ON u.role_id = r.role_id
        LEFT JOIN users cb ON u.created_by = cb.user_id
        LEFT JOIN customers c ON u.user_id = c.user_id
        {where_clause}
        ORDER BY {safe_sort_col} {safe_direction}, u.user_id DESC
        LIMIT %s OFFSET %s;
    """

    with get_db_cursor() as cursor:
        cursor.execute(count_query, tuple(params))
        total = cursor.fetchone()["total"]

        data_params = list(params)
        data_params.extend([limit, offset])
        cursor.execute(data_query, tuple(data_params))
        rows = cursor.fetchall()

        items = []
        for row in rows:
            d = dict(row)
            d["status"] = "ACTIVE" if d.get("is_active") else "INACTIVE"
            items.append(d)

        return total, items


def create_user_with_customer(
    name: str,
    email: str,
    password_hash: str,
    role_id: int,
    role_name: str,
    phone: Optional[str] = None,
    city: Optional[str] = None,
    address: Optional[str] = None,
    actor_id: Optional[int] = None,
) -> Dict[str, Any]:
    """
    ACID transaction: creates user and, if role is CUSTOMER, automatically generates
    customer_number and creates customer row with kyc_status VERIFIED.
    """
    with get_db_cursor(commit=True) as cursor:
        # 1. Insert user
        insert_user_query = """
            INSERT INTO users (
                name, email, phone, city, address,
                password_hash, role_id, is_active,
                created_by, updated_at
            )
            VALUES (%s, LOWER(%s), %s, %s, %s, %s, %s, TRUE, %s, CURRENT_TIMESTAMP)
            RETURNING user_id, name, email, phone, city, address,
                      role_id, is_active, created_by, created_at, updated_at;
        """
        cursor.execute(
            insert_user_query,
            (name.strip(), email.strip(), phone.strip() if phone else None,
             city.strip() if city else None, address.strip() if address else None,
             password_hash, role_id, actor_id),
        )
        user_row = dict(cursor.fetchone())
        user_row["role"] = role_name
        user_row["status"] = "ACTIVE"
        user_id = user_row["user_id"]

        customer_number = None
        # 2. If role is CUSTOMER, create linked customers row in the same transaction
        if role_name.upper() == "CUSTOMER":
            while True:
                cursor.execute("SELECT nextval('customers_customer_id_seq') AS seq;")
                seq = cursor.fetchone()["seq"]
                candidate = f"CUST-{seq:06d}"
                cursor.execute("SELECT 1 FROM customers WHERE customer_number = %s;", (candidate,))
                if not cursor.fetchone():
                    customer_number = candidate
                    break

            insert_customer_query = """
                INSERT INTO customers (
                    customer_id, user_id, customer_number, name, email, phone, city, kyc_status, is_active, created_at
                )
                VALUES (%s, %s, %s, %s, LOWER(%s), %s, %s, 'VERIFIED', TRUE, CURRENT_TIMESTAMP)
                RETURNING customer_id, customer_number;
            """
            cursor.execute(
                insert_customer_query,
                (seq, user_id, customer_number, name.strip(), email.strip(),
                 phone.strip() if phone else None, city.strip() if city else None),
            )
            cust_res = cursor.fetchone()
            customer_number = cust_res["customer_number"]

        user_row["customer_number"] = customer_number
        return user_row


def update_user_profile_and_role(
    user_id: int,
    name: Optional[str] = None,
    phone: Optional[str] = None,
    city: Optional[str] = None,
    address: Optional[str] = None,
    role_id: Optional[int] = None,
    actor_id: Optional[int] = None,
) -> Tuple[Dict[str, Any], Dict[str, Any]]:
    """
    Locks the user row with SELECT ... FOR UPDATE, performs updates to users
    and syncs customers row if customer, all in ONE atomic transaction.
    Returns (before_dict, after_dict) for audit logging.
    """
    with get_db_cursor(commit=True) as cursor:
        # 1. Lock user row for update
        cursor.execute(
            """
            SELECT u.user_id, u.name, u.email, u.phone, u.city, u.address,
                   u.role_id, r.name AS role, u.is_active
            FROM users u
            JOIN roles r ON u.role_id = r.role_id
            WHERE u.user_id = %s
            FOR UPDATE;
            """,
            (user_id,),
        )
        locked = cursor.fetchone()
        if not locked:
            raise KeyError(f"User {user_id} not found")

        before_state = dict(locked)

        # 2. Apply updates
        updates = ["updated_at = CURRENT_TIMESTAMP", "updated_by = %s"]
        params: List[Any] = [actor_id]

        if name is not None:
            updates.append("name = %s")
            params.append(name.strip())
        if phone is not None:
            updates.append("phone = %s")
            params.append(phone.strip() if phone else None)
        if city is not None:
            updates.append("city = %s")
            params.append(city.strip() if city else None)
        if address is not None:
            updates.append("address = %s")
            params.append(address.strip() if address else None)
        if role_id is not None:
            updates.append("role_id = %s")
            params.append(role_id)

        params.append(user_id)
        update_user_sql = f"""
            UPDATE users
            SET {', '.join(updates)}
            WHERE user_id = %s
            RETURNING user_id, name, email, phone, city, address, role_id, is_active, updated_at;
        """
        cursor.execute(update_user_sql, tuple(params))
        updated_row = dict(cursor.fetchone())

        # 3. If customer, keep customers row in sync
        if before_state["role"].upper() == "CUSTOMER":
            cust_updates = []
            cust_params: List[Any] = []
            if name is not None:
                cust_updates.append("name = %s")
                cust_params.append(name.strip())
            if phone is not None:
                cust_updates.append("phone = %s")
                cust_params.append(phone.strip() if phone else None)
            if city is not None:
                cust_updates.append("city = %s")
                cust_params.append(city.strip() if city else None)

            if cust_updates:
                cust_params.append(user_id)
                cursor.execute(
                    f"UPDATE customers SET {', '.join(cust_updates)} WHERE user_id = %s;",
                    tuple(cust_params),
                )

        # Fetch fresh full state
        cursor.execute(
            """
            SELECT u.user_id, u.name, u.email, u.phone, u.city, u.address,
                   u.role_id, r.name AS role, u.is_active, u.failed_attempts, u.locked_until,
                   u.created_at, u.updated_at, u.deactivated_at,
                   u.created_by, cb.name AS created_by_name,
                   u.updated_by, ub.name AS updated_by_name,
                   u.deactivated_by, db.name AS deactivated_by_name,
                   c.customer_number, c.kyc_status
            FROM users u
            JOIN roles r ON u.role_id = r.role_id
            LEFT JOIN users cb ON u.created_by = cb.user_id
            LEFT JOIN users ub ON u.updated_by = ub.user_id
            LEFT JOIN users db ON u.deactivated_by = db.user_id
            LEFT JOIN customers c ON u.user_id = c.user_id
            WHERE u.user_id = %s;
            """,
            (user_id,),
        )
        after_state = dict(cursor.fetchone())
        after_state["status"] = "ACTIVE" if after_state.get("is_active") else "INACTIVE"
        return before_state, after_state


def reset_user_password_tx(
    user_id: int,
    password_hash: str,
    actor_id: Optional[int] = None,
) -> Dict[str, Any]:
    """
    ACID transaction: locks row, sets new password_hash, clears failed_attempts
    and locked_until (unlocks account), revokes all refresh tokens.
    """
    with get_db_cursor(commit=True) as cursor:
        cursor.execute(
            "SELECT user_id, email, is_active FROM users WHERE user_id = %s FOR UPDATE;",
            (user_id,),
        )
        user_row = cursor.fetchone()
        if not user_row:
            raise KeyError(f"User {user_id} not found")

        # 1. Update password and unlock
        cursor.execute(
            """
            UPDATE users
            SET password_hash = %s,
                failed_attempts = 0,
                locked_until = NULL,
                updated_at = CURRENT_TIMESTAMP,
                updated_by = %s
            WHERE user_id = %s
            RETURNING user_id, email;
            """,
            (password_hash, actor_id, user_id),
        )

        # 2. Revoke all refresh tokens
        cursor.execute(
            "UPDATE refresh_tokens SET revoked = TRUE WHERE user_id = %s AND revoked = FALSE;",
            (user_id,),
        )
        return dict(user_row)


def deactivate_user_tx(
    user_id: int,
    actor_id: Optional[int] = None,
) -> Dict[str, Any]:
    """
    ACID transaction: locks row, sets is_active = FALSE, deactivated_at = NOW(),
    deactivated_by = actor_id, deactivates customers row, revokes all refresh tokens.
    NEVER deletes database rows.
    """
    with get_db_cursor(commit=True) as cursor:
        cursor.execute(
            """
            SELECT u.user_id, u.email, u.is_active, r.name AS role
            FROM users u
            JOIN roles r ON u.role_id = r.role_id
            WHERE u.user_id = %s
            FOR UPDATE;
            """,
            (user_id,),
        )
        user_row = cursor.fetchone()
        if not user_row:
            raise KeyError(f"User {user_id} not found")

        # 1. Soft deactivate user
        cursor.execute(
            """
            UPDATE users
            SET is_active = FALSE,
                deactivated_at = CURRENT_TIMESTAMP,
                deactivated_by = %s,
                updated_at = CURRENT_TIMESTAMP,
                updated_by = %s
            WHERE user_id = %s
            RETURNING user_id, email, is_active, deactivated_at;
            """,
            (actor_id, actor_id, user_id),
        )
        res = dict(cursor.fetchone())

        # 2. Deactivate linked customer profile if any
        cursor.execute(
            "UPDATE customers SET is_active = FALSE WHERE user_id = %s;",
            (user_id,),
        )

        # 3. Revoke all refresh tokens
        cursor.execute(
            "UPDATE refresh_tokens SET revoked = TRUE WHERE user_id = %s AND revoked = FALSE;",
            (user_id,),
        )
        return res


def reactivate_user_tx(
    user_id: int,
    actor_id: Optional[int] = None,
) -> Dict[str, Any]:
    """
    ACID transaction: locks row, sets is_active = TRUE, clears deactivated_at/deactivated_by,
    and re-enables linked customers row in the same transaction.
    """
    with get_db_cursor(commit=True) as cursor:
        cursor.execute(
            """
            SELECT u.user_id, u.email, u.is_active, r.name AS role
            FROM users u
            JOIN roles r ON u.role_id = r.role_id
            WHERE u.user_id = %s
            FOR UPDATE;
            """,
            (user_id,),
        )
        user_row = cursor.fetchone()
        if not user_row:
            raise KeyError(f"User {user_id} not found")

        # 1. Reactivate user
        cursor.execute(
            """
            UPDATE users
            SET is_active = TRUE,
                deactivated_at = NULL,
                deactivated_by = NULL,
                updated_at = CURRENT_TIMESTAMP,
                updated_by = %s
            WHERE user_id = %s
            RETURNING user_id, email, is_active;
            """,
            (actor_id, user_id),
        )
        res = dict(cursor.fetchone())

        # 2. Reactivate linked customer profile if any
        cursor.execute(
            "UPDATE customers SET is_active = TRUE WHERE user_id = %s;",
            (user_id,),
        )
        return res


def create_user(email: str, password_hash: str, role_id: int) -> Dict[str, Any]:
    """Insert a new user record (backward compatibility)."""
    query = """
        INSERT INTO users (email, password_hash, role_id, is_active, failed_attempts)
        VALUES (LOWER(%s), %s, %s, TRUE, 0)
        RETURNING user_id, email, role_id, is_active, failed_attempts, locked_until, created_at;
    """
    with get_db_cursor(commit=True) as cursor:
        cursor.execute(query, (email.strip(), password_hash, role_id))
        return dict(cursor.fetchone())


def record_login_attempt(email: str, success: bool, ip_address: Optional[str]) -> None:
    """Log authentication attempt to login_attempts table."""
    query = """
        INSERT INTO login_attempts (email, success, ip_address)
        VALUES (LOWER(%s), %s, %s);
    """
    with get_db_cursor(commit=True) as cursor:
        cursor.execute(query, (email.strip(), success, ip_address))


def increment_failed_attempts(
    user_id: int,
    max_attempts: int,
    lockout_minutes: int,
) -> Dict[str, Any]:
    """Increment failed_attempts count and lock if max reached."""
    query = """
        UPDATE users
        SET failed_attempts = failed_attempts + 1,
            locked_until = CASE
                WHEN (failed_attempts + 1) >= %s THEN NOW() + (%s * INTERVAL '1 minute')
                ELSE locked_until
            END
        WHERE user_id = %s
        RETURNING user_id, email, failed_attempts, locked_until;
    """
    with get_db_cursor(commit=True) as cursor:
        cursor.execute(query, (max_attempts, lockout_minutes, user_id))
        return dict(cursor.fetchone())


def reset_failed_attempts(user_id: int) -> None:
    """Reset failed login attempts and clear locked_until upon successful login."""
    query = """
        UPDATE users
        SET failed_attempts = 0,
            locked_until = NULL
        WHERE user_id = %s;
    """
    with get_db_cursor(commit=True) as cursor:
        cursor.execute(query, (user_id,))


def store_refresh_token(user_id: int, token_hash: str, expires_at: datetime) -> Dict[str, Any]:
    """Store SHA-256 hash of refresh token for revocation tracking."""
    query = """
        INSERT INTO refresh_tokens (user_id, token_hash, expires_at, revoked)
        VALUES (%s, %s, %s, FALSE)
        RETURNING token_id, user_id, token_hash, expires_at, revoked, created_at;
    """
    with get_db_cursor(commit=True) as cursor:
        cursor.execute(query, (user_id, token_hash, expires_at))
        return dict(cursor.fetchone())


def get_refresh_token(token_hash: str) -> Optional[Dict[str, Any]]:
    """Retrieve refresh token record by its SHA-256 hash."""
    query = """
        SELECT token_id, user_id, token_hash, expires_at, revoked, created_at
        FROM refresh_tokens
        WHERE token_hash = %s;
    """
    with get_db_cursor() as cursor:
        cursor.execute(query, (token_hash,))
        result = cursor.fetchone()
        return dict(result) if result else None


def revoke_refresh_token(token_hash: str) -> bool:
    """Revoke a single refresh token by marking revoked = TRUE."""
    query = """
        UPDATE refresh_tokens
        SET revoked = TRUE
        WHERE token_hash = %s AND revoked = FALSE
        RETURNING token_id;
    """
    with get_db_cursor(commit=True) as cursor:
        cursor.execute(query, (token_hash,))
        return cursor.fetchone() is not None


def revoke_all_user_refresh_tokens(user_id: int) -> int:
    """Revoke all refresh tokens for a given user."""
    query = """
        UPDATE refresh_tokens
        SET revoked = TRUE
        WHERE user_id = %s AND revoked = FALSE;
    """
    with get_db_cursor(commit=True) as cursor:
        cursor.execute(query, (user_id,))
        return cursor.rowcount


def update_user(
    user_id: int,
    email: Optional[str] = None,
    role_id: Optional[int] = None,
    is_active: Optional[bool] = None,
) -> Optional[Dict[str, Any]]:
    """Update user profile, role, or active status (backward compatibility)."""
    updates = []
    params: List[Any] = []

    if email is not None:
        updates.append("email = LOWER(%s)")
        params.append(email.strip())

    if role_id is not None:
        updates.append("role_id = %s")
        params.append(role_id)

    if is_active is not None:
        updates.append("is_active = %s")
        params.append(is_active)

    if not updates:
        return get_user_by_id(user_id)

    params.append(user_id)
    query = f"""
        UPDATE users
        SET {', '.join(updates)}
        WHERE user_id = %s;
    """
    with get_db_cursor(commit=True) as cursor:
        cursor.execute(query, tuple(params))

    return get_user_by_id(user_id)


def soft_delete_user(user_id: int) -> bool:
    """Soft-delete user (backward compatibility alias)."""
    try:
        deactivate_user_tx(user_id, None)
        return True
    except Exception:
        return False
