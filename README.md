# BankCore — ACID-Compliant Digital Banking Platform

A role-based digital banking application for the CDAC Python project. Built with **Python**, **FastAPI**, **PostgreSQL**, **psycopg2**, **Pydantic**, **JWT/bcrypt**, **HTML**, **CSS**, and **vanilla JavaScript**—no React, Node build step, or external payment integration is required.

## Prerequisites

- **Python 3.11 or 3.12** (recommended for local development with the pinned dependencies)
- **PostgreSQL 14+** running locally (`localhost:5432`)

## Setup & Run on Windows (PowerShell)

### 1. Backend Setup
From the project root directory:
```powershell
cd finguard-backend
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
```

Generate a random `JWT_SECRET_KEY`:
```powershell
python -c "import secrets; print(secrets.token_urlsafe(48))"
```
Open `finguard-backend/.env`, set `JWT_SECRET_KEY` to the value you generated, and set `DB_USER`, `DB_PASSWORD`, `DB_HOST`, and `DB_NAME` to match your local PostgreSQL installation (defaults connect to `postgres:postgres@localhost:5432/finguard`).

### 2. Database Initialization
Create an empty PostgreSQL database named `finguard` in pgAdmin (or via `psql`), apply the schema, and seed the roles and demo accounts:
```powershell
# From finguard-backend (if using psql instead of pgAdmin)
psql -U postgres -h localhost -c "CREATE DATABASE finguard;"
psql -v ON_ERROR_STOP=1 -U postgres -h localhost -d finguard -f sql/001_schema.sql

# Seed initial RBAC roles, demo users, customers, and opening balances
python seed_rbac.py
```

Start the FastAPI backend server:
```powershell
python run.py
```
- **API Base URL:** http://127.0.0.1:8000
- **Interactive API Docs (Swagger UI):** http://127.0.0.1:8000/docs

### 3. Frontend Setup
In a second PowerShell window, from the project root directory:
```powershell
cd finguard-frontend
python serve.py
```
Open http://localhost:3000 in your browser. Keep both servers running.

### 4. Demo Login Credentials

| Role | Email | Password |
| --- | --- | --- |
| Customer | `customer@finguard.test` | `Customer@123` |
| Bank officer | `officer@finguard.test` | `Officer@123` |
| Administrator | `admin@finguard.test` | `Admin@123` |

> [!NOTE]
> Never use test data, default credentials, or a development key for real banking.

## BankCore Interface

- Purple-and-white login with password visibility toggle, optional remembered email, role-based access information, and security help.
- Consistent role-specific navigation, responsive layout, and light/dark themes. Use `Ctrl+K` to quickly jump to a page in your authorized menu.
- Customer account directory with active/frozen/closed filters, account type and name/last-four search, list/card views, exact combined recorded balance, privacy toggle, and contextual access to statements, own-account transfers, and assistance.

## Role-Based Banking Experience

| Customer | Bank Officer | Administrator |
| --- | --- | --- |
| Account dashboard and recent posted activity | Branch operations overview | Bank-wide management overview |
| Savings/current account details | Customer onboarding and account opening | User, role, and status management |
| Own-account fund transfers with review and receipt | Deposit and withdrawal counter with review and receipt | Customer and account oversight |
| Account statement filters and CSV export | Customer account lookup and statement filters | Statement review and audit explorer |
| Service requests and status tracking | Service queue and recorded decisions | Read-only service queue oversight |
| Profile, account privacy, and security | Freeze/unfreeze and account lifecycle operations | User, customer, and account controls |

Major form and record views open within the main workspace, with wide forms, field labels, back-to-list restoration, and unsaved-change protection where implemented. Transfer and cash workflows have dedicated enter, review, and receipt stages, while confirmation dialogs protect sensitive actions.

## Key Banking APIs

See http://127.0.0.1:8000/docs and [finguard-backend/README.md](finguard-backend/README.md) for the complete endpoint list (`/auth`, `/users`, `/customers`, `/accounts`, `/dashboard`, `/analytics`). Key banking ledger and service routes include:

