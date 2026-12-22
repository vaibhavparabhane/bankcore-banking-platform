"""
FinGuard Dashboard Model.
Database aggregation queries and metric reporting.
ACID-safe read operations using parameterized SQL, indexed columns, and SQL aggregates.
No full-table loading into memory.
"""

from decimal import Decimal
from typing import Any, Dict, List, Optional
from app.models.db import get_db_cursor


def get_admin_dashboard_metrics() -> Dict[str, Any]:
    """
    Compute aggregate metrics for Administrator dashboard.
    Security: Only aggregates and high-level metadata are queried. Sensitive details
    like passwords, hashes, and detailed audit state transitions are excluded.
    """
    with get_db_cursor() as cursor:
        # 1. Users by role
        cursor.execute("""
            SELECT r.name, COUNT(u.user_id) AS count
            FROM roles r
            LEFT JOIN users u ON r.role_id = u.role_id
            WHERE r.name IN ('ADMIN', 'BANK_OFFICER', 'CUSTOMER')
            GROUP BY r.name;
        """)
        users_by_role = {"ADMIN": 0, "BANK_OFFICER": 0, "CUSTOMER": 0}
        for row in cursor.fetchall():
            users_by_role[row["name"]] = row["count"]

        # 2. Users active, inactive, and locked
        cursor.execute("""
            SELECT 
                COUNT(*) FILTER (WHERE is_active = TRUE) AS active_count,
                COUNT(*) FILTER (WHERE is_active = FALSE) AS inactive_count,
                COUNT(*) FILTER (WHERE locked_until IS NOT NULL AND locked_until > CURRENT_TIMESTAMP) AS locked_count
            FROM users;
        """)
        user_counts = cursor.fetchone()
        users_active = user_counts["active_count"] if user_counts else 0
        users_inactive = user_counts["inactive_count"] if user_counts else 0
        locked_users = user_counts["locked_count"] if user_counts else 0

        # 3. Customers total and active
        cursor.execute("""
            SELECT 
                COUNT(*) AS total_count,
                COUNT(*) FILTER (WHERE is_active = TRUE) AS active_count
            FROM customers;
        """)
        cust_counts = cursor.fetchone()
        customers_total = cust_counts["total_count"] if cust_counts else 0
        customers_active = cust_counts["active_count"] if cust_counts else 0

        # 4. Accounts by status
        cursor.execute("""
            SELECT status, COUNT(*) AS count
            FROM accounts
            GROUP BY status;
        """)
        accounts_by_status = {"ACTIVE": 0, "FROZEN": 0, "CLOSED": 0}
        for row in cursor.fetchall():
            if row["status"] in accounts_by_status:
                accounts_by_status[row["status"]] = row["count"]

        # 5. Accounts by type
        cursor.execute("""
            SELECT account_type, COUNT(*) AS count
            FROM accounts
            GROUP BY account_type;
        """)
        accounts_by_type = {"SAVINGS": 0, "CURRENT": 0}
        for row in cursor.fetchall():
            if row["account_type"] in accounts_by_type:
                accounts_by_type[row["account_type"]] = row["count"]

        # 6. Accounts opened last 7 days (guaranteed exactly 7 days with zero fill)
        cursor.execute("""
            WITH days AS (
                SELECT generate_series(
                    CURRENT_DATE - INTERVAL '6 days',
                    CURRENT_DATE,
                    INTERVAL '1 day'
                )::date AS day
            )
            SELECT d.day::text AS date, COUNT(a.account_id) AS count
            FROM days d
            LEFT JOIN accounts a ON a.created_at::date = d.day
            GROUP BY d.day
            ORDER BY d.day ASC;
        """)
        accounts_opened_last_7_days = [dict(r) for r in cursor.fetchall()]

        # 7. Recent 5 users
        cursor.execute("""
            SELECT 
                u.name, 
                r.name AS role, 
                u.created_at, 
                creator.name AS created_by_name
            FROM users u
            JOIN roles r ON u.role_id = r.role_id
            LEFT JOIN users creator ON u.created_by = creator.user_id
            WHERE r.name IN ('ADMIN', 'BANK_OFFICER', 'CUSTOMER') AND u.is_active = TRUE
            ORDER BY u.created_at DESC, u.user_id DESC
            LIMIT 5;
        """)
        recent_users = [dict(r) for r in cursor.fetchall()]

        # 8. Recent 5 activity logs (security: no before/after values included)
        cursor.execute("""
            SELECT 
                a.action,
                COALESCE(u.name, 'System') AS actor_name,
                COALESCE(
                    a.details->>'target_user_id',
                    a.details->>'target_email',
                    a.details->>'account_number',
                    a.details->>'customer_number',
                    a.details->>'email',
                    'N/A'
                ) AS target,
                a.created_at AS time
            FROM audit_logs a
            LEFT JOIN users u ON a.user_id = u.user_id
            ORDER BY a.created_at DESC, a.log_id DESC
            LIMIT 5;
        """)
        recent_activity = [dict(r) for r in cursor.fetchall()]

    return {
        "users_by_role": users_by_role,
        "users_active": users_active,
        "users_inactive": users_inactive,
        "locked_users": locked_users,
        "customers_total": customers_total,
        "customers_active": customers_active,
        "accounts_by_status": accounts_by_status,
        "accounts_by_type": accounts_by_type,
        "accounts_opened_last_7_days": accounts_opened_last_7_days,
        "recent_users": recent_users,
        "recent_activity": recent_activity,
    }


