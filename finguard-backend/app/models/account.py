"""
FinGuard Account Model.
Pure parameterized SQL execution.
ACID transactions with row-level locks (SELECT ... FOR UPDATE) for freeze, unfreeze, and close.
"""

from decimal import Decimal
import secrets
from typing import Any, Dict, List, Optional
from app.config.constants import MAX_ACCOUNTS_PER_TYPE
from app.models.db import get_db_cursor


def generate_unique_account_number(max_attempts: int = 10) -> str:
    """
    Generate a cryptographically random, unique 12-digit account number.
    Retries up to max_attempts in the rare event of collision.
    """
    with get_db_cursor() as cursor:
        for _ in range(max_attempts):
            account_number = str(secrets.randbelow(900000000000) + 100000000000)
            cursor.execute("SELECT 1 FROM accounts WHERE account_number = %s;", (account_number,))
            if cursor.fetchone() is None:
                return account_number
    raise RuntimeError("Failed to generate a unique account number after multiple attempts.")


def create_account(
    account_number: str,
    customer_id: int,
    account_type: str,
    nickname: Optional[str] = None,
    created_by: Optional[int] = None,
) -> Dict[str, Any]:
    """
    Create a new account starting with a 0.00 balance and ACTIVE status.
    Stores created_by from the authenticated creator user.
    """
    query = """
        INSERT INTO accounts (account_number, customer_id, account_type, nickname, balance, status, is_active, created_by)
        VALUES (%s, %s, %s, %s, 0.00, 'ACTIVE', TRUE, %s)
        RETURNING account_id, account_number, customer_id, account_type, nickname, balance,
                  status, is_active, freeze_reason, frozen_by, created_by, closed_at, closed_by, created_at, updated_at;
    """
    with get_db_cursor(commit=True) as cursor:
        cursor.execute(query, (account_number, customer_id, account_type, nickname, created_by))
        return dict(cursor.fetchone())


def get_account_by_id(account_id: int) -> Optional[Dict[str, Any]]:
    """
    Fetch an account record by its primary key ID with customer details.
    """
    query = """
        SELECT a.account_id, a.account_number, a.customer_id, c.name AS customer_name, c.customer_number,
               a.account_type, a.nickname, a.balance, a.status, a.is_active, a.freeze_reason,
               a.frozen_by, a.created_by, a.closed_at, a.closed_by, a.created_at, a.updated_at
        FROM accounts a
        LEFT JOIN customers c ON a.customer_id = c.customer_id
        WHERE a.account_id = %s;
    """
    with get_db_cursor() as cursor:
        cursor.execute(query, (account_id,))
        result = cursor.fetchone()
        return dict(result) if result else None


def count_customer_accounts_by_type(customer_id: int, account_type: str) -> int:
    """
    Count non-closed accounts of a given type for a customer.
    """
    query = """
        SELECT COUNT(*) AS count
        FROM accounts
        WHERE customer_id = %s AND account_type = %s AND status != 'CLOSED';
    """
    with get_db_cursor() as cursor:
        cursor.execute(query, (customer_id, account_type))
        row = cursor.fetchone()
        return row["count"] if row else 0


def get_accounts_by_customer_id(customer_id: int) -> List[Dict[str, Any]]:
    """
    Fetch all accounts belonging to a specific customer record.
    """
    query = """
        SELECT account_id, account_number, customer_id, account_type, nickname, balance,
               status, is_active, freeze_reason, frozen_by, created_by, closed_at, closed_by, created_at, updated_at
        FROM accounts
        WHERE customer_id = %s
        ORDER BY account_id ASC;
    """
    with get_db_cursor() as cursor:
        cursor.execute(query, (customer_id,))
        return [dict(row) for row in cursor.fetchall()]


