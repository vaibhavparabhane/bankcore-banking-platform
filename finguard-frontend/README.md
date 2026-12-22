# BankCore Web UI (Frontend)

Plain HTML5, CSS3, and vanilla JavaScript ES modules frontend (no build tools or external frameworks). Connects to the BankCore FastAPI backend at `http://127.0.0.1:8000` (configured in `assets/js/shared/config.js`).

> For backend setup, PostgreSQL schema/seeding, ACIDCore verification, and the full demonstration walkthrough, see [finguard-backend/README.md](../finguard-backend/README.md). Keep both servers running.

---

## How to Run

```powershell
cd finguard-frontend
python serve.py
# Or: python -m http.server 3000
```

Open **http://localhost:3000** in your browser.

---

## Demo Logins & Role Areas

| Role | Email | Password | Area |
|---|---|---|---|
| **CUSTOMER** | `customer@finguard.test` | `Customer@123` | `/customer/` — Balance summary, own masked accounts, own-account transfers, statements, service requests, KYC profile |
| **BANK_OFFICER** | `officer@finguard.test` | `Officer@123` | `/officer/` — Branch dashboard, customer onboarding, account lifecycle, cash counter, statements, service queue |
| **ADMIN** | `admin@finguard.test` | `Admin@123` | `/admin/` — System dashboard, user management, customers, accounts, statements, service requests, audit activity |

---

## Structure

```
finguard-frontend/
├── index.html             # Entry router (redirects to role dashboard or login)
├── login.html             # Sign-in page
├── unauthorized.html      # 403 Forbidden page
├── not-found.html         # 404 Not Found page
├── serve.py               # No-cache HTTP server (port 3000)
├── admin/                 # Admin pages (dashboard, users, customers, accounts, statements, requests, audit)
├── officer/               # Bank Officer pages (dashboard, customers, accounts, cash, statements, requests)
├── customer/              # Customer pages (dashboard, accounts, transfer, statements, requests, profile)
├── tests/                 # Optional Node 22+ client unit tests (client-tests.mjs)
└── assets/
    ├── css/               # Theme tokens, layout, components, dashboard, page styles
    └── js/
        ├── app.js         # App shell, session guard, navigation, logout
        ├── pages/         # Page registry & role/shared controllers
        ├── services/      # API calls (/users, /customers, /accounts, /dashboard, banking/service/audit)
        └── shared/        # Auth, API refresh wrapper, filter bar, UI components, utils
```

---

## Key Features
- **Role-Based Guard**: Validates session via `/users/me` and enforces area access (`/admin/`, `/officer/`, `/customer/`).
- **Automatic Token Refresh**: Refreshes expired JWT access tokens transparently using `/auth/refresh`.
- **Dynamic Dashboards & Filters**: All KPIs, charts, dropdown options, statements, transfers, service requests, and paginated lists load from the backend with INR (`₹`) formatting.
- **Quick Navigation & Themes**: Light/dark themes and `Ctrl+K` authorized page finder.

---

## Optional Frontend Tests

Requires Node.js 22+ (not required to run the app itself):
```powershell
cd finguard-frontend
node --test tests/client-tests.mjs
```