def get_officer_dashboard_metrics(officer_user_id: int) -> Dict[str, Any]:
    """
    Compute aggregate metrics for Bank Officer dashboard.
    Security: Scopes personal creation metrics to the authenticated officer's user_id.
    Account numbers are masked before presentation.
    """
    with get_db_cursor() as cursor:
        # 1. Customers total
        cursor.execute("SELECT COUNT(*) AS total FROM customers;")
        row = cursor.fetchone()
        customers_total = row["total"] if row else 0

        # 2. Customers created by me
        cursor.execute("""
            SELECT COUNT(*) AS count
            FROM customers c
            JOIN users u ON c.user_id = u.user_id
            WHERE u.created_by = %s;
        """, (officer_user_id,))
        row = cursor.fetchone()
        customers_created_by_me = row["count"] if row else 0

        # 3. Accounts opened by me
        cursor.execute("""
            SELECT COUNT(*) AS count
            FROM accounts
            WHERE created_by = %s;
        """, (officer_user_id,))
        row = cursor.fetchone()
        accounts_opened_by_me = row["count"] if row else 0

        # 4. Accounts by status
        cursor.execute("""
            SELECT status, COUNT(*) AS count
            FROM accounts
            GROUP BY status;
        """)
        accounts_by_status = {"ACTIVE": 0, "FROZEN": 0, "CLOSED": 0}
        for r in cursor.fetchall():
            if r["status"] in accounts_by_status:
                accounts_by_status[r["status"]] = r["count"]

        # 5. Accounts by type
        cursor.execute("""
            SELECT account_type, COUNT(*) AS count
            FROM accounts
            GROUP BY account_type;
        """)
        accounts_by_type = {"SAVINGS": 0, "CURRENT": 0}
        for r in cursor.fetchall():
            if r["account_type"] in accounts_by_type:
                accounts_by_type[r["account_type"]] = r["count"]

        # 6. Customers without accounts (count and first 5)
        cursor.execute("""
            SELECT COUNT(*) AS count
            FROM customers c
            LEFT JOIN accounts a ON c.customer_id = a.customer_id
            WHERE a.account_id IS NULL;
        """)
        no_acc_count_row = cursor.fetchone()
        no_acc_count = no_acc_count_row["count"] if no_acc_count_row else 0

        cursor.execute("""
            SELECT c.name, c.customer_number
            FROM customers c
            LEFT JOIN accounts a ON c.customer_id = a.customer_id
            WHERE a.account_id IS NULL
            ORDER BY c.created_at DESC, c.customer_id DESC
            LIMIT 5;
        """)
        no_acc_items = [dict(r) for r in cursor.fetchall()]

        # 7. Frozen accounts (count and first 5 with masked account number)
        cursor.execute("SELECT COUNT(*) AS count FROM accounts WHERE status = 'FROZEN';")
        frozen_count_row = cursor.fetchone()
        frozen_count = frozen_count_row["count"] if frozen_count_row else 0

        cursor.execute("""
            SELECT 
                c.name AS customer_name,
                a.account_number,
                COALESCE(a.freeze_reason, '') AS reason,
                a.updated_at AS frozen_at
            FROM accounts a
            JOIN customers c ON a.customer_id = c.customer_id
            WHERE a.status = 'FROZEN'
            ORDER BY a.updated_at DESC, a.account_id DESC
            LIMIT 5;
        """)
        frozen_items = []
        for r in cursor.fetchall():
            num = r["account_number"]
            masked = f"********{num[-4:]}" if len(num) >= 4 else num
            frozen_items.append({
                "customer_name": r["customer_name"],
                "masked_account_number": masked,
                "reason": r["reason"],
                "frozen_at": r["frozen_at"],
            })

        # 8. Recent 5 customers
        cursor.execute("""
            SELECT customer_id, user_id, name, email, phone, city, is_active, customer_number, kyc_status, created_at
            FROM customers
            ORDER BY created_at DESC, customer_id DESC
            LIMIT 5;
        """)
        recent_customers = [dict(r) for r in cursor.fetchall()]

    return {
        "customers_total": customers_total,
        "customers_created_by_me": customers_created_by_me,
        "accounts_opened_by_me": accounts_opened_by_me,
        "accounts_by_status": accounts_by_status,
        "accounts_by_type": accounts_by_type,
        "customers_without_accounts": {
            "count": no_acc_count,
            "items": no_acc_items,
        },
        "frozen_accounts": {
            "count": frozen_count,
            "items": frozen_items,
        },
        "recent_customers": recent_customers,
    }


