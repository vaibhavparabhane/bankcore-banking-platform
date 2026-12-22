"""Parameterized PostgreSQL operations. A transfer commits all changes together."""
from decimal import Decimal
from fastapi import HTTPException
from psycopg2.extras import Json
from app.models.db import get_db_cursor
from app.schemas.ledger_schemas import TransferRequest
from app.utils.transaction import retry_posting


def list_entries(account_id: int, limit: int, offset: int, start=None, end=None, direction=None, search=None):
    filters = ["l.account_id = %s", "t.status = 'COMPLETED'"]
    params = [account_id]
    if start:
        filters.append("l.created_at >= %s::date")
        params.append(start)
    if end:
        filters.append("l.created_at < (%s::date + INTERVAL '1 day')")
        params.append(end)
    if direction == "CREDIT":
        filters.append("l.delta > 0")
    elif direction == "DEBIT":
        filters.append("l.delta < 0")
    if search:
        filters.append("(t.reference ILIKE %s OR COALESCE(t.description, '') ILIKE %s)")
        params.extend(["%" + search + "%", "%" + search + "%"])
    where = " AND ".join(filters)
    with get_db_cursor() as cur:
        cur.execute(f"""
            SELECT t.reference, t.txn_type, t.description, l.delta,
                   l.balance_after, l.created_at
            FROM ledger l JOIN transactions t ON t.txn_id = l.txn_id
            WHERE {where}
            ORDER BY l.created_at DESC, l.ledger_id DESC
            LIMIT %s OFFSET %s
        """, (*params, limit + 1, offset))
        rows = [dict(row) for row in cur.fetchall()]
        return {"entries": rows[:limit], "has_more": len(rows) > limit}


def recent_customer_activity(user_id: int, limit: int = 10):
    with get_db_cursor() as cur:
        # Scope to the signed-in customer's own accounts. Do not expose a counterparty ID.
        cur.execute("""
            SELECT t.reference, t.txn_type, t.description, l.delta, l.balance_after,
                   l.created_at, a.account_id, RIGHT(a.account_number, 4) AS account_last4
            FROM ledger l JOIN transactions t ON t.txn_id = l.txn_id
            JOIN accounts a ON a.account_id = l.account_id
            JOIN customers c ON c.customer_id = a.customer_id
            WHERE c.user_id = %s AND t.status = 'COMPLETED'
            ORDER BY l.created_at DESC, l.ledger_id DESC LIMIT %s
        """, (user_id, limit))
        return [dict(row) for row in cur.fetchall()]

def _posting_checkpoint(stage, cursor):
    """Private inert checkpoint, patched only by offline/live integration tests.

    No HTTP endpoint, configuration or request field can trigger this hook.
    """
    return None


@retry_posting
def transfer_between_own_accounts(user_id: int, body: TransferRequest):
    source_id, target_id = body.source_account_id, body.destination_account_id
    if source_id == target_id:
        raise HTTPException(422, "Choose two different accounts.")
    reference = f"FG-{body.request_id}"
    amount = body.amount
    with get_db_cursor(commit=True, durable=True) as cur:
        # Serialize replays before any account locks, even for concurrent requests.
        cur.execute("SELECT pg_advisory_xact_lock(hashtext(%s))", (reference,))
        cur.execute("""
            SELECT a.account_id, a.balance, a.status, a.is_active
            FROM accounts a JOIN customers c ON c.customer_id = a.customer_id
            JOIN users u ON u.user_id = c.user_id
            WHERE a.account_id IN (%s, %s) AND c.user_id = %s
              AND c.is_active AND u.is_active
            ORDER BY a.account_id ASC FOR UPDATE OF a, c, u
        """, (source_id, target_id, user_id))
        accounts = {row["account_id"]: row for row in cur.fetchall()}
        if len(accounts) != 2:
            raise HTTPException(404, "Account not found or unavailable.")
        cur.execute("""
            SELECT reference, source_account_id, destination_account_id, amount,
                   created_at, status, txn_type
            FROM transactions WHERE reference = %s
        """, (reference,))
        existing = cur.fetchone()
        if existing:
            if (existing["source_account_id"], existing["destination_account_id"],
                existing["amount"], existing["txn_type"], existing["status"]) != (
                    source_id, target_id, amount, "TRANSFER", "COMPLETED"):
                raise HTTPException(409, "This request ID is already in use.")
            return dict(existing)
        if any(a["status"] != "ACTIVE" or not a["is_active"] for a in accounts.values()):
            raise HTTPException(409, "Both accounts must be active.")
        if accounts[source_id]["balance"] < amount:
            raise HTTPException(409, "Insufficient balance in the source account.")
        balances = {
            source_id: accounts[source_id]["balance"] - amount,
            target_id: accounts[target_id]["balance"] + amount,
        }
        if balances[target_id] > Decimal("9999999999999.99"):
            raise HTTPException(409, "The destination balance would exceed the account limit.")
        cur.execute("""
            INSERT INTO transactions
                (reference, source_account_id, destination_account_id, amount, txn_type, status, description)
            VALUES (%s, %s, %s, %s, 'TRANSFER', 'COMPLETED', 'Transfer between own accounts')
            RETURNING txn_id, reference, amount, status, created_at
        """, (reference, source_id, target_id, amount))
        receipt = dict(cur.fetchone())
        # Both account rows are already locked in ascending ID order.
        # Post the actual debit first, even if the source ID is higher.
        for account_id in (source_id, target_id):
            cur.execute("UPDATE accounts SET balance = %s, updated_at = CURRENT_TIMESTAMP WHERE account_id = %s",
                        (balances[account_id], account_id))
            _posting_checkpoint("after_debit" if account_id == source_id else "after_credit", cur)
        for account_id in (source_id, target_id):
            delta = -amount if account_id == source_id else amount
            cur.execute("""
                INSERT INTO ledger (txn_id, account_id, delta, balance_after)
                VALUES (%s, %s, %s, %s)
            """, (receipt["txn_id"], account_id, delta, balances[account_id]))
            _posting_checkpoint("after_ledger", cur)
        cur.execute("""
            INSERT INTO audit_logs (user_id, action, details)
            VALUES (%s, 'ACCOUNT_TRANSFER', %s)
        """, (user_id, Json({"reference": reference, "source_account_id": source_id,
                            "destination_account_id": target_id, "amount": str(amount)})))
        _posting_checkpoint("before_commit", cur)
        return receipt