| Route | Authority | Purpose |
| --- | --- | --- |
| `GET /dashboard/recent-activity` | Customer | Recent ledger entries from own accounts |
| `GET /accounts/{id}/statement` | Customer (own), Officer, Admin | Posted ledger with `start`/`end`, `direction`, `search`, `limit`, `offset` |
| `POST /accounts/transfer/own` | Customer | Own-account transfer |
| `POST /accounts/cash/post` | Officer | Internal counter deposit/withdrawal |
| `GET /service-requests` | All roles (customer own) | Paginated status-filtered list |
| `POST /service-requests` | Customer | Submit request |
| `PATCH /service-requests/{id}` | Officer | Record review/decision |
| `GET /audit` | Admin | Filtered, sanitized audit metadata |

Transfers and cash postings use the ACIDCore engine: exact `Decimal` validation, ordered SQL row locks, atomic postings, audited ledger entries, bounded retries on deadlock/serialization failure, and synchronous WAL safeguards. The `service_requests` table supports `SUBMITTED`, `IN_REVIEW`, `RESOLVED`, and `REJECTED` states (requests are recorded, not automatically fulfilled). Customer onboarding uses the entered initial password and creates the login and customer profile atomically without storing passwords in audit records.

## FR-3: ACIDCore Acceptance Matrix

| Requirement | Implementation |
| --- | --- |
| FR-3.1 | Officer deposit and withdrawal; customer transfer between own active accounts. |
| FR-3.2 | One database transaction contains transaction record, debit/credit, ledger rows, and audit log; success only after commit. |
| FR-3.3 | Balance validation while holding row locks; validated PostgreSQL `CHECK` constraints reject negative balances and non-finite amounts. |
| FR-3.4 | `SELECT ... ORDER BY a.account_id ASC FOR UPDATE OF a, c, u`; both accounts locked before any updates. Cash posting locks its single account. |
| FR-3.5 | All four monetary database columns are `NUMERIC(15,2)`. Python `Decimal`, decimal-string API amounts, and JavaScript `BigInt` paise comparisons; floating-point JSON amounts rejected. |
| FR-3.6 | Entire operation retried for SQLSTATE `40P01` and `40001` (4 total attempts with bounded backoff and jitter). Same request UUID retained. After exhaustion returns HTTP `503`. |
| FR-3.7 | Commit only once; rollback on exceptions, including injected crash stages. Broken connections discarded. Live test also exits a separate client process after debit. |
| FR-3.8 | Logged tables, `fsync=on`, `full_page_writes=on`, transaction-local `synchronous_commit=on`. Writes blocked when safeguards or required schema are missing. Dedicated restart-verification script included. |

### Why the Whole Transaction Is Retried

PostgreSQL aborts the failed transaction. The retry wrapper waits until the previous database context has rolled back and released its connection, then starts again from the first query. A transaction's stable reference prevents duplicate postings on same-ID client replay. Unknown connection/commit outcomes are not blindly retried; the UI preserves the original request ID for a safe reconciliation retry.

### Exact Value Example

Transfer ₹250.15 from balance ₹1,000.00 to balance ₹100.00:

| Record | Before | After |
| --- | ---: | ---: |
| Source balance | 1,000.00 | 749.85 |
| Destination balance | 100.00 | 350.15 |
| Combined balance | 1,100.00 | 1,100.00 |
| Ledger | | -250.15 and +250.15 |

API payload (decimal string, not a binary floating-point JSON number):
```json
{
  "source_account_id": 1,
  "destination_account_id": 2,
  "amount": "250.15",
  "request_id": "b8a3c517-ec04-4b03-9cd1-f736ec1589da"
}
```
Use a newly generated UUID for a genuinely new transaction; reuse it only when retrying the exact same operation. The customer and officer UI forms generate UUIDs automatically.

### Durability Verification

The posting engine checks the required table/column/constraint metadata, forces synchronous commit inside each posting, and rejects unsafe durability settings before writing. PostgreSQL WAL protects committed recorded data across a restart when storage and database configuration honor durable writes. This is not a guarantee against disk corruption, storage loss, disabled safeguards by a privileged operator, or missing backups.

Check PostgreSQL configuration in pgAdmin or `psql`:
```sql
SHOW fsync;
SHOW full_page_writes;
SHOW synchronous_commit;
```
The first two must be `on`; each posting transaction sets `synchronous_commit` locally to `on`. The app does not edit server-wide PostgreSQL settings.