def get_customer_dashboard_metrics(user_id: int) -> Dict[str, Any]:
    """
    Compute dashboard summary for a Customer (own data strictly isolated).
    Security: Access is parameterized strictly by the customer's authenticated user_id.
    Account numbers are masked and balances formatted to 2 decimals.
    """
    with get_db_cursor() as cursor:
        cursor.execute("""
            SELECT customer_id, user_id, name, city, customer_number, kyc_status, created_at
            FROM customers
            WHERE user_id = %s;
        """, (user_id,))
        customer = cursor.fetchone()

        if not customer:
            # Fallback for user without customer record
            cursor.execute("SELECT name, city, created_at FROM users WHERE user_id = %s;", (user_id,))
            user_row = cursor.fetchone() or {}
            return {
                "customer_number": None,
                "name": user_row.get("name"),
                "city": user_row.get("city"),
                "kyc_status": "PENDING",
                "member_since": user_row.get("created_at"),
                "accounts_count": 0,
                "accounts_by_type": {"SAVINGS": 0, "CURRENT": 0},
                "accounts_by_status": {"ACTIVE": 0, "FROZEN": 0, "CLOSED": 0},
                "total_balance": "0.00",
                "accounts": [],
            }

        cust_id = customer["customer_id"]

        # 1. Accounts count & total balance
        cursor.execute("""
            SELECT 
                COUNT(*) AS accounts_count,
                COALESCE(SUM(balance), 0.00) AS total_balance
            FROM accounts
            WHERE customer_id = %s;
        """, (cust_id,))
        acc_summary = cursor.fetchone()
        accounts_count = acc_summary["accounts_count"] if acc_summary else 0
        total_balance = acc_summary["total_balance"] if acc_summary else Decimal("0.00")

        # 2. Accounts by type
        cursor.execute("""
            SELECT account_type, COUNT(*) AS count
            FROM accounts
            WHERE customer_id = %s
            GROUP BY account_type;
        """, (cust_id,))
        accounts_by_type = {"SAVINGS": 0, "CURRENT": 0}
        for r in cursor.fetchall():
            if r["account_type"] in accounts_by_type:
                accounts_by_type[r["account_type"]] = r["count"]

        # 3. Accounts by status
        cursor.execute("""
            SELECT status, COUNT(*) AS count
            FROM accounts
            WHERE customer_id = %s
            GROUP BY status;
        """, (cust_id,))
        accounts_by_status = {"ACTIVE": 0, "FROZEN": 0, "CLOSED": 0}
        for r in cursor.fetchall():
            if r["status"] in accounts_by_status:
                accounts_by_status[r["status"]] = r["count"]

        # 4. List of own accounts
        cursor.execute("""
            SELECT 
                account_id,
                account_number,
                account_type,
                nickname,
                balance,
                status,
                created_at,
                (ROW_NUMBER() OVER (ORDER BY created_at ASC, account_id ASC) = 1) AS is_primary
            FROM accounts
            WHERE customer_id = %s
            ORDER BY created_at ASC, account_id ASC;
        """, (cust_id,))
        raw_accounts = cursor.fetchall()
        accounts_list = []
        for a in raw_accounts:
            num = a["account_number"]
            masked = f"********{num[-4:]}" if len(num) >= 4 else num
            accounts_list.append({
                "account_id": a["account_id"],
                "type": a["account_type"],
                "nickname": a["nickname"] or "",
                "masked_number": masked,
                "status": a["status"],
                "balance": f"{Decimal(str(a['balance'])):.2f}",
                "is_primary": bool(a["is_primary"]),
            })

    return {
        "customer_number": customer["customer_number"],
        "name": customer["name"],
        "city": customer["city"],
        "kyc_status": customer["kyc_status"],
        "member_since": customer["created_at"],
        "accounts_count": accounts_count,
        "accounts_by_type": accounts_by_type,
        "accounts_by_status": accounts_by_status,
        "total_balance": f"{Decimal(str(total_balance)):.2f}",
        "accounts": accounts_list,
    }