def list_accounts(
    customer_id: Optional[int] = None,
    status: Optional[str] = None,
    account_type: Optional[str] = None,
    search: Optional[str] = None,
    limit: int = 20,
    offset: int = 0,
) -> List[Dict[str, Any]]:
    """
    Retrieve a filtered, paginated list of accounts with raw parameterized SQL.
    Supports filtering by customer_id, status, account_type, and search.
    """
    conditions = []
    params: List[Any] = []

    if customer_id is not None:
        conditions.append("a.customer_id = %s")
        params.append(customer_id)

    if status:
        conditions.append("a.status = %s")
        params.append(status.strip().upper())

    if account_type:
        conditions.append("a.account_type = %s")
        params.append(account_type.strip().upper())

    if search:
        search_pattern = f"%{search.strip().lower()}%"
        conditions.append(
            "(a.account_number LIKE %s OR LOWER(COALESCE(a.nickname, '')) LIKE %s "
            "OR LOWER(COALESCE(c.name, '')) LIKE %s OR LOWER(COALESCE(c.customer_number, '')) LIKE %s)"
        )
        params.extend([search_pattern, search_pattern, search_pattern, search_pattern])

    where_clause = f"WHERE {' AND '.join(conditions)}" if conditions else ""
    query = f"""
        SELECT a.account_id, a.account_number, a.customer_id, c.name AS customer_name, c.customer_number,
               a.account_type, a.nickname, a.balance, a.status, a.is_active, a.freeze_reason,
               a.frozen_by, a.created_by, a.closed_at, a.closed_by, a.created_at, a.updated_at
        FROM accounts a
        LEFT JOIN customers c ON a.customer_id = c.customer_id
        {where_clause}
        ORDER BY a.account_id ASC
        LIMIT %s OFFSET %s;
    """
    params.extend([limit, offset])

    with get_db_cursor() as cursor:
        cursor.execute(query, tuple(params))
        return [dict(row) for row in cursor.fetchall()]


def update_account_info(
    account_id: int,
    nickname: Optional[str] = None,
    account_type: Optional[str] = None,
) -> Optional[Dict[str, Any]]:
    """
    Update only allowed metadata: nickname and account_type.
    Never alters balance, status, account_number, customer_id, or created_by.
    """
    updates = ["updated_at = NOW()"]
    params: List[Any] = []

    if nickname is not None:
        updates.append("nickname = %s")
        params.append(nickname.strip() if nickname else None)

    if account_type is not None:
        updates.append("account_type = %s")
        params.append(account_type.strip().upper())

    params.append(account_id)
    query = f"""
        UPDATE accounts
        SET {', '.join(updates)}
        WHERE account_id = %s
        RETURNING account_id, account_number, customer_id, account_type, nickname, balance,
                  status, is_active, freeze_reason, frozen_by, created_by, closed_at, closed_by, created_at, updated_at;
    """
    with get_db_cursor(commit=True) as cursor:
        cursor.execute(query, tuple(params))
        result = cursor.fetchone()
        return dict(result) if result else None


def freeze_account_tx(account_id: int, reason: str, user_id: int) -> Dict[str, Any]:
    """
    Freeze an account in a single ACID transaction with row-level locking.
    Validates that current status is ACTIVE; raises ValueError otherwise.
    """
    with get_db_cursor(commit=True) as cursor:
        cursor.execute("SELECT * FROM accounts WHERE account_id = %s FOR UPDATE;", (account_id,))
        account = cursor.fetchone()
        if not account:
            raise LookupError("Account not found")

        current_status = account["status"]
        if current_status != "ACTIVE":
            raise ValueError(f"Cannot freeze account with status '{current_status}'. Only active accounts can be frozen.")

        update_query = """
            UPDATE accounts
            SET status = 'FROZEN',
                freeze_reason = %s,
                frozen_by = %s,
                updated_at = NOW()
            WHERE account_id = %s
            RETURNING account_id, account_number, customer_id, account_type, nickname, balance,
                      status, is_active, freeze_reason, frozen_by, created_by, closed_at, closed_by, created_at, updated_at;
        """
        cursor.execute(update_query, (reason.strip(), user_id, account_id))
        return dict(cursor.fetchone())


def unfreeze_account_tx(account_id: int, user_id: int) -> Dict[str, Any]:
    """
    Unfreeze an account in a single ACID transaction with row-level locking.
    Validates that current status is FROZEN; raises ValueError otherwise.
    """
    with get_db_cursor(commit=True) as cursor:
        cursor.execute("SELECT * FROM accounts WHERE account_id = %s FOR UPDATE;", (account_id,))
        account = cursor.fetchone()
        if not account:
            raise LookupError("Account not found")

        current_status = account["status"]
        if current_status != "FROZEN":
            raise ValueError(f"Cannot unfreeze account with status '{current_status}'. Only frozen accounts can be unfrozen.")

        update_query = """
            UPDATE accounts
            SET status = 'ACTIVE',
                freeze_reason = NULL,
                frozen_by = NULL,
                updated_at = NOW()
            WHERE account_id = %s
            RETURNING account_id, account_number, customer_id, account_type, nickname, balance,
                      status, is_active, freeze_reason, frozen_by, created_by, closed_at, closed_by, created_at, updated_at;
        """
        cursor.execute(update_query, (account_id,))
        return dict(cursor.fetchone())