Official PostgreSQL references:
- https://www.postgresql.org/docs/current/wal-async-commit.html
- https://www.postgresql.org/docs/17/mvcc-serialization-failure-handling.html

### Live PostgreSQL Acceptance Tests (Dedicated Test Database Only)

Create a separate database named `finguard_acid_test` in pgAdmin or `psql` and use the backend `venv`. The integration harness refuses databases whose names do not end in `_test`. It creates uniquely named schemas and cleans up only its own test schemas. Use only synthetic data and a separate test database.

PowerShell, from `finguard-backend`:
```powershell
$env:FINGUARD_TEST_DSN = "host=localhost port=5432 dbname=finguard_acid_test user=postgres password=YOUR_TEST_DB_PASSWORD"
python -m unittest discover -s tests -v
```
The suite checks actual PostgreSQL transaction rollback after debit, credit, ledger insertion, and audit insertion; a terminated client subprocess; real SQLSTATE retry injection; concurrent reverse transfers; concurrent withdrawals; concurrent duplicate requests; database rejection of negative and `NaN` balances; and exact balances/ledger/audit counts. The SQLSTATE test injects the error codes rather than attempting to reproduce a nondeterministic real deadlock.

For a WAL restart demonstration (only on a dedicated local test server, not a shared or production server):

```powershell
python tests/verify_wal_restart.py prepare
# Restart the PostgreSQL test service manually, e.g. via Windows Services.
python tests/verify_wal_restart.py verify
# After saving the demonstration output:
python tests/verify_wal_restart.py cleanup
Remove-Item Env:FINGUARD_TEST_DSN
```
The checker verifies that the server start time changed and that the committed transaction, ledger entries, account balances, and audit record match the checkpoint. `acidcore_wal_checkpoint.json` contains synthetic references and verification evidence, not database credentials. The script never restarts PostgreSQL itself.

## Suggested CDAC Demonstration

1. Sign in as customer (`customer@finguard.test`). View dashboard and statement, then transfer ₹250 between the seeded savings and current accounts. Check both balances and the receipt.
2. Submit a transaction enquiry against an account. Note the request reference.
3. Sign in as officer (`officer@finguard.test`). Find the account, post a test ₹500 cash deposit with a voucher description. Check the statement. Test rejection of a withdrawal exceeding available funds.
4. Find the submitted enquiry, start review, and resolve with a meaningful response.
5. Sign in as admin (`admin@finguard.test`). Review the audit entries and service request queue. Check the officer and customer role boundaries.
6. Sign back in as customer. Review your updated balance, the statement's credit filter and CSV export, and the resolved request.
7. Onboard a new test customer, open their account, sign in with the password selected during onboarding, and verify access.
8. Demonstrate account freeze and unfreeze. Do not use real personal information or real payments.

## Verification and Limits

Offline test suites include 33 backend unit tests (`tests/test_acid_core.py`, `tests/test_banking_workflows.py`, `tests/test_ledger.py`) using fake SQL cursors/connections and 11 frontend module tests (`finguard-frontend/tests/client-tests.mjs`, requiring Node 22+). Nine live PostgreSQL integration tests (`tests/test_postgres_acid.py`) are opt-in and skipped unless `FINGUARD_TEST_DSN` points to a dedicated `*_test` database; `tests/verify_wal_restart.py` provides two-phase WAL restart verification against that test database. Run the live test instructions above to establish local evidence.

```powershell
# From finguard-backend, after dependencies are installed
python -m unittest discover -s tests -v
# Optional frontend tests from finguard-frontend (Node 22+ test runner only)
node --test tests/client-tests.mjs
```

This is a development and demonstration deployment, **not a regulated or production banking service**. It has no external UPI/NEFT/IMPS payment rails, physical cash settlement, OTP integration, KYC verification service, or full bank general ledger; it records customer account ledger entries only. Statements are based on posted records, not fabricated history. CSV exports the currently displayed page, not the entire ledger. Existing unrecorded opening balances are not retrospectively reconstructed. No security or regulatory certification is claimed.
