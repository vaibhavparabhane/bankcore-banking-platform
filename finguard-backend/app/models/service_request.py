"""Role-scoped support queue and audited status changes."""
from fastapi import HTTPException
from psycopg2.extras import Json
from app.models.db import get_db_cursor

TRANSITIONS = {
    "SUBMITTED": {"IN_REVIEW", "REJECTED"},
    "IN_REVIEW": {"RESOLVED", "REJECTED"},
    "RESOLVED": set(),
    "REJECTED": set(),
}

def create_request(user_id, body):
    with get_db_cursor(commit=True) as cur:
        cur.execute("SELECT pg_advisory_xact_lock(hashtext(%s))", (str(body.client_request_id),))
        cur.execute("SELECT customer_id FROM customers WHERE user_id=%s AND is_active FOR UPDATE", (user_id,))
        customer = cur.fetchone()
        if not customer:
            raise HTTPException(404, "Active customer profile required.")
        customer_id = customer["customer_id"]
        cur.execute("""SELECT request_id, customer_id, account_id, kind, description, status, created_at, updated_at
            FROM service_requests WHERE client_request_id=%s""", (str(body.client_request_id),))
        existing = cur.fetchone()
        if existing:
            if (existing["customer_id"], existing["account_id"], existing["kind"], existing["description"]) != (
                    customer_id, body.account_id, body.kind, body.description):
                raise HTTPException(409, "Request ID already used.")
            return dict(existing)
        if body.kind in {"CHEQUE_BOOK", "TRANSACTION_QUERY"} and not body.account_id:
            raise HTTPException(422, "Choose the relevant account.")
        if body.account_id:
            cur.execute("SELECT status FROM accounts WHERE account_id=%s AND customer_id=%s",
                        (body.account_id, customer_id))
            account = cur.fetchone()
            if not account:
                raise HTTPException(404, "Account not found.")
            if body.kind == "CHEQUE_BOOK" and account["status"] != "ACTIVE":
                raise HTTPException(409, "Cheque book requests require an active account.")
        cur.execute("""
            INSERT INTO service_requests(customer_id, account_id, kind, description, client_request_id)
            VALUES(%s,%s,%s,%s,%s)
            RETURNING request_id, kind, description, status, created_at, updated_at
        """, (customer_id, body.account_id, body.kind, body.description, str(body.client_request_id)))
        result = dict(cur.fetchone())
        cur.execute("INSERT INTO audit_logs(user_id, action, details) VALUES(%s,'SERVICE_REQUEST_CREATED',%s)",
                    (user_id, Json({"request_id": result["request_id"], "kind": body.kind})))
        return result

def list_requests(user, status=None, limit=25, offset=0):
    is_customer = user["role"] == "CUSTOMER"
    where, args = ["TRUE"], []
    if is_customer:
        where.append("c.user_id=%s")
        args.append(user["user_id"])
    if status:
        where.append("r.status=%s")
        args.append(status)
    # Only controlled SQL fragments; values remain parameters.
    with get_db_cursor() as cur:
        cur.execute(f"""
            SELECT r.request_id, r.kind, r.description, r.status, r.officer_note,
                   r.created_at, r.updated_at, r.account_id,
                   RIGHT(a.account_number,4) AS account_last4,
                   c.customer_number, c.name AS customer_name
            FROM service_requests r JOIN customers c ON c.customer_id=r.customer_id
            LEFT JOIN accounts a ON a.account_id=r.account_id
            WHERE {' AND '.join(where)}
            ORDER BY r.request_id DESC LIMIT %s OFFSET %s
        """, (*args, limit+1, offset))
        rows = [dict(r) for r in cur.fetchall()]
        return {"items": rows[:limit], "has_more": len(rows)>limit}

def decide_request(actor_id, request_id, body):
    with get_db_cursor(commit=True) as cur:
        cur.execute("SELECT status, officer_note FROM service_requests WHERE request_id=%s FOR UPDATE", (request_id,))
        row = cur.fetchone()
        if not row:
            raise HTTPException(404, "Service request not found.")
        if row["status"] == body.status and row["officer_note"] == body.officer_note:
            return {"request_id": request_id, "status": body.status}
        if body.status not in TRANSITIONS[row["status"]]:
            raise HTTPException(409, "Request status has changed. Refresh the queue.")
        cur.execute("""UPDATE service_requests SET status=%s, officer_note=%s, handled_by=%s,
                       updated_at=CURRENT_TIMESTAMP WHERE request_id=%s""",
                    (body.status, body.officer_note, actor_id, request_id))
        cur.execute("INSERT INTO audit_logs(user_id,action,details) VALUES(%s,'SERVICE_REQUEST_UPDATED',%s)",
                    (actor_id, Json({"request_id": request_id, "status": body.status,
                                     "previous_status": row["status"]})))
        return {"request_id": request_id, "status": body.status}