@retry_posting
def post_cash(actor_id, body):
    """Post classroom counter cash to the existing customer account ledger atomically.

    Actual physical cash handling is outside this simulation. Officer permissions are
    checked on the route; this model validates the customer account and exact amount.
    """
    reference = f"FG-C-{actor_id}-{body.request_id}"
    amount = body.amount
    description = body.description.strip()
    if len(description) < 3:
        raise HTTPException(422, "Enter a cash voucher reference or reason.")
    credit = body.txn_type == "DEPOSIT"
    source = None if credit else body.account_id
    destination = body.account_id if credit else None
    with get_db_cursor(commit=True, durable=True) as cur:
        cur.execute("SELECT pg_advisory_xact_lock(hashtext(%s))", (reference,))
        cur.execute("""
            SELECT a.account_id, a.balance, a.status, a.is_active, c.is_active AS customer_active,
                   u.is_active AS user_active
            FROM accounts a JOIN customers c ON c.customer_id = a.customer_id
            JOIN users u ON u.user_id = c.user_id
            WHERE a.account_id = %s ORDER BY a.account_id ASC FOR UPDATE OF a, c, u
        """, (body.account_id,))
        account = cur.fetchone()
        if not account:
            raise HTTPException(404, "Account not found.")
        cur.execute("""
            SELECT reference, source_account_id, destination_account_id, amount,
                   description, created_at, status, txn_type
            FROM transactions WHERE reference = %s
        """, (reference,))
        existing = cur.fetchone()
        if existing:
            if (existing["source_account_id"], existing["destination_account_id"],
                existing["amount"], existing["txn_type"], existing["status"], existing["description"]) != (
                    source, destination, amount, body.txn_type, "COMPLETED", description):
                raise HTTPException(409, "This request ID is already in use.")
            return dict(existing)
        if account["status"] != "ACTIVE" or not all(account[k] for k in (
            "is_active", "customer_active", "user_active")):
            raise HTTPException(409, "Account and customer must be active.")
        delta = amount if credit else -amount
        balance = account["balance"] + delta
        if balance < 0:
            raise HTTPException(409, "Insufficient available balance.")
        if balance > Decimal("9999999999999.99"):
            raise HTTPException(409, "Account balance limit exceeded.")
        cur.execute("""
            INSERT INTO transactions
                (reference, source_account_id, destination_account_id, amount, txn_type, status, description)
            VALUES (%s, %s, %s, %s, %s, 'COMPLETED', %s)
            RETURNING txn_id, reference, amount, status, created_at
        """, (reference, source, destination, amount, body.txn_type, description))
        receipt = dict(cur.fetchone())
        cur.execute("UPDATE accounts SET balance = %s, updated_at = CURRENT_TIMESTAMP WHERE account_id = %s",
                    (balance, body.account_id))
        _posting_checkpoint("after_credit" if credit else "after_debit", cur)
        cur.execute("""
            INSERT INTO ledger (txn_id, account_id, delta, balance_after)
            VALUES (%s, %s, %s, %s)
        """, (receipt["txn_id"], body.account_id, delta, balance))
        _posting_checkpoint("after_ledger", cur)
        cur.execute("""
            INSERT INTO audit_logs (user_id, action, details)
            VALUES (%s, %s, %s)
        """, (actor_id, "CASH_" + body.txn_type, Json({
            "reference": reference, "account_id": body.account_id, "amount": str(amount)
        })))
        _posting_checkpoint("before_commit", cur)
        return receipt
