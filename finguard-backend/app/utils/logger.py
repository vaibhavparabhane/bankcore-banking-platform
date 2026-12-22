"""
FinGuard JSON Structured Logger.
Writes structured JSON log entries to .logs/access.log and .logs/security.log.
Never logs raw passwords or tokens.
"""

import json
import logging
from datetime import datetime, timezone
from typing import Any, Dict
from app.config import settings

# Dedicated loggers
_access_logger = logging.getLogger("finguard.access")
_access_logger.setLevel(logging.INFO)
_access_logger.propagate = False

_security_logger = logging.getLogger("finguard.security")
_security_logger.setLevel(logging.INFO)
_security_logger.propagate = False

# Avoid duplicate handlers if re-imported
if not _access_logger.handlers:
    access_handler = logging.FileHandler(settings.ACCESS_LOG_PATH, encoding="utf-8")
    access_handler.setFormatter(logging.Formatter("%(message)s"))
    _access_logger.addHandler(access_handler)

if not _security_logger.handlers:
    security_handler = logging.FileHandler(settings.SECURITY_LOG_PATH, encoding="utf-8")
    security_handler.setFormatter(logging.Formatter("%(message)s"))
    _security_logger.addHandler(security_handler)


def log_access(payload: Dict[str, Any]) -> None:
    """
    Log an HTTP request/response cycle in JSON format to .logs/access.log.
    """
    entry = {
        "timestamp": datetime.now(timezone.utc).isoformat(),
        **payload,
    }
    _access_logger.info(json.dumps(entry))


def log_security_event(event_type: str, details: Dict[str, Any]) -> None:
    """
    Log a security-critical event in JSON format to .logs/security.log.
    (e.g., failed logins, account lockouts, unauthorized role access, token revocation).
    """
    # Sanitize details to guarantee sensitive fields are never logged
    sanitized_details = {
        k: ("[REDACTED]" if any(secret in k.lower() for secret in ["password", "token", "secret"]) else v)
        for k, v in details.items()
    }

    entry = {
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "event_type": event_type,
        "details": sanitized_details,
    }
    _security_logger.info(json.dumps(entry))
