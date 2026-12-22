"""Opt-in live integration tests; never run against the main FinGuard DB.

Set FINGUARD_TEST_DSN to a separate database ending in _test. Every test
creates a fresh generated schema. Run via unittest discover.
"""
from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal
from threading import Barrier
from unittest.mock import patch
from uuid import uuid4
import os
import unittest

@unittest.skipUnless(os.getenv("FINGUARD_TEST_DSN"),"requires dedicated live PostgreSQL test DB")
class PostgresACIDTests(unittest.TestCase):
    def setUp(self):
        from postgres_fixture import Fixture
        self.f=Fixture()
        def cleanup():
            if self.f.created:self.f.drop()
        self.addCleanup(cleanup)
        self.f.create().seed()
        from app.models import ledger
        self.model=ledger

    def transfer(self, source=None, target=None, amount="25.11"):
        from app.schemas.ledger_schemas import TransferRequest
        return TransferRequest(source_account_id=source or self.f.a,destination_account_id=target or self.f.b,
                               amount=amount,request_id=uuid4())

    def cash(self, kind, amount):
        from app.schemas.ledger_schemas import CashPostingRequest
        return CashPostingRequest(account_id=self.f.a,txn_type=kind,amount=amount,
                                  request_id=uuid4(),description="Test voucher")

    def test_transfer_balances_ledger_audit_and_exact_replay(self):
        before=self.f.snapshot()
        body=self.transfer()
        r=self.model.transfer_between_own_accounts(self.f.user,body)
        after=self.f.snapshot()
        self.assertEqual(after["balances"],{str(self.f.a):"974.89",str(self.f.b):"125.11"})
        self.assertEqual((after["transactions"]-before["transactions"],after["ledger"]-before["ledger"],after["audit"]-before["audit"]),(1,2,1))
        from app.models import db
        with db.get_db_cursor() as cur:
            cur.execute("""SELECT SUM(l.delta) AS net, COUNT(*) AS n FROM ledger l
                           JOIN transactions t USING(txn_id) WHERE t.reference=%s""",(r["reference"],))
            self.assertEqual(dict(cur.fetchone()),{"net":Decimal("0.00"),"n":2})
        self.assertEqual(self.model.transfer_between_own_accounts(self.f.user,body)["reference"],r["reference"])
        self.assertEqual(self.f.snapshot(),after)

    def test_crash_after_debit_credit_ledger_and_audit(self):
        class SimulatedCrash(BaseException):pass
        before=self.f.snapshot()
        for stage in ("after_debit","after_credit","after_ledger","before_commit"):
            with self.subTest(stage=stage):
                def fail(at,cur):
                    if at==stage:raise SimulatedCrash(stage)
                with patch.object(self.model,"_posting_checkpoint",fail),self.assertRaises(SimulatedCrash):
                    self.model.transfer_between_own_accounts(self.f.user,self.transfer())
                self.assertEqual(self.f.snapshot(),before)

    def test_cash_failure_rolls_back_both_directions(self):
        before=self.f.snapshot()
        def fail(stage,cur):
            if stage=="after_ledger":raise RuntimeError("Simulated posting failure")
        for kind in ("DEPOSIT","WITHDRAWAL"):
            with patch.object(self.model,"_posting_checkpoint",fail),self.assertRaises(RuntimeError):
                self.model.post_cash(self.f.officer,self.cash(kind,"20.01"))
            self.assertEqual(self.f.snapshot(),before)

    def test_sqlstate_retry_reexecutes_whole_posting(self):
        for code in ("40P01","40001"):
            before=self.f.snapshot();hits=[]
            def fail_once(stage,cur):
                if stage=="after_debit":
                    hits.append(stage)
                    if len(hits)==1:
                        cur.execute("DO $$ BEGIN RAISE EXCEPTION 'injected retry test' USING ERRCODE = '"+code+"'; END $$")
            with patch.object(self.model,"_posting_checkpoint",fail_once):
                self.model.transfer_between_own_accounts(self.f.user,self.transfer(amount="10.00"))
            after=self.f.snapshot()
            self.assertEqual(len(hits),2)
            self.assertEqual(after["transactions"]-before["transactions"],1)
            self.assertEqual(after["ledger"]-before["ledger"],2)
            self.assertEqual(Decimal(before["balances"][str(self.f.a)])-Decimal(after["balances"][str(self.f.a)]),Decimal("10.00"))

    def test_concurrent_withdrawals_cannot_overdraw(self):
        from fastapi import HTTPException
        start=Barrier(2)
        def withdraw():
            body=self.cash("WITHDRAWAL","900.00");start.wait(timeout=5)
            try:self.model.post_cash(self.f.officer,body);return "posted"
            except HTTPException as exc:return exc.status_code
        with ThreadPoolExecutor(max_workers=2) as ex:
            results=[ex.submit(withdraw) for _ in range(2)]
            self.assertCountEqual([f.result(timeout=25) for f in results],["posted",409])
        self.assertEqual(self.f.snapshot()["balances"][str(self.f.a)],"100.00")

    def test_concurrent_reverse_transfers_preserve_total(self):
        start=Barrier(2)
        before=self.f.snapshot()
        def run(source,target):
            start.wait(timeout=5)
            for _ in range(5):self.model.transfer_between_own_accounts(self.f.user,self.transfer(source,target,"1.11"))
        with ThreadPoolExecutor(max_workers=2) as ex:
            tasks=[ex.submit(run,self.f.a,self.f.b),ex.submit(run,self.f.b,self.f.a)]
            for task in tasks:task.result(timeout=40)
        after=self.f.snapshot()
        self.assertEqual(after["balances"],before["balances"])
        self.assertEqual(after["transactions"]-before["transactions"],10)
        self.assertEqual(after["ledger"]-before["ledger"],20)

    def test_concurrent_duplicate_has_single_posting(self):
        start=Barrier(2);body=self.transfer()
        before=self.f.snapshot()
        def run():
            start.wait(timeout=5)
            return self.model.transfer_between_own_accounts(self.f.user,body)["reference"]
        with ThreadPoolExecutor(max_workers=2) as ex:
            tasks=[ex.submit(run) for _ in range(2)]
            refs=[task.result(timeout=25) for task in tasks]
        after=self.f.snapshot()
        self.assertEqual(refs[0],refs[1]);self.assertEqual(after["transactions"]-before["transactions"],1)
        self.assertEqual(after["ledger"]-before["ledger"],2)

    def test_database_rejects_negative_and_nan_even_outside_api(self):
        from app.models import db
        from psycopg2 import Error
        before=self.f.snapshot()
        for amount in ("-0.01","NaN"):
            with self.assertRaises(Error) as err:
                with db.get_db_cursor(commit=True) as cur:
                    cur.execute("UPDATE accounts SET balance=%s::numeric WHERE account_id=%s",(amount,self.f.a))
            self.assertEqual(err.exception.pgcode,"23514")
            self.assertEqual(self.f.snapshot(),before)

    def test_abrupt_client_process_exit_after_debit_rolls_back(self):
        # Separate process deliberately exits without Python cleanup, leaving
        # PostgreSQL to abort its open transaction when the socket closes.
        import subprocess,sys,json
        from pathlib import Path
        before=self.f.snapshot()
        body=self.transfer()
        code = """
import sys, os
sys.path.insert(0, 'tests')
from postgres_fixture import Fixture
from app.models import ledger
from app.schemas.ledger_schemas import TransferRequest
f = Fixture(sys.argv[1]); f.attach()
def crash(stage, cur):
    if stage == 'after_debit':
        os._exit(97)
ledger._posting_checkpoint = crash
ledger.transfer_between_own_accounts(int(sys.argv[2]), TransferRequest.model_validate_json(sys.argv[3]))
raise SystemExit(98)
"""
        proc=subprocess.run([sys.executable,"-c",code,self.f.schema,str(self.f.user),body.model_dump_json()],
                            cwd=Path(__file__).parents[1],timeout=30)
        self.assertEqual(proc.returncode,97)
        # Take the account lock to wait for the departed connection's rollback.
        from app.models import db
        with db.get_db_cursor() as cur:
            cur.execute("SELECT account_id FROM accounts ORDER BY account_id FOR UPDATE")
            cur.fetchall()
        self.assertEqual(self.f.snapshot(),before)
