"""Offline tests of new banking models with a recording SQL cursor."""
from contextlib import contextmanager
from decimal import Decimal
from datetime import datetime, date
from pathlib import Path
from types import ModuleType
import importlib.util
import sys
import unittest
from unittest.mock import patch
from uuid import uuid4
from fastapi import HTTPException
from pydantic import ValidationError
from app.schemas.ledger_schemas import CashPostingRequest
from app.schemas.service_request_schemas import ServiceRequestCreate, ServiceRequestDecision


class Cursor:
    def __init__(self, results):
        self.results = iter(results)
        self.calls = []
    def execute(self, sql, params=None):
        self.calls.append((" ".join(sql.split()), params))
    def fetchone(self): return next(self.results)
    def fetchall(self): return next(self.results)
    @property
    def writes(self):
        return [(sql,p) for sql,p in self.calls if sql.startswith(("UPDATE","INSERT"))]


def load_model(name, cursor):
    db = ModuleType("app.models.db")
    extras = ModuleType("psycopg2.extras")
    @contextmanager
    def fake_cursor(commit=False, *, durable=False):
        yield cursor
    db.get_db_cursor = fake_cursor
    extras.Json = lambda v: v
    spec = importlib.util.spec_from_file_location(name+"_under_test", Path(__file__).parents[1]/"app/models"/(name+".py"))
    model = importlib.util.module_from_spec(spec)
    with patch.dict(sys.modules, {"app.models.db":db,"psycopg2.extras":extras}):
        spec.loader.exec_module(model)
    return model


class BankingTests(unittest.TestCase):
    def cash(self, **kwargs):
        return CashPostingRequest(**{"account_id":1,"txn_type":"DEPOSIT","amount":"25.11",
            "description":"Cash voucher 001","request_id":uuid4(),**kwargs})
    def account(self, **kwargs):
        return {"account_id":1,"balance":Decimal("100.10"),"status":"ACTIVE","is_active":True,
                "customer_active":True,"user_active":True,**kwargs}
    def test_cash_deposit_and_withdraw(self):
        for kind,delta,balance in [("DEPOSIT",Decimal("25.11"),Decimal("125.21")),
                                    ("WITHDRAWAL",Decimal("-25.11"),Decimal("74.99"))]:
            with self.subTest(kind=kind):
                body=self.cash(txn_type=kind)
                cur=Cursor([self.account(),None,{"txn_id":14,"reference":"ref","amount":body.amount,"status":"COMPLETED","created_at":datetime.now()}])
                result=load_model("ledger",cur).post_cash(7,body)
                self.assertEqual(result["amount"],body.amount)
                self.assertEqual([p for q,p in cur.writes if q.startswith("UPDATE accounts")],[(balance,1)])
                self.assertEqual([p for q,p in cur.writes if q.startswith("INSERT INTO ledger")],[(14,1,delta,balance)])
                self.assertTrue(any(q.startswith("INSERT INTO audit_logs") for q,p in cur.writes))
    def test_cash_insufficient_funds(self):
        cur=Cursor([self.account(),None])
        with self.assertRaises(HTTPException) as e:
            load_model("ledger",cur).post_cash(7,self.cash(txn_type="WITHDRAWAL",amount="100.11"))
        self.assertEqual(e.exception.status_code,409); self.assertFalse(cur.writes)
    def test_cash_inactive(self):
        cur=Cursor([self.account(customer_active=False),None])
        with self.assertRaises(HTTPException) as e:
            load_model("ledger",cur).post_cash(7,self.cash())
        self.assertEqual(e.exception.status_code,409); self.assertFalse(cur.writes)
    def test_cash_replay(self):
        body=self.cash()
        existing={"reference":f"FG-C-7-{body.request_id}","source_account_id":None,"destination_account_id":1,
                  "amount":body.amount,"txn_type":body.txn_type,"status":"COMPLETED","description":body.description}
        cur=Cursor([self.account(),existing])
        self.assertEqual(load_model("ledger",cur).post_cash(7,body),existing)
        self.assertFalse(cur.writes)
    def test_cash_rejects_invalid_amount_and_kind(self):
        for kwargs in [{"amount":"-1"},{"amount":"1.001"},{"amount":"NaN"},{"txn_type":"TRANSFER"}]:
            with self.subTest(kwargs=kwargs),self.assertRaises(ValidationError):self.cash(**kwargs)
    def request(self, **kwargs):
        return ServiceRequestCreate(**{"kind":"CHEQUE_BOOK","account_id":1,"description":"Please issue a cheque book","client_request_id":uuid4(),**kwargs})
    def test_request_submission_and_audit(self):
        body=self.request()
        cur=Cursor([{"customer_id":4},None,{"status":"ACTIVE"},{"request_id":10,"status":"SUBMITTED"}])
        self.assertEqual(load_model("service_request",cur).create_request(7,body)["request_id"],10)
        self.assertTrue(any(q.startswith("INSERT INTO audit_logs") for q,p in cur.writes))
        self.assertTrue(any(q.startswith("INSERT INTO service_requests") and p[0]==4 for q,p in cur.writes))
    def test_request_ownership(self):
        cur=Cursor([{"customer_id":4},None,None])
        with self.assertRaises(HTTPException) as e:load_model("service_request",cur).create_request(7,self.request())
        self.assertEqual(e.exception.status_code,404); self.assertFalse(cur.writes)
    def test_request_replay(self):
        body=self.request()
        existing={"request_id":10,"customer_id":4,"account_id":1,"kind":body.kind,"description":body.description}
        cur=Cursor([{"customer_id":4},existing])
        self.assertEqual(load_model("service_request",cur).create_request(7,body),existing); self.assertFalse(cur.writes)
    def test_officer_transition_and_audit(self):
        cur=Cursor([{"status":"IN_REVIEW","officer_note":"Review started"}])
        body=ServiceRequestDecision(status="RESOLVED",officer_note="Request processed")
        self.assertEqual(load_model("service_request",cur).decide_request(7,10,body)["status"],"RESOLVED")
        self.assertEqual(len(cur.writes),2)
    def test_no_invalid_transition(self):
        cur=Cursor([{"status":"SUBMITTED","officer_note":None}])
        with self.assertRaises(HTTPException) as e:load_model("service_request",cur).decide_request(7,1,ServiceRequestDecision(status="RESOLVED",officer_note="Request processed"))
        self.assertEqual(e.exception.status_code,409); self.assertFalse(cur.writes)
    def test_customer_queue_scope(self):
        cur=Cursor([[]]); load_model("service_request",cur).list_requests({"role":"CUSTOMER","user_id":7},"SUBMITTED",25,0)
        sql,params=cur.calls[-1];self.assertIn("c.user_id=%s",sql);self.assertEqual(params,(7,"SUBMITTED",26,0))
    def test_statement_filters_parameterized(self):
        cur=Cursor([[]]);start=date(2026,12,1);end=date(2026,12,22)
        load_model("ledger",cur).list_entries(1,25,0,start,end,"DEBIT","voucher")
        sql,params=cur.calls[-1];self.assertIn("l.delta < 0",sql);self.assertIn("INTERVAL '1 day'",sql)
        self.assertEqual(params,(1,start,end,"%voucher%","%voucher%",26,0))
    def test_activity_scope(self):
        cur=Cursor([[]]);load_model("ledger",cur).recent_customer_activity(7)
        sql,params=cur.calls[-1];self.assertIn("c.user_id = %s",sql);self.assertEqual(params,(7,10))
