# BankCore Frontend

Vanilla HTML5, CSS3, and ES module JavaScript web UI. Connects to the BankCore API at `http://127.0.0.1:8000` (configured in `assets/js/shared/config.js`).

> Backend & database setup: see [finguard-backend/README.md](../finguard-backend/README.md).

## Prerequisites

- Python 3 (to run the local static server)
- BankCore backend running on http://127.0.0.1:8000

## Run

```powershell
cd finguard-frontend
python serve.py
```

Open http://localhost:3000 in your browser.

## Demo Accounts

| Role | Email | Password | Portal Path |
|---|---|---|---|
| `CUSTOMER` | `customer@finguard.test` | `Customer@123` | `/customer/` |
| `BANK_OFFICER` | `officer@finguard.test` | `Officer@123` | `/officer/` |
| `ADMIN` | `admin@finguard.test` | `Admin@123` | `/admin/` |

## Tests

Optional unit tests (requires Node.js 22+):
```powershell
cd finguard-frontend
node --test tests/client-tests.mjs
```

## Structure

```
finguard-frontend/
├── index.html             # Entry router (redirects to role dashboard or login)
├── login.html             # Sign-in page
├── unauthorized.html      # 403 Forbidden page
├── not-found.html         # 404 Not Found page
├── serve.py               # Local HTTP server (port 3000)
├── admin/                 # Admin pages (dashboard, users, customers, accounts, statements, requests, audit)
├── officer/               # Officer pages (dashboard, customers, accounts, cash, statements, requests)
├── customer/              # Customer pages (dashboard, accounts, transfer, statements, requests, profile)
├── tests/                 # Optional client unit tests (client-tests.mjs)
└── assets/
    ├── css/               # Stylesheets and theme tokens
    └── js/
        ├── app.js         # App bootstrap and RBAC shell
        ├── pages/         # Page registry and view controllers
        ├── services/      # Backend API service modules
        └── shared/        # Config, auth, API wrapper, UI components, utils
```
