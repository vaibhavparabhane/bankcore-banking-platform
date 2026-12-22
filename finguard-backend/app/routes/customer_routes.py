"""
FinGuard Customer Routes (/customers).
Protected endpoints for customer registration and management.
All endpoints use plain def (sync) for non-blocking worker thread execution.
"""

from typing import Any, Dict, Optional
from fastapi import APIRouter, Depends, Query, status

from app.authorization.dependencies import require_role
from app.authorization.permissions import Role
from app.controllers import customer_controller
from app.schemas.customer_schemas import (
    CustomerCreate,
    CustomerDeleteResponse,
    CustomerDetailOut,
    CustomerListResponse,
    CustomerOut,
    CustomerReactivateResponse,
    CustomerUpdate,
)

router = APIRouter(prefix="/customers", tags=["Customers"])


@router.post(
    "",
    response_model=CustomerOut,
    status_code=status.HTTP_201_CREATED,
    summary="Create Customer Profile",
    description="Accessible ONLY by BANK_OFFICER and ADMIN roles.",
)
def create_customer(
    body: CustomerCreate,
    current_user: Dict[str, Any] = Depends(require_role(Role.BANK_OFFICER, Role.ADMIN)),
) -> CustomerOut:
    """Register a new customer profile linked to a user account."""
    return customer_controller.handle_create_customer(body, current_user)


@router.get(
    "",
    response_model=CustomerListResponse,
    status_code=status.HTTP_200_OK,
    summary="List Customers",
    description="Accessible ONLY by BANK_OFFICER and ADMIN roles.",
)
def list_customers(
    search: Optional[str] = Query(default=None, description="Search across name, email, phone, or customer number"),
    status: str = Query(default="active", description="Filter by status: active, inactive, all"),
    sort_by: str = Query(default="created_at", description="Sort field: name, created_at"),
    sort_dir: str = Query(default="desc", description="Sort direction: asc, desc"),
    limit: int = Query(default=20, ge=1, le=100, description="Page limit"),
    offset: int = Query(default=0, ge=0, description="Page offset"),
    _: Dict[str, Any] = Depends(require_role(Role.BANK_OFFICER, Role.ADMIN)),
) -> CustomerListResponse:
    """Retrieve paginated and filtered list of customers with total count and account metrics."""
    return customer_controller.handle_list_customers(
        search=search,
        status=status,
        sort_by=sort_by,
        sort_dir=sort_dir,
        limit=limit,
        offset=offset,
    )


@router.get(
    "/{customer_id}",
    response_model=CustomerDetailOut,
    status_code=status.HTTP_200_OK,
    summary="Get Customer Details",
    description="Accessible ONLY by BANK_OFFICER and ADMIN roles.",
)
def get_customer(
    customer_id: int,
    _: Dict[str, Any] = Depends(require_role(Role.BANK_OFFICER, Role.ADMIN)),
) -> CustomerDetailOut:
    """Retrieve customer details including customer_number and linked banking accounts."""
    return customer_controller.handle_get_customer(customer_id)


@router.put(
    "/{customer_id}",
    response_model=CustomerOut,
    status_code=status.HTTP_200_OK,
    summary="Update Customer Profile",
    description="Accessible ONLY by BANK_OFFICER and ADMIN roles.",
)
def update_customer(
    customer_id: int,
    body: CustomerUpdate,
    current_user: Dict[str, Any] = Depends(require_role(Role.BANK_OFFICER, Role.ADMIN)),
) -> CustomerOut:
    """Update customer details (name, email, phone, city, address)."""
    return customer_controller.handle_update_customer(customer_id, body, current_user)


@router.delete(
    "/{customer_id}",
    response_model=CustomerDeleteResponse,
    status_code=status.HTTP_200_OK,
    summary="Deactivate Customer (Soft Delete)",
    description="Accessible ONLY by BANK_OFFICER and ADMIN roles.",
)
def delete_customer(
    customer_id: int,
    current_user: Dict[str, Any] = Depends(require_role(Role.BANK_OFFICER, Role.ADMIN)),
) -> CustomerDeleteResponse:
    """Soft-delete customer profile by setting is_active = FALSE."""
    res = customer_controller.handle_delete_customer(customer_id, current_user)
    return CustomerDeleteResponse.model_validate(res)


@router.post(
    "/{customer_id}/reactivate",
    response_model=CustomerReactivateResponse,
    status_code=status.HTTP_200_OK,
    summary="Reactivate Customer Profile",
    description="Accessible ONLY by BANK_OFFICER and ADMIN roles. Restores login; accounts stay closed.",
)
def reactivate_customer(
    customer_id: int,
    current_user: Dict[str, Any] = Depends(require_role(Role.BANK_OFFICER, Role.ADMIN)),
) -> CustomerReactivateResponse:
    """Reactivate customer profile and linked user account."""
    res = customer_controller.handle_reactivate_customer(customer_id, current_user)
    return CustomerReactivateResponse.model_validate(res)
