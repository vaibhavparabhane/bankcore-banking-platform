"""
FinGuard Database Connection Pool.
Uses psycopg2 ThreadedConnectionPool to handle raw SQL execution safely across threads.
"""

from contextlib import contextmanager
from fastapi import HTTPException
from typing import Generator, Optional
import psycopg2
from psycopg2.extras import RealDictCursor
from psycopg2.pool import ThreadedConnectionPool

from app.config import settings

# Module-level connection pool instance
_pool: Optional[ThreadedConnectionPool] = None


def init_db_pool(minconn: Optional[int] = None, maxconn: Optional[int] = None) -> ThreadedConnectionPool:
    """
    Initialize the ThreadedConnectionPool using application settings.
    """
    global _pool
    if _pool is None:
        _pool = ThreadedConnectionPool(
            minconn=minconn or settings.DB_MIN_CONN,
            maxconn=maxconn or settings.DB_MAX_CONN,
            host=settings.DB_HOST,
            port=settings.DB_PORT,
            dbname=settings.DB_NAME,
            user=settings.DB_USER,
            password=settings.DB_PASSWORD,
        )
    return _pool


def get_db_pool() -> ThreadedConnectionPool:
    """
    Retrieve the active connection pool, initializing it if necessary.
    """
    global _pool
    if _pool is None:
        init_db_pool()
    return _pool


def close_db_pool() -> None:
    """
    Gracefully close all connections in the pool on application shutdown.
    """
    global _pool
    if _pool is not None:
        _pool.closeall()
        _pool = None


def get_conn():
    """
    Check out a connection from the pool.
    """
    return get_db_pool().getconn()


def put_conn(conn) -> None:
    """
    Return a connection back to the pool.
    """
    if _pool is not None and conn is not None:
        _pool.putconn(conn)


def ensure_wal_durability(cursor) -> None:
    """Fail closed if committed customer postings cannot rely on local WAL flush.

    Logged relations and fsync/full_page_writes are required. Set synchronous
    commit per posting so a session or database default cannot silently disable it.
    """
    cursor.execute("SET TRANSACTION ISOLATION LEVEL READ COMMITTED")
    cursor.execute("SET LOCAL synchronous_commit = on")
    cursor.execute("""
        SELECT current_setting('fsync') AS fsync,
               current_setting('full_page_writes') AS full_page_writes,
               current_setting('synchronous_commit') AS synchronous_commit,
               pg_is_in_recovery() AS in_recovery,
               (SELECT COUNT(*) FROM pg_class
                WHERE oid IN (to_regclass('accounts'), to_regclass('transactions'),
                              to_regclass('ledger'), to_regclass('audit_logs'))
                AND relpersistence = 'p' AND relkind = 'r') AS logged_tables,
               (SELECT COUNT(*) FROM pg_attribute
                WHERE NOT attisdropped AND format_type(atttypid, atttypmod) = 'numeric(15,2)'
                AND ((attrelid = to_regclass('accounts') AND attname = 'balance')
                  OR (attrelid = to_regclass('transactions') AND attname = 'amount')
                  OR (attrelid = to_regclass('ledger') AND attname IN ('delta','balance_after'))))
                AS exact_money_columns,
               (SELECT COUNT(*) FROM pg_constraint
                WHERE convalidated AND contype = 'c'
                  AND ((conrelid = to_regclass('accounts') AND conname = 'accounts_finite_balance')
                    OR (conrelid = to_regclass('transactions') AND conname = 'transactions_finite_amount')
                    OR (conrelid = to_regclass('ledger') AND conname = 'ledger_finite_money')))
                AS validated_checks
    """)
    row = cursor.fetchone()
    if not row or not (row["fsync"] == row["full_page_writes"] ==
                       row["synchronous_commit"] == "on" and
                       not row["in_recovery"] and row["logged_tables"] == 4 and
                       row["exact_money_columns"] == 4 and row["validated_checks"] == 3):
        raise HTTPException(503, "Banking postings unavailable: apply the ACIDCore schema and verify durable WAL settings.")


@contextmanager
def get_db_connection() -> Generator[psycopg2.extensions.connection, None, None]:
    """Return a clean connection; discard a broken connection after rollback failure.

    BaseException covers cancellation/SystemExit simulations as well as normal
    exceptions. A real process death closes the connection; PostgreSQL then
    abandons the uncommitted transaction.
    """
    conn = get_conn()
    discard = False
    try:
        yield conn
    except BaseException:
        try:
            if not conn.closed:
                conn.rollback()
            else:
                discard = True
        except BaseException:
            discard = True
        raise
    finally:
        if _pool is not None:
            _pool.putconn(conn, close=discard or bool(conn.closed))


@contextmanager
def get_db_cursor(commit: bool = False, *, durable: bool = False) -> Generator[RealDictCursor, None, None]:
    """One transaction. Commit once, or roll back everything.

    For payment postings, durable=True also enforces local synchronous WAL.
    No retry occurs here: the entire operation is retried outside this context.
    """
    if durable and not commit:
        raise ValueError("Durable transactions require commit=True.")
    with get_db_connection() as conn:
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        try:
            if durable:
                ensure_wal_durability(cursor)
            yield cursor
            if commit:
                conn.commit()
            else:
                conn.rollback()  # End read-only snapshots before pool reuse.
        finally:
            cursor.close()
