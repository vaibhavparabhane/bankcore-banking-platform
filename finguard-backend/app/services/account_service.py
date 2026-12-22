"""
FinGuard Account Service.
Core business logic for banking ledger accounts:
- Unique 12-digit account number generation
- Row-locking ACID transactions for state transitions (freeze, unfreeze, close)
- Centralized constants for options, validation, and thresholds
- Soft delete rules (balance must be zero to close)
- Customer data isolation & account number masking
- Usability assertions for transfers/ledger ops
- Comprehensive audit logging
"""

from decimal import Decimal
from typing import Any, Dict, List, Optional
from fastapi import HTTPException, status

from app.config.constants import (
    ACCOUNT_STATUSES,
    ACCOUNT_TYPES,
    MAX_ACCOUNTS_PER_TYPE,
    MIN_FREEZE_REASON_LENGTH,
)
from app.models import account as account_model
from app.models import customer as customer_model
from app.models import user as user_model
from app.services.audit_service import log_audit


def get_account_options() -> Dict[str, Any]:
    """
    Retrieve configured account domain options and thresholds from centralized constants.
    """
    return {
        "account_types": ACCOUNT_TYPES,
        "statuses": ACCOUNT_STATUSES,
        "min_freeze_reason_length": MIN_FREEZE_REASON_LENGTH,
    }


def assert_account_usable(account: Dict[str, Any]) -> None:
    """
    Assert that an account is ACTIVE and ready to process financial transactions (deposit, transfer, withdrawal).
    Raises an appropriate HTTPException if account is frozen, closed, or deactivated.
    """
    acc_status = account.get("status")
    if acc_status == "FROZEN":
        reason = account.get("freeze_reason") or "administrative hold"
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Account is frozen: {reason}",
        )
    if acc_status == "CLOSED":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Account is closed.",
        )
    if acc_status != "ACTIVE" or not account.get("is_active", True):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Account status '{acc_status}' is not usable for transactions.",
        )


def _format_account(account: Dict[str, Any], caller_role: str) -> Dict[str, Any]:
    """
    Format money balance as a 2-decimal string.
    Masks account number to last 4 digits for CUSTOMER role; staff sees full 12 digits.
    """
    formatted = dict(account)
    raw_balance = formatted.get("balance", 0)
    formatted["balance"] = f"{Decimal(str(raw_balance)):.2f}"

    if caller_role.strip().upper() == "CUSTOMER":
        full_num = formatted.get("account_number", "")
        formatted["account_number"] = f"********{full_num[-4:]}" if len(full_num) >= 4 else full_num

    return formatted


def create_account(
    customer_id: int,
    account_type: str,
    nickname: Optional[str] = None,
    current_user: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """
    Create a new account starting at balance 0.00.
    - Validates account_type against centralized ACCOUNT_TYPES (422 if unknown)
    - Verifies customer exists (404 if not found)
    - Verifies customer is active (409 if inactive)
    - Stores created_by from signed-in user
    - Returns full details including customer_name and created_by_name
    """
    # 1. Validate account_type against centralized list
    normalized_type = account_type.strip().upper() if account_type else ""
    if normalized_type not in ACCOUNT_TYPES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Invalid account type '{account_type}'. Allowed types are: {', '.join(ACCOUNT_TYPES)}.",
        )

    # 2. Verify customer exists
    customer = customer_model.get_customer_by_id(customer_id)
    if not customer:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Customer with ID {customer_id} does not exist.",
        )

    # 3. Verify customer is active
    if not customer.get("is_active", True):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Customer '{customer['name']}' is inactive. Cannot open account for an inactive customer.",
        )

    # Check linked user status
    linked_user = user_model.get_user_by_id(customer["user_id"])
    if linked_user and not linked_user.get("is_active", True):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"User account for customer '{customer['name']}' is inactive.",
        )

    # 3b. Enforce per-type active account limit
    active_type_count = account_model.count_customer_accounts_by_type(customer_id, normalized_type)
    if active_type_count >= MAX_ACCOUNTS_PER_TYPE:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Per-type account limit reached. Customer already has {active_type_count} active {normalized_type} accounts (max {MAX_ACCOUNTS_PER_TYPE}).",
        )

    # 4. Extract creator user details
    creator_id = current_user.get("user_id") if current_user else None
    creator_name = current_user.get("email") or f"User #{creator_id}" if current_user else "System"

    # 5. Generate unique 12-digit account number with collision retry
    account_number = account_model.generate_unique_account_number()

    # 6. Create account record
    created = account_model.create_account(
        account_number=account_number,
        customer_id=customer_id,
        account_type=normalized_type,
        nickname=nickname.strip() if nickname else None,
        created_by=creator_id,
    )

    # 7. Audit logging
    log_audit(
        action="ACCOUNT_CREATED",
        user_id=creator_id,
        details={
            "account_id": created["account_id"],
            "account_number": account_number,
            "customer_id": customer_id,
            "customer_name": customer["name"],
            "account_type": created["account_type"],
            "nickname": created.get("nickname"),
            "created_by": creator_id,
            "created_by_name": creator_name,
        },
    )

    return {
        "account_id": created["account_id"],
        "account_number": account_number,  # Full account number
        "account_type": created["account_type"],
        "nickname": created.get("nickname"),
        "balance": "0.00",
        "status": created["status"],
        "customer_name": customer["name"],
        "created_by_name": creator_name,
        "created_at": created["created_at"],
    }


