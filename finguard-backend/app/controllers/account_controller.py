"""
FinGuard Account Controller.
Request/response coordination for banking ledger account endpoints.
"""

from typing import Any, Dict, List, Optional
from app.schemas.account_schemas import (
    AccountCreate,
    AccountCreateOut,
    AccountFreezeRequest,
    AccountOptionsResponse,
    AccountOut,
    AccountReopenRequest,
    AccountUpdate,
)
from app.services import account_service


def handle_get_account_options() -> AccountOptionsResponse:
    """Retrieve system configuration options for accounts."""
    options = account_service.get_account_options()
    return AccountOptionsResponse.model_validate(options)


def handle_create_account(body: AccountCreate, current_user: Dict[str, Any]) -> AccountCreateOut:
    """Handle account creation request and return complete created record with customer and creator names."""
    created = account_service.create_account(
        customer_id=body.customer_id,
        account_type=body.account_type,
        nickname=body.nickname,
        current_user=current_user,
    )
    return AccountCreateOut.model_validate(created)


def handle_get_account(account_id: int, current_user: Dict[str, Any]) -> AccountOut:
    """Handle retrieving single account by ID with role-based scoping."""
    account = account_service.get_account(account_id, current_user)
    return AccountOut.model_validate(account)


def handle_list_accounts(
    current_user: Dict[str, Any],
    status_filter: Optional[str] = None,
    account_type_filter: Optional[str] = None,
    search: Optional[str] = None,
    limit: int = 20,
    offset: int = 0,
) -> List[AccountOut]:
    """Handle listing accounts with pagination and filters."""
    accounts = account_service.list_accounts(
        current_user=current_user,
        status_filter=status_filter,
        account_type_filter=account_type_filter,
        search=search,
        limit=limit,
        offset=offset,
    )
    return [AccountOut.model_validate(a) for a in accounts]


def handle_update_account(
    account_id: int,
    body: AccountUpdate,
    current_user: Dict[str, Any],
) -> AccountOut:
    """Handle updating account metadata."""
    updated = account_service.update_account(
        account_id=account_id,
        nickname=body.nickname,
        account_type=body.account_type,
        actor_id=current_user["user_id"],
    )
    return AccountOut.model_validate(updated)


def handle_freeze_account(
    account_id: int,
    body: AccountFreezeRequest,
    current_user: Dict[str, Any],
) -> AccountOut:
    """Handle account freeze request."""
    frozen = account_service.freeze_account(
        account_id=account_id,
        reason=body.reason,
        actor_id=current_user["user_id"],
    )
    return AccountOut.model_validate(frozen)


def handle_unfreeze_account(
    account_id: int,
    current_user: Dict[str, Any],
) -> AccountOut:
    """Handle account unfreeze request."""
    unfrozen = account_service.unfreeze_account(
        account_id=account_id,
        actor_id=current_user["user_id"],
    )
    return AccountOut.model_validate(unfrozen)


def handle_close_account(
    account_id: int,
    current_user: Dict[str, Any],
) -> AccountOut:
    """Handle account close request."""
    closed = account_service.close_account(
        account_id=account_id,
        actor_id=current_user["user_id"],
    )
    return AccountOut.model_validate(closed)


def handle_reopen_account(
    account_id: int,
    body: AccountReopenRequest,
    current_user: Dict[str, Any],
) -> AccountOut:
    """Handle account reopen request."""
    reopened = account_service.reopen_account(
        account_id=account_id,
        reason=body.reason,
        actor_id=current_user["user_id"],
    )
    return AccountOut.model_validate(reopened)
