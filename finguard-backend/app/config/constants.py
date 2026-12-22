"""
FinGuard Banking & System Constants.
Single source of truth for accounts, users, statuses, and validation thresholds.
Used across schema validation, SQL check constraints, and API options endpoints.
"""

# Account Domain Constants
ACCOUNT_TYPES = ["SAVINGS", "CURRENT"]
ACCOUNT_STATUSES = ["ACTIVE", "FROZEN", "CLOSED"]
MIN_FREEZE_REASON_LENGTH = 5
MAX_ACCOUNTS_PER_TYPE = 3

# User Management Domain Constants
USER_ROLES = ["ADMIN", "BANK_OFFICER", "CUSTOMER"]
STAFF_ASSIGNABLE_ROLES = ["BANK_OFFICER"]
USER_STATUS_FILTERS = ["active", "inactive", "all"]
USER_SORT_FIELDS = ["name", "email", "created_at", "role"]
USER_SORT_DIRECTIONS = ["asc", "desc"]
DEFAULT_USER_LIMIT = 20
MAX_USER_LIMIT = 100
