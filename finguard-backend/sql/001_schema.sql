BEGIN;

-- FinGuard Complete Database Schema
-- Single-file PostgreSQL schema for fresh installation (idempotent).
-- Covers RBAC roles, users, tokens, login attempts, audit logs,
-- customers, accounts, transactions, and immutable double-entry ledger.

-- 1. Roles
CREATE TABLE IF NOT EXISTS roles (
    role_id SERIAL PRIMARY KEY,
    name VARCHAR(50) UNIQUE NOT NULL
);

-- 2. Users
CREATE TABLE IF NOT EXISTS users (
    user_id SERIAL PRIMARY KEY,
    name VARCHAR(100),
    email VARCHAR(255) UNIQUE NOT NULL,
    phone VARCHAR(30),
    city VARCHAR(100),
    address TEXT,
    password_hash VARCHAR(255) NOT NULL,
    role_id INT NOT NULL REFERENCES roles(role_id),
    is_active BOOLEAN DEFAULT TRUE NOT NULL,
    failed_attempts INT DEFAULT 0 NOT NULL,
    locked_until TIMESTAMP NULL,
    deactivated_at TIMESTAMP NULL,
    deactivated_by INT REFERENCES users(user_id) ON DELETE SET NULL,
    created_by INT REFERENCES users(user_id) ON DELETE SET NULL,
    updated_by INT REFERENCES users(user_id) ON DELETE SET NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_role_id ON users(role_id);
CREATE INDEX IF NOT EXISTS idx_users_is_active ON users(is_active);
CREATE INDEX IF NOT EXISTS idx_users_created_at ON users(created_at);
CREATE INDEX IF NOT EXISTS idx_users_city ON users(city);
CREATE UNIQUE INDEX IF NOT EXISTS uq_users_phone ON users(phone) WHERE phone IS NOT NULL;

-- 3. Refresh Tokens (hashed for secure revocation)
CREATE TABLE IF NOT EXISTS refresh_tokens (
    token_id SERIAL PRIMARY KEY,
    user_id INT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    token_hash VARCHAR(255) NOT NULL,
    expires_at TIMESTAMP NOT NULL,
    revoked BOOLEAN DEFAULT FALSE NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_token_hash ON refresh_tokens(token_hash);

-- 4. Login Attempts (security auditing & lockout forensics)
CREATE TABLE IF NOT EXISTS login_attempts (
    id SERIAL PRIMARY KEY,
    email VARCHAR(255) NOT NULL,
    success BOOLEAN NOT NULL,
    ip_address VARCHAR(45),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
);

-- 5. Audit Logs (immutable activity tracking)
CREATE TABLE IF NOT EXISTS audit_logs (
    log_id SERIAL PRIMARY KEY,
    user_id INT NULL REFERENCES users(user_id) ON DELETE SET NULL,
    action VARCHAR(100) NOT NULL,
    details JSONB DEFAULT '{}'::jsonb NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at);

-- 6. Customers (linked 1-to-1 with customer user accounts)
CREATE TABLE IF NOT EXISTS customers (
    customer_id SERIAL PRIMARY KEY,
    user_id INT UNIQUE NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    customer_number VARCHAR(32) NOT NULL,
    name VARCHAR(100) NOT NULL,
    email VARCHAR(255) NOT NULL,
    phone VARCHAR(20),
    city VARCHAR(100),
    kyc_status VARCHAR(20) DEFAULT 'VERIFIED' NOT NULL,
    is_active BOOLEAN DEFAULT TRUE NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_customers_customer_number ON customers(customer_number);
CREATE INDEX IF NOT EXISTS idx_customers_customer_number ON customers(customer_number);

-- 7. Accounts
CREATE TABLE IF NOT EXISTS accounts (
    account_id SERIAL PRIMARY KEY,
    account_number VARCHAR(12) UNIQUE NOT NULL,
    customer_id INT NOT NULL REFERENCES customers(customer_id) ON DELETE CASCADE,
    account_type VARCHAR(20) NOT NULL CHECK (account_type IN ('SAVINGS', 'CURRENT')),
    nickname VARCHAR(100),
    balance NUMERIC(15,2) NOT NULL DEFAULT 0.00 CHECK (balance >= 0),
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'FROZEN', 'CLOSED')),
    is_active BOOLEAN DEFAULT TRUE NOT NULL,
    freeze_reason TEXT,
    frozen_by INT REFERENCES users(user_id) ON DELETE SET NULL,
    created_by INT REFERENCES users(user_id) ON DELETE SET NULL,
    closed_at TIMESTAMP NULL,
    closed_by INT REFERENCES users(user_id) ON DELETE SET NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_accounts_customer_id ON accounts(customer_id);
CREATE INDEX IF NOT EXISTS idx_accounts_status ON accounts(status);
CREATE INDEX IF NOT EXISTS idx_accounts_account_number ON accounts(account_number);

-- 8. Transactions
CREATE TABLE IF NOT EXISTS transactions (
    txn_id SERIAL PRIMARY KEY,
    reference VARCHAR(64) UNIQUE NOT NULL,
    source_account_id INT REFERENCES accounts(account_id) ON DELETE SET NULL,
    destination_account_id INT REFERENCES accounts(account_id) ON DELETE SET NULL,
    amount NUMERIC(15,2) NOT NULL CHECK (amount > 0),
    txn_type VARCHAR(20) NOT NULL CHECK (txn_type IN ('DEPOSIT', 'WITHDRAWAL', 'TRANSFER')),
    status VARCHAR(20) NOT NULL DEFAULT 'COMPLETED' CHECK (status IN ('PENDING', 'COMPLETED', 'FAILED')),
    description TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_transactions_created_at ON transactions(created_at);

-- 9. Ledger (append-only double-entry balance tracking)
CREATE TABLE IF NOT EXISTS ledger (
    ledger_id SERIAL PRIMARY KEY,
    txn_id INT NOT NULL REFERENCES transactions(txn_id) ON DELETE CASCADE,
    account_id INT NOT NULL REFERENCES accounts(account_id) ON DELETE CASCADE,
    delta NUMERIC(15,2) NOT NULL,
    balance_after NUMERIC(15,2) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ledger_account_id ON ledger(account_id);
CREATE INDEX IF NOT EXISTS idx_ledger_txn_id ON ledger(txn_id);

-- 10. Customer service requests (classroom branch assistance)
CREATE TABLE IF NOT EXISTS service_requests (
    request_id BIGSERIAL PRIMARY KEY,
    customer_id INT NOT NULL REFERENCES customers(customer_id),
    account_id INT REFERENCES accounts(account_id),
    kind VARCHAR(32) NOT NULL CHECK (kind IN ('CHEQUE_BOOK','CONTACT_UPDATE','TRANSACTION_QUERY','GENERAL_HELP')),
    description VARCHAR(500) NOT NULL,
    client_request_id UUID NOT NULL UNIQUE,
    status VARCHAR(16) NOT NULL DEFAULT 'SUBMITTED'
        CHECK (status IN ('SUBMITTED','IN_REVIEW','RESOLVED','REJECTED')),
    officer_note VARCHAR(500),
    handled_by INT REFERENCES users(user_id),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_service_requests_customer ON service_requests(customer_id, request_id DESC);
CREATE INDEX IF NOT EXISTS idx_service_requests_status ON service_requests(status, request_id DESC);


-- 11. ACIDCore finite-money checks, including upgrade of an existing schema.
-- NUMERIC permits NaN; bounded comparisons reject it as well as negatives.
-- Existing bad records deliberately cause this migration to fail atomically.
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = 'accounts'::regclass
                     AND conname = 'accounts_finite_balance') THEN
        ALTER TABLE accounts ADD CONSTRAINT accounts_finite_balance
            CHECK (balance BETWEEN 0.00 AND 9999999999999.99);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = 'transactions'::regclass
                     AND conname = 'transactions_finite_amount') THEN
        ALTER TABLE transactions ADD CONSTRAINT transactions_finite_amount
            CHECK (amount > 0.00 AND amount <= 9999999999999.99);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = 'ledger'::regclass
                     AND conname = 'ledger_finite_money') THEN
        ALTER TABLE ledger ADD CONSTRAINT ledger_finite_money
            CHECK (delta BETWEEN -9999999999999.99 AND 9999999999999.99
                   AND balance_after BETWEEN 0.00 AND 9999999999999.99);
    END IF;
END $$;

COMMIT;
