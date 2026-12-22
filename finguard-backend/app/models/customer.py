"""
FinGuard Customer Model.
Pure parameterized SQL execution. No string formatting.
"""

from typing import Any, Dict, List, Optional, Tuple
from app.models.db import get_db_cursor


def create_customer(
    user_id: int,
    name: str,
    email: str,
    phone: str,
    city: str,
    customer_number: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Insert a customer record linked to a user.
    Generates customer_number from sequence if not supplied.
    """
    with get_db_cursor(commit=True) as cursor:
        if not customer_number:
            while True:
                cursor.execute("SELECT nextval('customers_customer_id_seq') AS seq;")
                seq = cursor.fetchone()["seq"]
                candidate = f"CUST-{seq:06d}"
                cursor.execute("SELECT 1 FROM customers WHERE customer_number = %s;", (candidate,))
                if not cursor.fetchone():
                    customer_number = candidate
                    break
        else:
            cursor.execute("SELECT nextval('customers_customer_id_seq') AS seq;")
            seq = cursor.fetchone()["seq"]

        query = """
            INSERT INTO customers (
                customer_id, user_id, customer_number, name, email, phone, city, is_active, kyc_status, created_at
            )
            VALUES (%s, %s, %s, %s, LOWER(%s), %s, %s, TRUE, 'VERIFIED', CURRENT_TIMESTAMP)
            RETURNING customer_id, user_id, customer_number, name, email, phone, city, is_active, kyc_status, created_at;
        """
        cursor.execute(query, (seq, user_id, customer_number, name.strip(), email.strip(), phone, city))
        res = dict(cursor.fetchone())

        # Also sync name, phone, city to users table
        cursor.execute(
            """
            UPDATE users 
            SET name = %s, phone = %s, city = %s, updated_at = CURRENT_TIMESTAMP 
            WHERE user_id = %s;
            """,
            (name.strip(), phone, city, user_id),
        )
        return res


def get_customer_by_id(customer_id: int) -> Optional[Dict[str, Any]]:
    """
    Fetch customer record by customer_id including creator name and address.
    """
    query = """
        SELECT 
            c.customer_id,
            c.user_id,
            c.customer_number,
            c.name,
            c.email,
            c.phone,
            c.city,
            u.address,
            c.kyc_status,
            c.is_active,
            c.created_at,
            cb.name AS created_by
        FROM customers c
        LEFT JOIN users u ON c.user_id = u.user_id
        LEFT JOIN users cb ON u.created_by = cb.user_id
        WHERE c.customer_id = %s;
    """
    with get_db_cursor() as cursor:
        cursor.execute(query, (customer_id,))
        result = cursor.fetchone()
        return dict(result) if result else None


def get_customer_by_user_id(user_id: int) -> Optional[Dict[str, Any]]:
    """
    Fetch customer record associated with a given user_id.
    """
    query = """
        SELECT 
            c.customer_id,
            c.user_id,
            c.customer_number,
            c.name,
            c.email,
            c.phone,
            c.city,
            u.address,
            c.kyc_status,
            c.is_active,
            c.created_at,
            cb.name AS created_by
        FROM customers c
        LEFT JOIN users u ON c.user_id = u.user_id
        LEFT JOIN users cb ON u.created_by = cb.user_id
        WHERE c.user_id = %s;
    """
    with get_db_cursor() as cursor:
        cursor.execute(query, (user_id,))
        result = cursor.fetchone()
        return dict(result) if result else None


def list_customers(
    search: Optional[str] = None,
    status: str = "active",
    sort_by: str = "created_at",
    sort_dir: str = "desc",
    limit: int = 20,
    offset: int = 0,
) -> Tuple[int, List[Dict[str, Any]]]:
    """
    Retrieve paginated customer listing with total count and account metrics.
    Executes a single aggregate query without N+1 lookups.
    """
    conditions = []
    params: List[Any] = []

    # Status filter: active | inactive | all
    if status.lower() == "active":
        conditions.append("c.is_active = TRUE")
    elif status.lower() == "inactive":
        conditions.append("c.is_active = FALSE")

    # Search filter across name, email, phone, and customer_number
    if search and search.strip():
        search_escaped = search.strip().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        pattern = f"%{search_escaped}%"
        conditions.append(
            "(c.name ILIKE %s OR c.email ILIKE %s OR COALESCE(c.phone, '') ILIKE %s OR COALESCE(c.customer_number, '') ILIKE %s)"
        )
        params.extend([pattern, pattern, pattern, pattern])

    where_clause = f"WHERE {' AND '.join(conditions)}" if conditions else ""

    # Whitelist-based sort column mapping
    sort_column_map = {
        "name": "c.name",
        "created_at": "c.created_at",
    }
    safe_sort_col = sort_column_map.get(sort_by.lower(), "c.created_at")
    safe_sort_dir = "ASC" if sort_dir.lower() == "asc" else "DESC"

    query = f"""
        SELECT 
            c.customer_id,
            c.user_id,
            c.customer_number,
            c.name,
            c.email,
            c.phone,
            c.city,
            u.address,
            c.kyc_status,
            c.is_active,
            c.created_at,
            cb.name AS created_by,
            COUNT(a.account_id) AS account_count,
            COUNT(*) OVER() AS total_count
        FROM customers c
        LEFT JOIN users u ON c.user_id = u.user_id
        LEFT JOIN users cb ON u.created_by = cb.user_id
        LEFT JOIN accounts a ON c.customer_id = a.customer_id
        {where_clause}
        GROUP BY c.customer_id, c.user_id, c.customer_number, c.name, c.email, c.phone, c.city, u.address, c.kyc_status, c.is_active, c.created_at, cb.name
        ORDER BY {safe_sort_col} {safe_sort_dir}, c.customer_id DESC
        LIMIT %s OFFSET %s;
    """
    params.extend([limit, offset])

    with get_db_cursor() as cursor:
        cursor.execute(query, tuple(params))
        rows = cursor.fetchall()
        if rows:
            total = rows[0]["total_count"]
            items = [dict(row) for row in rows]
        else:
            items = []
            if offset == 0:
                total = 0
            else:
                count_query = f"SELECT COUNT(*) AS total FROM customers c {where_clause};"
                count_params = params[:-2]
                cursor.execute(count_query, tuple(count_params))
                total = cursor.fetchone()["total"]

        return total, items


def update_customer(
    customer_id: int,
    name: Optional[str] = None,
    email: Optional[str] = None,
    phone: Optional[str] = None,
    city: Optional[str] = None,
    address: Optional[str] = None,
    is_active: Optional[bool] = None,
) -> Optional[Dict[str, Any]]:
    """
    Update customer profile fields using parameterized SQL and synchronize users table.
    """
    updates = []
    params: List[Any] = []

    if name is not None:
        updates.append("name = %s")
        params.append(name.strip())

    if email is not None:
        updates.append("email = LOWER(%s)")
        params.append(email.strip())

    if phone is not None:
        updates.append("phone = %s")
        params.append(phone.strip() if phone else None)

    if city is not None:
        updates.append("city = %s")
        params.append(city.strip() if city else None)

    if is_active is not None:
        updates.append("is_active = %s")
        params.append(is_active)

    with get_db_cursor(commit=True) as cursor:
        if updates:
            params.append(customer_id)
            query = f"""
                UPDATE customers
                SET {', '.join(updates)}
                WHERE customer_id = %s
                RETURNING customer_id, user_id, customer_number, name, email, phone, city, is_active, kyc_status, created_at;
            """
            cursor.execute(query, tuple(params))
            result = cursor.fetchone()
            if not result:
                return None
            customer_data = dict(result)
        else:
            customer_data = get_customer_by_id(customer_id)
            if not customer_data:
                return None

        # Synchronize updates to linked users table
        user_updates = []
        user_params: List[Any] = []
        if name is not None:
            user_updates.append("name = %s")
            user_params.append(name.strip())
        if email is not None:
            user_updates.append("email = LOWER(%s)")
            user_params.append(email.strip())
        if phone is not None:
            user_updates.append("phone = %s")
            user_params.append(phone.strip() if phone else None)
        if city is not None:
            user_updates.append("city = %s")
            user_params.append(city.strip() if city else None)
        if address is not None:
            user_updates.append("address = %s")
            user_params.append(address.strip() if address else None)

        if user_updates:
            user_updates.append("updated_at = CURRENT_TIMESTAMP")
            user_params.append(customer_data["user_id"])
            user_query = f"""
                UPDATE users
                SET {', '.join(user_updates)}
                WHERE user_id = %s;
            """
            cursor.execute(user_query, tuple(user_params))

        # Attach creator name and address
        cursor.execute(
            """
            SELECT u.address, cb.name AS created_by
            FROM users u
            LEFT JOIN users cb ON u.created_by = cb.user_id
            WHERE u.user_id = %s;
            """,
            (customer_data["user_id"],),
        )
        user_info = cursor.fetchone()
        if user_info:
            customer_data["address"] = user_info["address"]
            customer_data["created_by"] = user_info["created_by"]

        return customer_data


def soft_delete_customer(customer_id: int) -> bool:
    """
    Soft-delete a customer by setting is_active = FALSE.
    Never removes rows from the database.
    """
    query = """
        UPDATE customers
        SET is_active = FALSE
        WHERE customer_id = %s
        RETURNING customer_id;
    """
    with get_db_cursor(commit=True) as cursor:
        cursor.execute(query, (customer_id,))
        result = cursor.fetchone()
        return result is not None


def deactivate_customer_tx(customer_id: int, actor_id: Optional[int] = None) -> Dict[str, Any]:
    """
    ACID transaction: locks customer and linked user.
    Refuses deactivation if customer has any account with status != 'CLOSED'.
    Sets customers.is_active = FALSE, users.is_active = FALSE,
    revokes all active refresh tokens.
    NEVER hard deletes rows.
    """
    with get_db_cursor(commit=True) as cursor:
        cursor.execute(
            "SELECT customer_id, user_id, customer_number, name, is_active FROM customers WHERE customer_id = %s FOR UPDATE;",
            (customer_id,),
        )
        cust = cursor.fetchone()
        if not cust:
            raise LookupError("Customer not found")

        # Check for open accounts
        cursor.execute(
            "SELECT COUNT(*) AS count FROM accounts WHERE customer_id = %s AND status != 'CLOSED';",
            (customer_id,),
        )
        open_count = cursor.fetchone()["count"]
        if open_count > 0:
            raise ValueError(f"Close all accounts first. Open accounts: {open_count}")

        # Deactivate customer profile
        cursor.execute("UPDATE customers SET is_active = FALSE WHERE customer_id = %s;", (customer_id,))

        # Deactivate linked user login and revoke tokens
        user_id = cust["user_id"]
        if user_id:
            cursor.execute(
                """
                UPDATE users
                SET is_active = FALSE,
                    deactivated_at = CURRENT_TIMESTAMP,
                    deactivated_by = %s,
                    updated_at = CURRENT_TIMESTAMP,
                    updated_by = %s
                WHERE user_id = %s;
                """,
                (actor_id, actor_id, user_id),
            )
            cursor.execute(
                "UPDATE refresh_tokens SET revoked = TRUE WHERE user_id = %s AND revoked = FALSE;",
                (user_id,),
            )

        return dict(cust)


def reactivate_customer_tx(customer_id: int, actor_id: Optional[int] = None) -> Dict[str, Any]:
    """
    ACID transaction: locks customer and linked user.
    Sets customers.is_active = TRUE, users.is_active = TRUE,
    while accounts stay CLOSED.
    """
    with get_db_cursor(commit=True) as cursor:
        cursor.execute(
            "SELECT customer_id, user_id, customer_number, name, is_active FROM customers WHERE customer_id = %s FOR UPDATE;",
            (customer_id,),
        )
        cust = cursor.fetchone()
        if not cust:
            raise LookupError("Customer not found")

        cursor.execute("UPDATE customers SET is_active = TRUE WHERE customer_id = %s;", (customer_id,))

        user_id = cust["user_id"]
        if user_id:
            cursor.execute(
                """
                UPDATE users
                SET is_active = TRUE,
                    deactivated_at = NULL,
                    deactivated_by = NULL,
                    updated_at = CURRENT_TIMESTAMP,
                    updated_by = %s
                WHERE user_id = %s;
                """,
                (actor_id, user_id),
            )

        return dict(cust)
