# BankCore Backend — Banking Ledger & RBAC API

BankCore is an ACID-compliant banking ledger backend built with **FastAPI** and **PostgreSQL** (`psycopg2`, parameterized SQL, no ORM). It includes JWT authentication with refresh-token revocation, brute-force account lockout, dynamic database-driven RBAC, service requests, and audit logging.

> See the root [README.md](../README.md) for the full project guide, ACIDCore durability details, live PostgreSQL tests, and demonstration walkthrough.

---

## Prerequisites
- **Python 3.11 or 3.12** (recommended)
- **PostgreSQL 14+** running on `localhost:5432`

---

## Quick Setup & Run

### 1. Create Database & Run SQL Schema
```powershell
cd finguard-backend

# Windows (PowerShell)
$env:PGPASSWORD = "postgres"
psql -U postgres -h localhost -c "CREATE DATABASE finguard;"
psql -v ON_ERROR_STOP=1 -U postgres -h localhost -d finguard -f sql/001_schema.sql
```
*(On macOS/Linux, omit `$env:PGPASSWORD` or use `PGPASSWORD=postgres` before `psql`.)*

### 2. Install Dependencies
```powershell
python -m venv venv
.\venv\Scripts\Activate.ps1      # macOS/Linux: source venv/bin/activate
pip install -r requirements.txt
```

### 3. Configure Environment
```powershell
Copy-Item .env.example .env      # macOS/Linux: cp .env.example .env
python -c "import secrets; print(secrets.token_urlsafe(48))"
```
Set `JWT_SECRET_KEY` in `.env` to the generated key and verify `DB_USER`, `DB_PASSWORD`, `DB_HOST`, and `DB_NAME`. Default `.env.example` values connect to `postgres://postgres:postgres@localhost:5432/finguard` and serve on `http://127.0.0.1:8000`.

### 4. Seed Demo Data
```powershell
python seed_rbac.py
```

### 5. Start the Server
```powershell
python run.py
```
- **API Base URL**: http://127.0.0.1:8000
- **Swagger UI Docs**: http://127.0.0.1:8000/docs

---

## Demo Accounts

| Role | Web UI Login | API Login |
|---|---|---|
| **ADMIN** | `admin@finguard.test` / `Admin@123` | `admin@finguard.com` / `AdminPass123!` |
| **BANK_OFFICER** | `officer@finguard.test` / `Officer@123` | `officer@finguard.com` / `OfficerPass123!` |
| **CUSTOMER** | `customer@finguard.test` / `Customer@123` | `customer@finguard.com` / `CustomerPass123!` |

---

## API Summary

Test all endpoints interactively at **http://127.0.0.1:8000/docs**:

| Area | Endpoints | Access |
|---|---|---|
| **Health** | `GET /` | Public |
| **Auth** | `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout` | Public / Token |
| **Users** | `GET /users/me` | Any logged-in user |
| **User Admin** | `GET /users`, `GET /users/options`, `GET/PUT /users/{id}`, `POST /users`, `POST /users/{id}/reset-password`, `deactivate`, `reactivate` | `ADMIN` |
| **Customers** | `GET/POST /customers`, `GET/PUT/DELETE /customers/{id}`, `POST /customers/{id}/reactivate` | `BANK_OFFICER`, `ADMIN` |
| **Accounts** | `GET /accounts`, `GET /accounts/{id}`, `GET /accounts/{id}/statement` | All roles (`CUSTOMER` sees own masked accounts) |
| **Account Ops** | `GET /accounts/options`, `POST /accounts`, `PUT /accounts/{id}`, `POST /accounts/{id}/freeze`, `unfreeze`, `close`, `reopen` | `BANK_OFFICER`, `ADMIN` |
| **Transactions** | `POST /accounts/transfer/own` (customer), `POST /accounts/cash/post` (officer) | `CUSTOMER` / `BANK_OFFICER` |
| **Service Requests** | `GET /service-requests` (all roles, customer own), `POST /service-requests` (customer), `PATCH /service-requests/{id}` (officer) | Role-scoped |
| **Audit** | `GET /audit` | `ADMIN` |
| **Dashboard** | `GET /dashboard/summary` (all roles), `GET /dashboard/recent-activity` (customer) | Role-tailored |
| **Analytics** | `GET /analytics/ping` | `ADMIN` |

---

## Project Structure

```
finguard-backend/
├── app/
│   ├── main.py            # FastAPI entrypoint, CORS, middleware, exception handlers
│   ├── authorization/     # RBAC dependencies & dynamic role registry
│   ├── config/            # .env settings and constants
│   ├── controllers/       # Request/response handlers
│   ├── models/            # Connection pool & parameterized PostgreSQL queries
│   ├── routes/            # API routers (/auth, /users, /customers, /accounts, /service-requests, /audit, /dashboard, /analytics)
│   ├── schemas/           # Pydantic request/response models
│   ├── services/          # Business logic, lockouts, soft-delete rules, audit logging
│   └── utils/             # JWT, bcrypt, validation, JSON logging
├── sql/
│   └── 001_schema.sql     # Complete PostgreSQL schema & indexes
├── tests/                 # Offline unit tests, opt-in live PostgreSQL ACID tests, WAL restart checker
├── run.py                 # Uvicorn server runner
└── seed_rbac.py           # Database roles & demo account seeder
```
