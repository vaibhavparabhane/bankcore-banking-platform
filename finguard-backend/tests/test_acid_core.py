"""Offline verification of whole-transaction retries and the real DB context.

The fake driver is only for testing control flow; PostgreSQL integration tests
exercise actual database changes separately.
"""
from contextlib import contextmanager
from decimal import Decimal
from pathlib import Path
from types import ModuleType, SimpleNamespace
from unittest.mock import patch
from uuid import uuid4
import importlib.util
import sys
import unittest

from fastapi import HTTPException
from pydantic import ValidationError
from app.schemas.ledger_schemas import CashPostingRequest, TransferRequest
from app.utils import transaction
from test_ledger import FakeCursor, accounts, load_model


class AbortSQL(Exception):
    def __init__(self, code):
        self.pgcode = code


class SimulatedCrash(BaseException):
    pass


def payload(**changes):
    return TransferRequest(**{"source_account_id":1, "destination_account_id":2,
                             "amount":"25.11", "request_id":uuid4(), **changes})


class RetryTests(unittest.TestCase):
    def test_full_retry_on_each_sqlstate_with_same_reference(self):
        for code in transaction.RETRYABLE_SQLSTATES:
            with self.subTest(code=code), patch.object(transaction.time, "sleep"):
                attempts=[]
                model=load_model(FakeCursor(accounts()))
                @contextmanager
                def cursor(commit=False, *, durable=False):
                    self.assertTrue(commit and durable)
                    cur=FakeCursor(accounts());attempts.append(cur)
                    yield cur
                    if len(attempts)==1:
                        raise AbortSQL(code)  # commit-time failure
                model.get_db_cursor=cursor
                body=payload()
                receipt=model.transfer_between_own_accounts(7,body)
                self.assertEqual(len(attempts),2)
                for cur in attempts:
                    self.assertEqual([p[0] for q,p in cur.calls if q.startswith("INSERT INTO transactions")],
                                     [receipt["reference"]])
                    self.assertIn("ORDER BY a.account_id ASC FOR UPDATE", next(q for q,_ in cur.calls if "FROM accounts" in q))

    def test_retry_after_debit_before_credit(self):
        model=load_model(FakeCursor(accounts()))
        attempts=[]
        @contextmanager
        def cursor(commit=False, *, durable=False):
            cur=FakeCursor(accounts());attempts.append(cur);yield cur
        def checkpoint(stage, cursor):
            if stage=="after_debit" and len(attempts)==1:
                raise AbortSQL("40P01")
        model.get_db_cursor=cursor
        model._posting_checkpoint=checkpoint
        with patch.object(transaction.time,"sleep"):
            model.transfer_between_own_accounts(7,payload())
        self.assertEqual(len(attempts),2)
        self.assertEqual(len([q for q,_ in attempts[0].calls if q.startswith("UPDATE accounts")]),1)
        self.assertEqual(len([q for q,_ in attempts[1].calls if q.startswith("UPDATE accounts")]),2)

    def test_reversed_source_order_still_locks_ascending(self):
        cur=FakeCursor(accounts());model=load_model(cur)
        model.transfer_between_own_accounts(7,payload(source_account_id=2,destination_account_id=1,amount="1.00"))
        self.assertIn("ORDER BY a.account_id ASC FOR UPDATE", next(q for q,_ in cur.calls if "FROM accounts" in q))
        self.assertEqual([p[1] for q,p in cur.calls if q.startswith("UPDATE accounts")],[2,1])

    def test_exhausted_conflict_is_retriable_503(self):
        calls=[]
        @transaction.retry_posting
        def run():
            calls.append(1);raise AbortSQL("40001")
        with patch.object(transaction.time,"sleep") as sleep,self.assertRaises(HTTPException) as e:
            run()
        self.assertEqual(e.exception.status_code,503)
        self.assertEqual(len(calls),4)
        self.assertEqual(sleep.call_count,3)

    def test_ambiguous_connection_error_not_automatically_retried(self):
        calls=[]
        @transaction.retry_posting
        def run():
            calls.append(1);raise AbortSQL("08006")
        with self.assertRaises(AbortSQL):run()
        self.assertEqual(len(calls),1)

    def test_business_error_not_retried(self):
        calls=[]
        @transaction.retry_posting
        def run():
            calls.append(1);raise HTTPException(409,"Insufficient funds")
        with self.assertRaises(HTTPException):run()
        self.assertEqual(len(calls),1)

    def test_float_and_bool_rejected_for_both_requests(self):
        for value in [0.1, True, float("inf")]:
            with self.subTest(value=value):
                with self.assertRaises(ValidationError):payload(amount=value)
                with self.assertRaises(ValidationError):
                    CashPostingRequest(account_id=1,txn_type="DEPOSIT",amount=value,request_id=uuid4(),description="Voucher")
        self.assertEqual(payload(amount="9999999999999.99").amount,Decimal("9999999999999.99"))


