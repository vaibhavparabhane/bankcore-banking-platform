"""
FinGuard Account Routes (/accounts).
Protected endpoints for core banking ledger accounts.
All endpoints use plain def (sync) for non-blocking worker thread execution.
"""

from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, Query, status

from app.authorization.dependencies import require_role
from app.authorization.permissions import Role
from app.controllers import account_controller
from app.schemas.account_schemas import (
    AccountCreate,
    AccountCreateOut,
    AccountFreezeRequest,
    AccountOptionsResponse,
    AccountOut,
    AccountReopenRequest,
    AccountUpdate,
)

router = APIRouter(prefix="/accounts", tags=["Accounts"])


@router.get(
    "/options",
    response_model=AccountOptionsResponse,
    status_code=status.HTTP_200_OK,
    summary="Get Account Configuration Options",
    description="Accessible by logged-in staff role: BANK_OFFICER and ADMIN.",
)
def get_account_options(
    _: Dict[str, Any] = Depends(require_role(Role.BANK_OFFICER, Role.ADMIN)),
) -> AccountOptionsResponse:
    """Return domain constants: allowed account types, statuses, and min freeze reason length."""
    return account_controller.handle_get_account_options()


@router.post(
    "",
    response_model=AccountCreateOut,
    status_code=status.HTTP_201_CREATED,
    summary="Create New Banking Account",
    description="Accessible ONLY by BANK_OFFICER and ADMIN roles. Validates account_type, customer existence & status.",
)
def create_account(
    body: AccountCreate,
    current_user: Dict[str, Any] = Depends(require_role(Role.BANK_OFFICER, Role.ADMIN)),
) -> AccountCreateOut:
    """Create a new banking ledger account with 0.00 initial balance and store created_by."""
    return account_controller.handle_create_account(body, current_user)


@router.get(
    "",
    response_model=List[AccountOut],
    status_code=status.HTTP_200_OK,
    summary="List Banking Accounts",
    description="Accessible by CUSTOMER (own accounts only), BANK_OFFICER, and ADMIN.",
)
def list_accounts(
    status_filter: Optional[str] = Query(default=None, alias="status", description="Filter by status (ACTIVE/FROZEN/CLOSED)"),
    account_type_filter: Optional[str] = Query(default=None, alias="account_type", description="Filter by account type (SAVINGS/CURRENT)"),
    search: Optional[str] = Query(default=None, description="Search by account number or nickname"),
    limit: int = Query(default=20, ge=1, le=100, description="Page limit (default 20)"),
    offset: int = Query(default=0, ge=0, description="Page offset"),
    current_user: Dict[str, Any] = Depends(require_role(Role.CUSTOMER, Role.BANK_OFFICER, Role.ADMIN)),
) -> List[AccountOut]:
    """Retrieve paginated and filtered accounts."""
    return account_controller.handle_list_accounts(
        current_user=current_user,
        status_filter=status_filter,
        account_type_filter=account_type_filter,
        search=search,
        limit=limit,
        offset=offset,
    )


@router.get(
    "/{account_id}",
    response_model=AccountOut,
    status_code=status.HTTP_200_OK,
    summary="Get Account by ID",
    description="Accessible by CUSTOMER (own account only, 404 if other's), BANK_OFFICER, and ADMIN.",
)
def get_account(
    account_id: int,
    current_user: Dict[str, Any] = Depends(require_role(Role.CUSTOMER, Role.BANK_OFFICER, Role.ADMIN)),
) -> AccountOut:
    """Retrieve a single account by ID."""
    return account_controller.handle_get_account(account_id, current_user)


@router.put(
    "/{account_id}",
    response_model=AccountOut,
    status_code=status.HTTP_200_OK,
    summary="Update Account Metadata",
    description="Accessible ONLY by BANK_OFFICER and ADMIN roles. Can only update nickname and account_type.",
)
def update_account(
    account_id: int,
    body: AccountUpdate,
    current_user: Dict[str, Any] = Depends(require_role(Role.BANK_OFFICER, Role.ADMIN)),
) -> AccountOut:
    """Update account nickname or account type."""
    return account_controller.handle_update_account(account_id, body, current_user)


