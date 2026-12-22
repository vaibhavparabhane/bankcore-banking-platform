"""
BankCore Database RBAC Seeder Script.
Populates standard roles and default demo users for local development and testing.
"""

from app.config import settings
from app.models.db import close_db_pool, get_db_cursor, init_db_pool
from app.utils.password_utils import hash_password

ROLES = ["CUSTOMER", "BANK_OFFICER", "ADMIN"]

DEMO_USERS = [
    {
        "email": "admin@finguard.test",
        "password": "Admin@123",
        "role": "ADMIN",
        "name": "System Administrator",
    },
    {
        "email": "officer@finguard.test",
        "password": "Officer@123",
        "role": "BANK_OFFICER",
        "name": "Bank Officer",
    },
    {
        "email": "customer@finguard.test",
        "password": "Customer@123",
        "role": "CUSTOMER",
        "name": "Demo Customer",
    },
    {
        "email": "second.customer@finguard.test",
        "password": "Customer@123",
        "role": "CUSTOMER",
        "name": "Second Customer",
    },
    {
        "email": "customer3@finguard.test",
        "password": "Customer@123",
        "role": "CUSTOMER",
        "name": "Customer Three",
    },
    {
        "email": "customer4@finguard.test",
        "password": "Customer@123",
        "role": "CUSTOMER",
        "name": "Customer Four",
    },
    {
        "email": "customer5@finguard.test",
        "password": "Customer@123",
        "role": "CUSTOMER",
        "name": "Customer Five",
    },
    {
        "email": "admin@finguard.com",
        "password": "AdminPass123!",
        "role": "ADMIN",
        "name": "System Administrator",
    },
    {
        "email": "officer@finguard.com",
        "password": "OfficerPass123!",
        "role": "BANK_OFFICER",
        "name": "Bank Officer",
    },
    {
        "email": "customer@finguard.com",
        "password": "CustomerPass123!",
        "role": "CUSTOMER",
        "name": "Customer User",
    },
]


def _has_column(cursor, table_name: str, column_name: str) -> bool:
    """Check whether a column exists on a table in the current schema."""
    cursor.execute(
        """
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = %s
          AND column_name = %s;
        """,
        (table_name, column_name),
    )
    return cursor.fetchone() is not None


def _upsert_customer(
    cursor,
    user_id: int,
    name: str,
    email: str,
    phone: str,
    city: str,
    has_customer_number: bool,
    has_kyc_status: bool,
) -> int:
    """Insert or update a customer profile cleanly, preserving existing customer_number."""
    cursor.execute("SELECT customer_id FROM customers WHERE user_id = %s;", (user_id,))
    existing = cursor.fetchone()
    if existing:
        cursor.execute(
            """
            UPDATE customers
            SET name = %s,
                email = LOWER(%s),
                phone = COALESCE(phone, %s),
                city = COALESCE(city, %s),
                is_active = TRUE
            WHERE customer_id = %s
            RETURNING customer_id, name;
            """,
            (name, email, phone, city, existing["customer_id"]),
        )
        row = cursor.fetchone()
        return row["customer_id"]

    if has_customer_number:
        while True:
            cursor.execute("SELECT nextval('customers_customer_id_seq') AS seq;")
            seq = cursor.fetchone()["seq"]
            candidate = f"CUST-{seq:06d}"
            cursor.execute("SELECT 1 FROM customers WHERE customer_number = %s;", (candidate,))
            if not cursor.fetchone():
                customer_number = candidate
                break

        if has_kyc_status:
            cursor.execute(
                """
                INSERT INTO customers (
                    customer_id, user_id, customer_number, name, email, phone, city, is_active, kyc_status
                )
                VALUES (%s, %s, %s, %s, LOWER(%s), %s, %s, TRUE, 'VERIFIED')
                RETURNING customer_id, name;
                """,
                (seq, user_id, customer_number, name, email, phone, city),
            )
        else:
            cursor.execute(
                """
                INSERT INTO customers (
                    customer_id, user_id, customer_number, name, email, phone, city, is_active
                )
                VALUES (%s, %s, %s, %s, LOWER(%s), %s, %s, TRUE)
                RETURNING customer_id, name;
                """,
                (seq, user_id, customer_number, name, email, phone, city),
            )
    else:
        cursor.execute(
            """
            INSERT INTO customers (user_id, name, email, phone, city, is_active)
            VALUES (%s, %s, LOWER(%s), %s, %s, TRUE)
            RETURNING customer_id, name;
            """,
            (user_id, name, email, phone, city),
        )
    row = cursor.fetchone()
    return row["customer_id"]


