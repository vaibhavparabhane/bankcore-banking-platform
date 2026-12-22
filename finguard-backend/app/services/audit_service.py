"""
FinGuard Audit Service.
Records immutable security and operational audit entries in audit_logs table.
"""

import json
from typing import Any, Dict, Optional
from app.models.db import get_db_cursor
from app.utils.logger import log_security_event


def log_audit(
    action: str,
    user_id: Optional[int] = None,
    details: Optional[Dict[str, Any]] = None,
) -> None:
    """
    Persist an audit entry into PostgreSQL audit_logs table.
    Also mirrors security-relevant actions to security.log.
    """
    safe_details = details.copy() if details else {}

    # Never log passwords, tokens, or credentials to audit table
    for secret in ["password", "token", "secret", "access_token", "refresh_token"]:
        if secret in safe_details:
            safe_details[secret] = "[REDACTED]"

    query = """
        INSERT INTO audit_logs (user_id, action, details)
        VALUES (%s, %s, %s::jsonb);
    """
    try:
        with get_db_cursor(commit=True) as cursor:
            cursor.execute(query, (user_id, action, json.dumps(safe_details)))
    except Exception as e:
        # Fallback security logger to ensure audit failure is visible
        log_security_event("AUDIT_LOG_PERSIST_ERROR", {
            "action": action,
            "user_id": user_id,
            "error": str(e),
        })
