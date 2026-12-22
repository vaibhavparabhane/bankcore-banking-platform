"""Read-only administrative audit explorer, excluding unstructured sensitive payloads."""
from app.models.db import get_db_cursor

def list_audit(action, start, end, limit, offset):
    clauses, params = ["TRUE"], []
    if action:
        clauses.append("a.action ILIKE %s")
        params.append("%" + action + "%")
    if start:
        clauses.append("a.created_at >= %s::date")
        params.append(start)
    if end:
        clauses.append("a.created_at < (%s::date + INTERVAL '1 day')")
        params.append(end)
    with get_db_cursor() as cur:
        cur.execute(f"""
            SELECT a.log_id, a.action, a.created_at,
                   COALESCE(u.name,'System / deleted user') AS actor_name,
                   r.name AS actor_role,
                   COALESCE(a.details->>'reference', a.details->>'request_id', a.details->>'account_id',
                            a.details->>'customer_id', a.details->>'target_user_id') AS object_ref
            FROM audit_logs a LEFT JOIN users u ON u.user_id=a.user_id
            LEFT JOIN roles r ON u.role_id=r.role_id
            WHERE {' AND '.join(clauses)} ORDER BY a.log_id DESC LIMIT %s OFFSET %s
        """, (*params, limit+1, offset))
        rows = [dict(row) for row in cur.fetchall()]
        return {"items": rows[:limit], "has_more": len(rows)>limit}
