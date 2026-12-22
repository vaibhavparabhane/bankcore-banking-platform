# BankCore Backend

FastAPI and PostgreSQL (`psycopg2`) backend for the BankCore digital banking platform.

> Frontend UI setup: see [finguard-frontend/README.md](../finguard-frontend/README.md).

## Prerequisites

- Python 3.11 or 3.12
- PostgreSQL 14+ running on `localhost:5432`

## Setup & Run (Windows PowerShell)

```powershell
cd finguard-backend
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
```

Generate a `JWT_SECRET_KEY` and set it in `.env`, along with `DB_USER`, `DB_PASSWORD`, `DB_HOST`, and `DB_NAME`:
```powershell
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

Create the database, apply the schema, and seed initial roles and demo users:
```powershell
$env:PGPASSWORD = "postgres"
psql -U postgres -h localhost -c "CREATE DATABASE finguard;"
psql -v ON_ERROR_STOP=1 -U postgres -h localhost -d finguard -f sql/001_schema.sql
python seed_rbac.py
```

Start the API server:
```powershell
python run.py
```
- **API Base URL:** http://127.0.0.1:8000
- **API Docs (Swagger):** http://127.0.0.1:8000/docs

## Demo Accounts

| Role | Web UI Login | API Login |
|---|---|---|
| `CUSTOMER` | `customer@finguard.test` / `Customer@123` | `customer@finguard.com` / `CustomerPass123!` |
| `BANK_OFFICER` | `officer@finguard.test` / `Officer@123` | `officer@finguard.com` / `OfficerPass123!` |
| `ADMIN` | `admin@finguard.test` / `Admin@123` | `admin@finguard.com` / `AdminPass123!` |

## API Endpoints

| Area | Endpoints | Access |
|---|---|---|
| Health | `GET /` | Public |
| Auth | `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout` | Public / Token |
| Users | `GET /users/me` | Authenticated |
| User Admin | `GET /users`, `GET /users/options`, `GET/PUT /users/{id}`, `POST /users`, `POST /users/{id}/reset-password`, `POST /users/{id}/deactivate`, `DELETE /users/{id}`, `POST /users/{id}/reactivate` | `ADMIN` |
| Customers | `GET/POST /customers`, `GET/PUT/DELETE /customers/{id}`, `POST /customers/{id}/reactivate` | `BANK_OFFICER`, `ADMIN` |
| Accounts | `GET /accounts`, `GET /accounts/{id}`, `GET /accounts/{id}/statement` | All roles (`CUSTOMER` own only) |
| Account Ops | `GET /accounts/options`, `POST /accounts`, `PUT /accounts/{id}`, `POST /accounts/{id}/freeze`, `unfreeze`, `close`, `reopen`, `DELETE /accounts/{id}` | `BANK_OFFICER`, `ADMIN` |
| Transactions | `POST /accounts/transfer/own` (customer), `POST /accounts/cash/post` (officer) | `CUSTOMER` / `BANK_OFFICER` |
| Service Requests | `GET /service-requests`, `POST /service-requests`, `PATCH /service-requests/{id}` | Role-scoped |
| Audit | `GET /audit` | `ADMIN` |
| Dashboard | `GET /dashboard/summary`, `GET /dashboard/recent-activity` | Authenticated / `CUSTOMER` |
| Analytics | `GET /analytics/ping` | `ADMIN` |

## Tests

Run offline unit tests:
```powershell
python -m unittest discover -s tests -v
```

Run live PostgreSQL integration tests (requires a separate `*_test` database, e.g. `finguard_acid_test`):
```powershell
$env:FINGUARD_TEST_DSN = "host=localhost port=5432 dbname=finguard_acid_test user=postgres password=YOUR_TEST_DB_PASSWORD"
python -m unittest discover -s tests -v
Remove-Item Env:FINGUARD_TEST_DSN
```

## Structure

```
finguard-backend/
├── app/
│   ├── main.py            # FastAPI entrypoint, CORS, middleware, exception handlers
│   ├── authorization/     # RBAC dependencies & dynamic role registry
│   ├── config/            # .env settings and constants
│   ├── controllers/       # Request/response handlers
│   ├── models/            # Connection pool & parameterized PostgreSQL queries
│   ├── routes/            # API routers
│   ├── schemas/           # Pydantic models
│   ├── services/          # Business logic & audit logging
│   └── utils/             # JWT, bcrypt, retry helper, validation, logging
├── sql/
│   └── 001_schema.sql     # PostgreSQL schema, constraints & indexes
├── tests/                 # Unit tests and opt-in PostgreSQL ACID tests
├── .env.example           # Environment template
├── requirements.txt       # Python dependencies
├── run.py                 # Uvicorn runner
└── seed_rbac.py           # Roles and demo data seeder
```
