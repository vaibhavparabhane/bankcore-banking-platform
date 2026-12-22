"""Two-phase WAL durability demonstration for a dedicated *_test database.

Run from backend: python tests/verify_wal_restart.py prepare
Restart *only* the local test PostgreSQL server manually.
Run: python tests/verify_wal_restart.py verify
Run: python tests/verify_wal_restart.py cleanup
No automatic server restarts and no changes to the main application schema.
"""
import argparse
import json
from pathlib import Path
import sys
from uuid import uuid4

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from postgres_fixture import Fixture

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command",choices=["prepare","verify","cleanup"])
    parser.add_argument("--checkpoint",type=Path,default=Path("acidcore_wal_checkpoint.json"))
    args=parser.parse_args()
    path=args.checkpoint
    if args.command=="prepare":
        if path.exists():raise SystemExit("Checkpoint exists. Verify/cleanup or use another --checkpoint.")
        from app.models import ledger
        from app.schemas.ledger_schemas import TransferRequest
        fixture=Fixture()
        try:
            fixture.create().seed()
            receipt=ledger.transfer_between_own_accounts(fixture.user,TransferRequest(
                source_account_id=fixture.a,destination_account_id=fixture.b,amount="125.51",request_id=uuid4()))
            data={"schema":fixture.schema,"server_before":fixture.server_identity(),
                  "reference":receipt["reference"],"amount":str(receipt["amount"]),"snapshot":fixture.snapshot()}
            with path.open("x",encoding="utf-8") as file:json.dump(data,file,indent=2)
            print(json.dumps(data,indent=2))
            print("Committed. Restart the dedicated test PostgreSQL server, then run verify.")
        except BaseException:
            if fixture.created:fixture.drop()
            raise
        finally:fixture.close()
    else:
        data=json.loads(path.read_text(encoding="utf-8"))
        fixture=Fixture(data["schema"])
        server=fixture.server_identity()
        if server["database"]!=data["server_before"]["database"]:
            raise SystemExit("Different test database; refusing to continue.")
        if args.command=="cleanup":
            fixture.drop()
            print("Isolated test schema removed. Checkpoint retained as evidence.")
            return
        if server["started"]==data["server_before"]["started"]:
            raise SystemExit("PostgreSQL restart not detected. Restart the dedicated test server and retry.")
        try:
            fixture.attach()
            from app.models import db
            with db.get_db_cursor() as cur:
                cur.execute("SELECT amount,status FROM transactions WHERE reference=%s",(data["reference"],))
                receipt=cur.fetchone()
                cur.execute("""SELECT COUNT(*) AS n, SUM(l.delta) AS net FROM ledger l
                               JOIN transactions t USING(txn_id) WHERE t.reference=%s""",(data["reference"],))
                ledger=cur.fetchone()
                cur.execute("SELECT COUNT(*) AS n FROM audit_logs WHERE details->>'reference'=%s AND action='ACCOUNT_TRANSFER'",(data["reference"],))
                audit=cur.fetchone()["n"]
            if (not receipt or str(receipt["amount"])!=data["amount"] or receipt["status"]!="COMPLETED"
                or ledger["n"]!=2 or ledger["net"]!=0 or audit!=1 or fixture.snapshot()!=data["snapshot"]):
                raise SystemExit("FAIL: committed receipt, balances, ledger or audit counts differ after restart.")
            data["server_after"]=server
            data["verified"]=True
            path.write_text(json.dumps(data,indent=2),encoding="utf-8")
            print("PASS: database restart confirmed; committed transaction, balances, ledger and audit preserved.")
        finally:fixture.close()

if __name__=="__main__":main()