class DriverCursor:
    def __init__(self,row):
        self.row=row;self.commands=[];self.closed=False
    def execute(self,sql,params=None):self.commands.append(sql)
    def fetchone(self):return self.row
    def close(self):self.closed=True


class DriverConn:
    def __init__(self,row,commit_error=None,rollback_error=None):
        self.cur=DriverCursor(row);self.commits=0;self.rollbacks=0;self.closed=False
        self.commit_error=commit_error;self.rollback_error=rollback_error
    def cursor(self,**kwargs):return self.cur
    def commit(self):
        self.commits+=1
        if self.commit_error:raise self.commit_error
    def rollback(self):
        self.rollbacks+=1
        if self.rollback_error:raise self.rollback_error


def load_db(conn):
    driver=ModuleType("psycopg2")
    driver.extensions=SimpleNamespace(connection=DriverConn)
    extras=ModuleType("psycopg2.extras");extras.RealDictCursor=DriverCursor
    poolmod=ModuleType("psycopg2.pool");poolmod.ThreadedConnectionPool=object
    config=ModuleType("app.config");config.settings=SimpleNamespace()
    spec=importlib.util.spec_from_file_location("db_under_test",Path(__file__).parents[1]/"app/models/db.py")
    model=importlib.util.module_from_spec(spec)
    with patch.dict(sys.modules,{"psycopg2":driver,"psycopg2.extras":extras,"psycopg2.pool":poolmod,"app.config":config}):
        spec.loader.exec_module(model)
    returned=[]
    model._pool=SimpleNamespace(getconn=lambda:conn,putconn=lambda c,close=False:returned.append(close))
    return model,returned


def good_wal(**overrides):
    return {"fsync":"on","full_page_writes":"on","synchronous_commit":"on",
            "in_recovery":False,"logged_tables":4,"exact_money_columns":4,"validated_checks":3,**overrides}


class DBContextTests(unittest.TestCase):
    def test_success_commits_once_and_forces_synchronous_commit(self):
        conn=DriverConn(good_wal());db,returned=load_db(conn)
        with db.get_db_cursor(commit=True,durable=True) as cur:cur.execute("UPDATE accounts")
        self.assertEqual((conn.commits,conn.rollbacks),(1,0))
        self.assertIn("SET LOCAL synchronous_commit = on",conn.cur.commands)
        self.assertEqual(returned,[False])

    def test_simulated_crash_rolls_back_no_commit(self):
        conn=DriverConn(good_wal());db,returned=load_db(conn)
        with self.assertRaises(SimulatedCrash):
            with db.get_db_cursor(commit=True,durable=True) as cur:
                cur.execute("UPDATE accounts");raise SimulatedCrash("after debit")
        self.assertEqual((conn.commits,conn.rollbacks),(0,1))
        self.assertTrue(conn.cur.closed);self.assertEqual(returned,[False])

    def test_commit_error_rolls_back(self):
        conn=DriverConn(good_wal(),commit_error=AbortSQL("40001"));db,returned=load_db(conn)
        with self.assertRaises(AbortSQL):
            with db.get_db_cursor(commit=True,durable=True):pass
        self.assertEqual((conn.commits,conn.rollbacks),(1,1));self.assertEqual(returned,[False])

    def test_broken_connection_discard_preserves_original_error(self):
        conn=DriverConn(good_wal(),rollback_error=RuntimeError("broken"));db,returned=load_db(conn)
        original=AbortSQL("08006")
        with self.assertRaises(AbortSQL) as e:
            with db.get_db_cursor(commit=True,durable=True):raise original
        self.assertIs(e.exception,original);self.assertEqual(returned,[True])

    def test_unsafe_durability_configuration_blocks_before_any_write(self):
        for change in [{"fsync":"off"},{"full_page_writes":"off"},{"synchronous_commit":"off"},{"logged_tables":3},{"exact_money_columns":3},{"validated_checks":2},{"in_recovery":True}]:
            with self.subTest(change=change):
                conn=DriverConn(good_wal(**change));db,returned=load_db(conn)
                with self.assertRaises(HTTPException) as e:
                    with db.get_db_cursor(commit=True,durable=True):self.fail("write must not run")
                self.assertEqual(e.exception.status_code,503)
                self.assertEqual((conn.commits,conn.rollbacks),(0,1))