def close_account_tx(account_id: int, user_id: int) -> Dict[str, Any]:
    """
    Close an account in a single ACID transaction with row-level locking.
    Enforces that balance is exactly 0.00 and status is not CLOSED.
    Soft delete: sets status = CLOSED, is_active = FALSE. Never DELETE rows.
    """
    with get_db_cursor(commit=True) as cursor:
        cursor.execute("SELECT * FROM accounts WHERE account_id = %s FOR UPDATE;", (account_id,))
        account = cursor.fetchone()
        if not account:
            raise LookupError("Account not found")

        current_status = account["status"]
        if current_status == "CLOSED":
            raise ValueError("Account is already closed.")

        current_balance = Decimal(str(account["balance"]))
        if current_balance != Decimal("0.00"):
            raise ValueError(f"Balance must be zero before closing. Current balance: ₹{current_balance:.2f}")

        update_query = """
            UPDATE accounts
            SET status = 'CLOSED',
                is_active = FALSE,
                closed_at = NOW(),
                closed_by = %s,
                updated_at = NOW()
            WHERE account_id = %s
            RETURNING account_id, account_number, customer_id, account_type, nickname, balance,
                      status, is_active, freeze_reason, frozen_by, created_by, closed_at, closed_by, created_at, updated_at;
        """
        cursor.execute(update_query, (user_id, account_id))
        return dict(cursor.fetchone())


def reopen_account_tx(account_id: int, reason: str, user_id: int) -> Dict[str, Any]:
    """
    Reopen a closed account in a single ACID transaction with row-level locking.
    Validates that current status is CLOSED; customer is active; per-type limit not exceeded.
    Sets status = ACTIVE, is_active = TRUE, clears closed_at and closed_by.
    """
    with get_db_cursor(commit=True) as cursor:
        cursor.execute("SELECT * FROM accounts WHERE account_id = %s FOR UPDATE;", (account_id,))
        account = cursor.fetchone()
        if not account:
            raise LookupError("Account not found")

        current_status = account["status"]
        if current_status != "CLOSED":
            raise ValueError("Only closed accounts can be reopened.")

        # Check customer active status
        cursor.execute("""
            SELECT c.customer_id, c.is_active, u.is_active AS user_active
            FROM customers c
            JOIN users u ON c.user_id = u.user_id
            WHERE c.customer_id = %s
            FOR UPDATE;
        """, (account["customer_id"],))
        customer_info = cursor.fetchone()
        if not customer_info or not customer_info["is_active"] or not customer_info["user_active"]:
            raise ValueError("Cannot reopen account for an inactive customer.")

        # Check per-type account limit
        cursor.execute("""
            SELECT COUNT(*) AS count
            FROM accounts
            WHERE customer_id = %s AND account_type = %s AND status != 'CLOSED';
        """, (account["customer_id"], account["account_type"]))
        type_count = cursor.fetchone()["count"]
        if type_count >= MAX_ACCOUNTS_PER_TYPE:
            raise ValueError(f"Per-type account limit reached. Customer already has {type_count} active {account['account_type']} accounts (max {MAX_ACCOUNTS_PER_TYPE}).")

        update_query = """
            UPDATE accounts
            SET status = 'ACTIVE',
                is_active = TRUE,
                closed_at = NULL,
                closed_by = NULL,
                freeze_reason = NULL,
                frozen_by = NULL,
                updated_at = NOW()
            WHERE account_id = %s
            RETURNING account_id, account_number, customer_id, account_type, nickname, balance,
                      status, is_active, freeze_reason, frozen_by, created_by, closed_at, closed_by, created_at, updated_at;
        """
        cursor.execute(update_query, (account_id,))
        return dict(cursor.fetchone())