def get_account(account_id: int, current_user: Dict[str, Any]) -> Dict[str, Any]:
    """
    Retrieve single account by ID.
    Enforces strict isolation: CUSTOMER can only see accounts belonging to their own customer record.
    Another customer's account returns 404 (never revealing existence).
    """
    account = account_model.get_account_by_id(account_id)
    if not account:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Account not found.",
        )

    caller_role = (current_user.get("role") or "").strip().upper()
    if caller_role == "CUSTOMER":
        cust = customer_model.get_customer_by_user_id(current_user["user_id"])
        if not cust or account["customer_id"] != cust["customer_id"]:
            # Never reveal existence of another customer's account
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Account not found.",
            )

    return _format_account(account, caller_role)


def list_accounts(
    current_user: Dict[str, Any],
    status_filter: Optional[str] = None,
    account_type_filter: Optional[str] = None,
    search: Optional[str] = None,
    limit: int = 20,
    offset: int = 0,
) -> List[Dict[str, Any]]:
    """
    List accounts with pagination and filters.
    Automatically scopes CUSTOMER role to only their own customer record accounts.
    """
    caller_role = (current_user.get("role") or "").strip().upper()
    scoped_customer_id: Optional[int] = None

    if caller_role == "CUSTOMER":
        cust = customer_model.get_customer_by_user_id(current_user["user_id"])
        if not cust:
            return []
        scoped_customer_id = cust["customer_id"]

    accounts = account_model.list_accounts(
        customer_id=scoped_customer_id,
        status=status_filter,
        account_type=account_type_filter,
        search=search,
        limit=limit,
        offset=offset,
    )

    return [_format_account(acc, caller_role) for acc in accounts]


def update_account(
    account_id: int,
    nickname: Optional[str],
    account_type: Optional[str],
    actor_id: Optional[int] = None,
) -> Dict[str, Any]:
    """
    Update only nickname and account_type.
    Never alters balance, status, account_number, customer_id, or created_by.
    Cannot update closed accounts.
    """
    existing = account_model.get_account_by_id(account_id)
    if not existing:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Account not found.",
        )

    if existing["status"] == "CLOSED":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot update a closed account.",
        )

    if account_type is not None:
        normalized_type = account_type.strip().upper()
        if normalized_type not in ACCOUNT_TYPES:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Invalid account type '{account_type}'. Allowed types are: {', '.join(ACCOUNT_TYPES)}.",
            )
    else:
        normalized_type = None

    updated = account_model.update_account_info(
        account_id=account_id,
        nickname=nickname,
        account_type=normalized_type,
    )

    log_audit(
        action="ACCOUNT_UPDATED",
        user_id=actor_id,
        details={
            "account_id": account_id,
            "before": {"nickname": existing.get("nickname"), "account_type": existing.get("account_type")},
            "after": {"nickname": updated.get("nickname"), "account_type": updated.get("account_type")},
        },
    )

    return _format_account(updated, caller_role="ADMIN")


def freeze_account(account_id: int, reason: str, actor_id: int) -> Dict[str, Any]:
    """
    Freeze an ACTIVE account in a row-locked ACID transaction.
    """
    if len(reason.strip()) < MIN_FREEZE_REASON_LENGTH:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Freeze reason must be at least {MIN_FREEZE_REASON_LENGTH} characters long.",
        )

    try:
        frozen = account_model.freeze_account_tx(account_id=account_id, reason=reason, user_id=actor_id)
    except LookupError:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Account not found.",
        )
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(e),
        )

    log_audit(
        action="ACCOUNT_FROZEN",
        user_id=actor_id,
        details={
            "account_id": account_id,
            "account_number": frozen.get("account_number"),
            "freeze_reason": reason,
        },
    )

    return _format_account(frozen, caller_role="ADMIN")


def unfreeze_account(account_id: int, actor_id: int) -> Dict[str, Any]:
    """
    Unfreeze a FROZEN account in a row-locked ACID transaction.
    """
    try:
        unfrozen = account_model.unfreeze_account_tx(account_id=account_id, user_id=actor_id)
    except LookupError:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Account not found.",
        )
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(e),
        )

    log_audit(
        action="ACCOUNT_UNFROZEN",
        user_id=actor_id,
        details={
            "account_id": account_id,
            "account_number": unfrozen.get("account_number"),
        },
    )

    return _format_account(unfrozen, caller_role="ADMIN")


def close_account(account_id: int, actor_id: int) -> Dict[str, Any]:
    """
    Close an account in a row-locked ACID transaction.
    Soft delete rule: balance must be exactly 0.00. Never DELETE rows.
    """
    try:
        closed = account_model.close_account_tx(account_id=account_id, user_id=actor_id)
    except LookupError:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Account not found.",
        )
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(e),
        )

    log_audit(
        action="ACCOUNT_CLOSED",
        user_id=actor_id,
        details={
            "account_id": account_id,
            "account_number": closed.get("account_number"),
            "closed_by": actor_id,
        },
    )

    return _format_account(closed, caller_role="ADMIN")


def reopen_account(account_id: int, reason: str, actor_id: int) -> Dict[str, Any]:
    """
    Reopen a closed account with auditable reason.
    Enforces CLOSED status, active customer, and per-type limits.
    """
    clean_reason = (reason or "").strip()
    if len(clean_reason) < MIN_FREEZE_REASON_LENGTH:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Reopen reason must be at least {MIN_FREEZE_REASON_LENGTH} characters.",
        )

    try:
        reopened = account_model.reopen_account_tx(account_id, clean_reason, actor_id)
    except LookupError:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Account with ID {account_id} does not exist.",
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        )

    log_audit(
        action="ACCOUNT_REOPENED",
        user_id=actor_id,
        details={
            "account_id": account_id,
            "account_number": reopened["account_number"],
            "customer_id": reopened["customer_id"],
            "reason": clean_reason,
        },
    )

    return _format_account(reopened, caller_role="ADMIN")