def seed_rbac():
    """Seeds the database with required roles and default demo users."""
    print("[*] Initializing database pool...")
    init_db_pool()

    try:
        with get_db_cursor() as cursor:
            users_has_name = _has_column(cursor, "users", "name")
            cust_has_number = _has_column(cursor, "customers", "customer_number")
            cust_has_kyc = _has_column(cursor, "customers", "kyc_status")

        # 1. Seed Roles
        print("[*] Seeding RBAC roles...")
        role_map = {}
        for role_name in ROLES:
            with get_db_cursor(commit=True) as cursor:
                cursor.execute(
                    """
                    INSERT INTO roles (name)
                    VALUES (%s)
                    ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name
                    RETURNING role_id, name;
                    """,
                    (role_name,),
                )
                row = cursor.fetchone()
                role_map[role_name] = row["role_id"]
                print(f"    [+] Role: {role_name} (ID: {row['role_id']})")

        # 2. Seed Demo Users
        print("\n[*] Seeding demo accounts...")
        user_id_map = {}
        for user_data in DEMO_USERS:
            email = user_data["email"].lower()
            pw_hash = hash_password(user_data["password"])
            role_id = role_map[user_data["role"]]
            display_name = user_data["name"]

            with get_db_cursor(commit=True) as cursor:
                if users_has_name:
                    cursor.execute(
                        """
                        INSERT INTO users (name, email, password_hash, role_id, is_active, failed_attempts, locked_until)
                        VALUES (%s, %s, %s, %s, TRUE, 0, NULL)
                        ON CONFLICT (email) DO UPDATE
                        SET name = COALESCE(users.name, EXCLUDED.name),
                            password_hash = EXCLUDED.password_hash,
                            role_id = EXCLUDED.role_id,
                            is_active = TRUE,
                            failed_attempts = 0,
                            locked_until = NULL
                        RETURNING user_id, email;
                        """,
                        (display_name, email, pw_hash, role_id),
                    )
                else:
                    cursor.execute(
                        """
                        INSERT INTO users (email, password_hash, role_id, is_active, failed_attempts, locked_until)
                        VALUES (%s, %s, %s, TRUE, 0, NULL)
                        ON CONFLICT (email) DO UPDATE
                        SET password_hash = EXCLUDED.password_hash,
                            role_id = EXCLUDED.role_id,
                            is_active = TRUE,
                            failed_attempts = 0,
                            locked_until = NULL
                        RETURNING user_id, email;
                        """,
                        (email, pw_hash, role_id),
                    )
                user_row = cursor.fetchone()
                user_id_map[email] = user_row["user_id"]
                print(
                    f"    [+] User: {user_row['email']:<32} | Role: {user_data['role']:<14} | Default Password: {user_data['password']}"
                )

        # 3. Seed Customers & Accounts
        print("\n[*] Seeding customers and banking accounts...")
        demo_cust_user_id = user_id_map.get("customer@finguard.test")
        second_cust_user_id = user_id_map.get("second.customer@finguard.test")

        if demo_cust_user_id:
            with get_db_cursor(commit=True) as cursor:
                cust_1_id = _upsert_customer(
                    cursor,
                    demo_cust_user_id,
                    "Demo Customer",
                    "customer@finguard.test",
                    "+91 98765 43210",
                    "Pune",
                    cust_has_number,
                    cust_has_kyc,
                )
                print(f"    [+] Customer: Demo Customer (ID: {cust_1_id}, City: Pune)")

                # Account 1: SAVINGS with 50,000.00
                cursor.execute(
                    """
                    INSERT INTO accounts (account_number, customer_id, account_type, nickname, balance, status, is_active)
                    VALUES ('100000000001', %s, 'SAVINGS', 'Primary Savings', 50000.00, 'ACTIVE', TRUE)
                    ON CONFLICT (account_number) DO UPDATE
                    SET account_number = EXCLUDED.account_number
                    RETURNING account_id, account_number, balance;
                    """,
                    (cust_1_id,),
                )
                acc_savings = cursor.fetchone()
                savings_id = acc_savings["account_id"]
                print(f"        [+] Account: {acc_savings['account_number']} (SAVINGS) | Balance: ₹{acc_savings['balance']}")

                # Account 2: CURRENT with 0.00 (ready for close testing)
                cursor.execute(
                    """
                    INSERT INTO accounts (account_number, customer_id, account_type, nickname, balance, status, is_active)
                    VALUES ('100000000002', %s, 'CURRENT', 'Checking Account', 0.00, 'ACTIVE', TRUE)
                    ON CONFLICT (account_number) DO UPDATE
                    SET account_number = EXCLUDED.account_number
                    RETURNING account_id, account_number, balance;
                    """,
                    (cust_1_id,),
                )
                acc_current = cursor.fetchone()
                print(f"        [+] Account: {acc_current['account_number']} (CURRENT) | Balance: ₹{acc_current['balance']}")

                # DEPOSIT transaction and ledger entry for SAVINGS
                cursor.execute(
                    """
                    INSERT INTO transactions (reference, source_account_id, destination_account_id, amount, txn_type, status, description)
                    VALUES ('TXN-INIT-SAVINGS-001', NULL, %s, 50000.00, 'DEPOSIT', 'COMPLETED', 'Opening balance deposit')
                    ON CONFLICT (reference) DO UPDATE SET amount = EXCLUDED.amount
                    RETURNING txn_id, reference;
                    """,
                    (savings_id,),
                )
                txn = cursor.fetchone()
                txn_id = txn["txn_id"]

                # Ledger entry
                cursor.execute("SELECT ledger_id FROM ledger WHERE txn_id = %s AND account_id = %s;", (txn_id, savings_id))
                if not cursor.fetchone():
                    cursor.execute(
                        """
                        INSERT INTO ledger (txn_id, account_id, delta, balance_after)
                        VALUES (%s, %s, 50000.00, 50000.00);
                        """,
                        (txn_id, savings_id),
                    )
                print(f"        [+] Ledger & Transaction: {txn['reference']} (Delta: +₹50,000.00, Balance After: ₹50,000.00)")

        if second_cust_user_id:
            with get_db_cursor(commit=True) as cursor:
                cust_2_id = _upsert_customer(
                    cursor,
                    second_cust_user_id,
                    "Second Customer",
                    "second.customer@finguard.test",
                    "+91 98765 00002",
                    "Mumbai",
                    cust_has_number,
                    cust_has_kyc,
                )
                print(f"    [+] Customer: Second Customer (ID: {cust_2_id}, City: Mumbai)")

                cursor.execute(
                    """
                    INSERT INTO accounts (account_number, customer_id, account_type, nickname, balance, status, is_active)
                    VALUES ('200000000001', %s, 'SAVINGS', 'Personal Savings', 0.00, 'ACTIVE', TRUE)
                    ON CONFLICT (account_number) DO UPDATE
                    SET account_number = EXCLUDED.account_number
                    RETURNING account_id, account_number, balance;
                    """,
                    (cust_2_id,),
                )
                acc_second = cursor.fetchone()
                print(f"        [+] Account: {acc_second['account_number']} (SAVINGS) | Balance: ₹{acc_second['balance']}")

        # Ensure remaining demo CUSTOMER users also have customer profiles
        extra_customers = [
            ("customer@finguard.com", "Customer User", "+919876500003", "Pune"),
            ("customer3@finguard.test", "Customer Three", "+919876500004", "Delhi"),
            ("customer4@finguard.test", "Customer Four", "+919876500005", "Bengaluru"),
            ("customer5@finguard.test", "Customer Five", "+919876500006", "Chennai"),
        ]
        for email, name, phone, city in extra_customers:
            uid = user_id_map.get(email)
            if uid:
                with get_db_cursor(commit=True) as cursor:
                    _upsert_customer(
                        cursor,
                        uid,
                        name,
                        email,
                        phone,
                        city,
                        cust_has_number,
                        cust_has_kyc,
                    )

        print("\n[SUCCESS] RBAC roles, demo accounts, customers, and ledger seeded!")

    finally:
        close_db_pool()


if __name__ == "__main__":
    seed_rbac()