@router.post(
    "/{account_id}/freeze",
    response_model=AccountOut,
    status_code=status.HTTP_200_OK,
    summary="Freeze Account",
    description="Accessible by BANK_OFFICER and ADMIN. Requires reason.",
)
def freeze_account(
    account_id: int,
    body: AccountFreezeRequest,
    current_user: Dict[str, Any] = Depends(require_role(Role.BANK_OFFICER, Role.ADMIN)),
) -> AccountOut:
    """Freeze an ACTIVE account with row-level ACID lock."""
    return account_controller.handle_freeze_account(account_id, body, current_user)


@router.post(
    "/{account_id}/unfreeze",
    response_model=AccountOut,
    status_code=status.HTTP_200_OK,
    summary="Unfreeze Account",
    description="Accessible ONLY by BANK_OFFICER and ADMIN roles.",
)
def unfreeze_account(
    account_id: int,
    current_user: Dict[str, Any] = Depends(require_role(Role.BANK_OFFICER, Role.ADMIN)),
) -> AccountOut:
    """Unfreeze a FROZEN account with row-level ACID lock."""
    return account_controller.handle_unfreeze_account(account_id, current_user)


@router.post(
    "/{account_id}/close",
    response_model=AccountOut,
    status_code=status.HTTP_200_OK,
    summary="Close Account",
    description="Accessible ONLY by BANK_OFFICER and ADMIN roles. Balance must be exactly 0.00.",
)
def close_account(
    account_id: int,
    current_user: Dict[str, Any] = Depends(require_role(Role.BANK_OFFICER, Role.ADMIN)),
) -> AccountOut:
    """Close an account (soft delete: status CLOSED, is_active FALSE). Never deletes row."""
    return account_controller.handle_close_account(account_id, current_user)


@router.post(
    "/{account_id}/reopen",
    response_model=AccountOut,
    status_code=status.HTTP_200_OK,
    summary="Reopen Account",
    description="Accessible ONLY by BANK_OFFICER and ADMIN roles. Account must be CLOSED and customer active.",
)
def reopen_account(
    account_id: int,
    body: AccountReopenRequest,
    current_user: Dict[str, Any] = Depends(require_role(Role.BANK_OFFICER, Role.ADMIN)),
) -> AccountOut:
    """Reopen a closed account in a transaction with row-level ACID lock."""
    return account_controller.handle_reopen_account(account_id, body, current_user)


@router.delete(
    "/{account_id}",
    response_model=AccountOut,
    status_code=status.HTTP_200_OK,
    summary="Soft Delete Account (Alias to Close)",
    description="Accessible ONLY by BANK_OFFICER and ADMIN roles. Balance must be exactly 0.00.",
)
def delete_account(
    account_id: int,
    current_user: Dict[str, Any] = Depends(require_role(Role.BANK_OFFICER, Role.ADMIN)),
) -> AccountOut:
    """Soft-delete account by setting status CLOSED and is_active FALSE. Balance must be zero."""
    return account_controller.handle_close_account(account_id, current_user)


# Actual ledger-backed account history and customer self-transfers.
from datetime import date
from typing import Literal
from fastapi import HTTPException
from app.schemas.ledger_schemas import LedgerPage, TransferReceipt, TransferRequest, CashPostingRequest
from app.services import ledger_service


@router.get("/{account_id}/statement", response_model=LedgerPage)
def get_statement(
    account_id: int,
    limit: int = Query(default=25, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    start: date | None = None,
    end: date | None = None,
    direction: Literal["CREDIT", "DEBIT"] | None = None,
    search: str | None = Query(default=None, max_length=100),
    current_user: Dict[str, Any] = Depends(require_role(Role.CUSTOMER, Role.BANK_OFFICER, Role.ADMIN)),
):
    if start and end and start > end:
        raise HTTPException(422, "Start date must be on or before end date.")
    return ledger_service.get_statement(account_id, current_user, limit, offset,
        start=start, end=end, direction=direction, search=search)


@router.post("/transfer/own", response_model=TransferReceipt)
def transfer_own(
    body: TransferRequest,
    current_user: Dict[str, Any] = Depends(require_role(Role.CUSTOMER)),
):
    return ledger_service.transfer(body, current_user)


@router.post("/cash/post", response_model=TransferReceipt)
def post_cash(body: CashPostingRequest, current_user: Dict[str, Any] = Depends(require_role(Role.BANK_OFFICER))):
    return ledger_service.post_cash(body, current_user)
