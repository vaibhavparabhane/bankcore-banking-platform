"""Retry only PostgreSQL errors that definitively aborted the transaction."""
import functools
import logging
import random
import time

from fastapi import HTTPException

RETRYABLE_SQLSTATES = frozenset({"40P01", "40001"})
MAX_ATTEMPTS = 4  # one original attempt plus up to three retries
logger = logging.getLogger(__name__)


def retry_posting(func):
    """Run the *whole* posting again after rollback, with the original request ID.

    The wrapped function owns the transaction context. Returning from it means
    commit completed. Never retry connection errors or ambiguous commit outcomes:
    the caller must replay the same idempotency key to check the original result.
    """
    @functools.wraps(func)
    def wrapped(*args, **kwargs):
        for attempt in range(1, MAX_ATTEMPTS + 1):
            try:
                return func(*args, **kwargs)
            except Exception as exc:
                code = getattr(exc, "pgcode", None)
                if code not in RETRYABLE_SQLSTATES:
                    raise
                logger.warning("Posting aborted: SQLSTATE=%s attempt=%d/%d",
                               code, attempt, MAX_ATTEMPTS)
                if attempt == MAX_ATTEMPTS:
                    raise HTTPException(
                        status_code=503,
                        detail="Concurrent transaction conflict. Retry with the same request ID.",
                        headers={"Retry-After": "1"},
                    ) from exc
                # Bounded exponential backoff with jitter; connection already returned.
                time.sleep(min(0.5, 0.05 * (2 ** (attempt - 1))) + random.uniform(0, 0.025))
    return wrapped
