"""Offline validation and service logic tests; no live DB or credentials needed.

The SQL adapter is replaced by a recording fake only inside these tests.
Run: python -m unittest discover -s tests -v
"""
from contextlib import contextmanager
from datetime import datetime
from decimal import Decimal
import importlib.util
from pathlib import Path
from types import ModuleType
import sys
import unittest
from unittest.mock import patch
from uuid import uuid4

from fastapi import HTTPException
from pydantic import ValidationError
from app.schemas.ledger_schemas import TransferRequest


class FakeCursor:
    def __init__(self, accounts, existing=None):
        self.accounts, self.existing, self.calls = accounts, existing, []
        self.result = None

    def execute(self, sql, params=None):
        sql = " ".join(sql.split())
        self.calls.append((sql, params))
        if "FROM accounts a JOIN customers" in sql:
            self.result = self.accounts
        elif "FROM transactions WHERE reference" in sql:
            self.result = self.existing
        elif "INSERT INTO transactions" in sql:
            self.result = {"txn_id": 17, "reference": params[0], "amount": params[3],
                           "created_at": datetime(2026, 12, 22), "status": "COMPLETED"}

    def fetchall(self):
        return self.result

    def fetchone(self):
        return self.result


def load_model(cursor):
    db = ModuleType("app.models.db")
    extras = ModuleType("psycopg2.extras")
    @contextmanager
    def fake_cursor(commit=False, *, durable=False):
        assert commit
        yield cursor
    db.get_db_cursor = fake_cursor
    extras.Json = lambda value: value
    # Load a fresh, isolated copy of the real model with only its DB dependencies faked.
    spec = importlib.util.spec_from_file_location("ledger_under_test", Path(__file__).parents[1] / "app/models/ledger.py")
    module = importlib.util.module_from_spec(spec)
    with patch.dict(sys.modules, {"app.models.db": db, "psycopg2.extras": extras}):
        spec.loader.exec_module(module)
    return module


def accounts():
    return [
        {"account_id": 1, "balance": Decimal("500.25"), "status": "ACTIVE", "is_active": True},
        {"account_id": 2, "balance": Decimal("10.10"), "status": "ACTIVE", "is_active": True},
    ]


class LedgerTests(unittest.TestCase):
    def payload(self, **changes):
        return TransferRequest(**{"source_account_id": 1, "destination_account_id": 2,
                                  "amount": "25.11", "request_id": uuid4(), **changes})

    def test_positive_decimal_and_invalid_amounts(self):
        self.assertEqual(self.payload(amount="0.01").amount, Decimal("0.01"))
        for value in ["0", "-1", "1.001", "NaN", "10000000000000.00"]:
            with self.subTest(value=value), self.assertRaises(ValidationError):
                self.payload(amount=value)

    def test_transfer_writes_balances_two_entries_and_audit(self):
        cursor = FakeCursor(accounts())
        receipt = load_model(cursor).transfer_between_own_accounts(7, self.payload())
        self.assertEqual(receipt["amount"], Decimal("25.11"))
        updates = [params for sql,params in cursor.calls if sql.startswith("UPDATE accounts")]
        self.assertEqual(updates, [(Decimal("475.14"), 1), (Decimal("35.21"), 2)])
        entries = [params for sql,params in cursor.calls if sql.startswith("INSERT INTO ledger")]
        self.assertEqual([p[2] for p in entries], [Decimal("-25.11"), Decimal("25.11")])
        self.assertEqual(sum(p[2] for p in entries), Decimal("0.00"))
        self.assertTrue(any(sql.startswith("INSERT INTO audit_logs") for sql,_ in cursor.calls))

    def assert_blocked(self, cursor, body, expected):
        with self.assertRaises(HTTPException) as err:
            load_model(cursor).transfer_between_own_accounts(7, body)
        self.assertEqual(err.exception.status_code, expected)
        self.assertFalse(any(sql.startswith(("INSERT", "UPDATE")) for sql,_ in cursor.calls))

    def test_insufficient_funds(self):
        self.assert_blocked(FakeCursor(accounts()), self.payload(amount="500.26"), 409)

    def test_nonowned_account(self):
        self.assert_blocked(FakeCursor(accounts()[:1]), self.payload(), 404)

    def test_same_account(self):
        self.assert_blocked(FakeCursor(accounts()), self.payload(destination_account_id=1), 422)

    def test_frozen_account(self):
        records = accounts()
        records[1]["status"] = "FROZEN"
        self.assert_blocked(FakeCursor(records), self.payload(), 409)

    def test_exact_replay_returns_receipt_without_new_writes(self):
        body = self.payload()
        cursor = FakeCursor(accounts(), {"reference": f"FG-{body.request_id}", "amount": body.amount,
                          "source_account_id": 1, "destination_account_id": 2,
                          "txn_type": "TRANSFER", "status": "COMPLETED"})
        result = load_model(cursor).transfer_between_own_accounts(7, body)
        self.assertEqual(result["reference"], f"FG-{body.request_id}")
        self.assertFalse(any(sql.startswith(("INSERT", "UPDATE")) for sql,_ in cursor.calls))

    def test_request_id_conflict(self):
        body = self.payload()
        cursor = FakeCursor(accounts(), {"reference": f"FG-{body.request_id}", "amount": Decimal("1"),
                          "source_account_id": 1, "destination_account_id": 2,
                          "txn_type": "TRANSFER", "status": "COMPLETED"})
        self.assert_blocked(cursor, body, 409)


if __name__ == "__main__":
    unittest.main()
