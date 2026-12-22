"""Live PostgreSQL test harness. Only an explicitly designated *_test DB."""
import os
import re
from pathlib import Path
from uuid import uuid4
from contextlib import contextmanager

def require_dsn():
    dsn=os.environ.get("FINGUARD_TEST_DSN")
    if not dsn:
        raise RuntimeError("Set FINGUARD_TEST_DSN to a dedicated test database ending in _test.")
    import psycopg2
    conn=psycopg2.connect(dsn)
    try:
        if not conn.info.dbname.endswith("_test"):
            raise RuntimeError("Refusing to run outside a database ending in _test.")
    finally:
        conn.close()
    return dsn


class Fixture:
    def __init__(self, schema=None):
        self.dsn=require_dsn()
        self.schema=schema or "fg_acid_"+uuid4().hex[:12]
        if not re.fullmatch(r"fg_acid_[a-f0-9]{12}",self.schema):
            raise ValueError("Invalid isolated test schema.")
        self.pool=None
        self.created=False

    @contextmanager
    def control(self):
        import psycopg2
        conn=psycopg2.connect(self.dsn)
        conn.autocommit=True
        try:
            yield conn
        finally:
            conn.close()

    def create(self):
        import psycopg2
        from psycopg2 import sql
        with self.control() as conn,conn.cursor() as cur:
            cur.execute(sql.SQL("CREATE SCHEMA {}").format(sql.Identifier(self.schema)))
        self.created=True
        conn=psycopg2.connect(self.dsn,options=f"-c search_path={self.schema},pg_catalog")
        conn.autocommit=True
        try:
            with conn.cursor() as cur:
                cur.execute((Path(__file__).parents[1]/"sql/001_schema.sql").read_text(encoding="utf-8"))
        finally:
            conn.close()
        self.attach()
        return self

    def attach(self):
        from psycopg2.pool import ThreadedConnectionPool
        from app.models import db
        if db._pool is not None:
            raise RuntimeError("Test fixture must run in a separate process from the application.")
        self.pool=ThreadedConnectionPool(1,8,self.dsn,
            options=f"-c search_path={self.schema},pg_catalog -c statement_timeout=15000 -c lock_timeout=10000")
        db._pool=self.pool

    def seed(self):
        from app.models import db,ledger
        from app.schemas.ledger_schemas import CashPostingRequest
        with db.get_db_cursor(commit=True) as cur:
            cur.execute("INSERT INTO roles(name) VALUES ('CUSTOMER'),('BANK_OFFICER')")
            cur.execute("""INSERT INTO users(name,email,password_hash,role_id)
                SELECT 'Test customer','customer@fixture.test','not-a-real-password',role_id
                FROM roles WHERE name='CUSTOMER' RETURNING user_id""")
            self.user=cur.fetchone()["user_id"]
            cur.execute("""INSERT INTO users(name,email,password_hash,role_id)
                SELECT 'Test officer','officer@fixture.test','not-a-real-password',role_id
                FROM roles WHERE name='BANK_OFFICER' RETURNING user_id""")
            self.officer=cur.fetchone()["user_id"]
            cur.execute("""INSERT INTO customers(user_id,customer_number,name,email)
                VALUES(%s,'CUST-TEST','Test customer','customer@fixture.test') RETURNING customer_id""",(self.user,))
            customer=cur.fetchone()["customer_id"]
            cur.execute("""INSERT INTO accounts(account_number,customer_id,account_type)
                VALUES('100000000001',%s,'SAVINGS'),('100000000002',%s,'CURRENT')
                RETURNING account_id""",(customer,customer))
            self.a,self.b=[r["account_id"] for r in cur.fetchall()]
        for account,amount in [(self.a,"1000.00"),(self.b,"100.00")]:
            ledger.post_cash(self.officer,CashPostingRequest(account_id=account,txn_type="DEPOSIT",
                amount=amount,description="Fixture funding",request_id=uuid4()))
        return self

    def snapshot(self):
        from app.models import db
        with db.get_db_cursor() as cur:
            cur.execute("SELECT account_id,balance FROM accounts ORDER BY account_id")
            balances={str(r["account_id"]):str(r["balance"]) for r in cur.fetchall()}
            cur.execute("SELECT COUNT(*) AS n FROM transactions")
            tx=cur.fetchone()["n"]
            cur.execute("SELECT COUNT(*) AS n FROM ledger")
            led=cur.fetchone()["n"]
            cur.execute("SELECT COUNT(*) AS n FROM audit_logs")
            audit=cur.fetchone()["n"]
            return {"balances":balances,"transactions":tx,"ledger":led,"audit":audit}

    def server_identity(self):
        with self.control() as conn,conn.cursor() as cur:
            cur.execute("SELECT current_database(), pg_postmaster_start_time()::text, pg_current_wal_flush_lsn()::text")
            name,started,lsn=cur.fetchone()
            return {"database":name,"started":started,"wal_flush_lsn":lsn}

    def close(self):
        if self.pool is not None:
            from app.models import db
            db.close_db_pool()
            self.pool=None

    def drop(self):
        from psycopg2 import sql
        self.close()
        with self.control() as conn,conn.cursor() as cur:
            cur.execute(sql.SQL("DROP SCHEMA IF EXISTS {} CASCADE").format(sql.Identifier(self.schema)))
