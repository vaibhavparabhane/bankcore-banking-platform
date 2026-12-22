"""
FinGuard Dynamic Database-Driven RBAC Permissions & Role Registry.
Roles are queried and cached dynamically from the PostgreSQL 'roles' table.
Any new role inserted into PostgreSQL is immediately recognized without code modification.
"""

from threading import Lock
import time
from typing import Dict, Set


class SystemRole:
    """Standard FinGuard system role identifiers."""
    CUSTOMER = "CUSTOMER"
    BANK_OFFICER = "BANK_OFFICER"
    ADMIN = "ADMIN"


# Backward compatibility alias for route definitions
Role = SystemRole

# Standard role actions privilege matrix
_DEFAULT_ROLE_PERMISSIONS: Dict[str, Set[str]] = {
    SystemRole.CUSTOMER: {
        "view_own_profile",
        "view_own_accounts",
        "view_own_transactions",
    },
    SystemRole.BANK_OFFICER: {
        "view_own_profile",
        "view_all_users",
        "manage_customer_accounts",
        "view_transactions",
    },
    SystemRole.ADMIN: {
        "view_own_profile",
        "view_all_users",
        "manage_all_users",
        "view_analytics",
        "view_fraud_metrics",
        "system_configuration",
    },
}


class DynamicRoleRegistry:
    """
    Thread-safe dynamic role cache synchronized with PostgreSQL 'roles' table.
    Enables runtime addition and recognition of new roles directly from the database.
    """

    def __init__(self, cache_ttl_seconds: float = 30.0):
        self._cache_ttl = cache_ttl_seconds
        self._cached_roles: Set[str] = set()
        self._last_fetch: float = 0.0
        self._lock = Lock()
        self._custom_permissions: Dict[str, Set[str]] = {}

    def get_roles(self, force_refresh: bool = False) -> Set[str]:
        """
        Fetch active roles dynamically from the PostgreSQL 'roles' table.
        Cached in-memory with a TTL to prevent per-request database overhead.
        """
        now = time.monotonic()
        with self._lock:
            if force_refresh or not self._cached_roles or (now - self._last_fetch) > self._cache_ttl:
                try:
                    from app.models.user import get_all_roles
                    db_rows = get_all_roles()
                    self._cached_roles = {r["name"].upper() for r in db_rows}
                    self._last_fetch = now
                except Exception:
                    # Fallback to standard system roles if DB pool is initializing
                    if not self._cached_roles:
                        self._cached_roles = {
                            SystemRole.CUSTOMER,
                            SystemRole.BANK_OFFICER,
                            SystemRole.ADMIN,
                        }
            return set(self._cached_roles)

    def is_valid_role(self, role_name: str) -> bool:
        """
        Validate whether a role exists in PostgreSQL.
        Checks cache first, then falls back to direct query to catch newly added roles immediately.
        """
        normalized = role_name.strip().upper()
        if normalized in self.get_roles():
            return True

        # Cache miss: query database directly to ensure instant recognition of newly added roles
        try:
            from app.models.user import get_role_by_name
            db_role = get_role_by_name(normalized)
            if db_role:
                with self._lock:
                    self._cached_roles.add(normalized)
                return True
        except Exception:
            pass

        return False

    def register_role_permissions(self, role: str, permissions: Set[str]) -> None:
        """Dynamically assign allowed action permissions to a role."""
        with self._lock:
            self._custom_permissions[role.upper()] = set(permissions)

    def get_role_permissions(self, role: str) -> Set[str]:
        """Retrieve granted actions for a role from default or custom mappings."""
        normalized = role.upper()
        if normalized in self._custom_permissions:
            return set(self._custom_permissions[normalized])
        return set(_DEFAULT_ROLE_PERMISSIONS.get(normalized, {"view_own_profile"}))


# Global singleton instance
role_registry = DynamicRoleRegistry(cache_ttl_seconds=30.0)


def get_database_roles(force_refresh: bool = False) -> Set[str]:
    """Retrieve all current roles configured in the PostgreSQL database."""
    return role_registry.get_roles(force_refresh=force_refresh)


def is_valid_role(role_name: str) -> bool:
    """Validate whether a role exists in the PostgreSQL 'roles' table."""
    return role_registry.is_valid_role(role_name)


def get_role_permissions(role: str) -> Set[str]:
    """Retrieve allowed actions for a given role name."""
    return role_registry.get_role_permissions(role)
