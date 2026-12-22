"""
FinGuard Customer Controller.
Request/response coordination for customer profile endpoints.
"""

from typing import Any, Dict, Optional
from app.schemas.customer_schemas import (
    CustomerCreate,
    CustomerDetailOut,
    CustomerListResponse,
    CustomerOut,
    CustomerUpdate,
)
from app.services import customer_service


def handle_create_customer(body: CustomerCreate, current_user: Dict[str, Any]) -> CustomerOut:
    """Handle customer creation request."""
    created = customer_service.create_customer(
        user_id=body.user_id,
        name=body.name,
        email=body.email,
        phone=body.phone,
        city=body.city,
        address=body.address,
        actor_id=current_user["user_id"],
        password=body.password,
    )
    return CustomerOut.model_validate(created)


def handle_get_customer(customer_id: int) -> CustomerDetailOut:
    """Handle fetching customer details with accounts."""
    customer = customer_service.get_customer(customer_id)
    return CustomerDetailOut.model_validate(customer)


def handle_list_customers(
    search: Optional[str] = None,
    status: str = "active",
    sort_by: str = "created_at",
    sort_dir: str = "desc",
    limit: int = 20,
    offset: int = 0,
) -> CustomerListResponse:
    """Handle listing customers with pagination, search, sorting, and aggregate counts."""
    res = customer_service.list_customers(
        search=search,
        status_filter=status,
        sort_by=sort_by,
        sort_dir=sort_dir,
        limit=limit,
        offset=offset,
    )
    return CustomerListResponse.model_validate(res)


def handle_update_customer(customer_id: int, body: CustomerUpdate, current_user: Dict[str, Any]) -> CustomerOut:
    """Handle updating customer profile information."""
    updated = customer_service.update_customer(
        customer_id=customer_id,
        name=body.name,
        email=body.email,
        phone=body.phone,
        city=body.city,
        address=body.address,
        actor_id=current_user["user_id"],
    )
    return CustomerOut.model_validate(updated)


def handle_delete_customer(customer_id: int, current_user: Dict[str, Any]) -> Dict[str, Any]:
    """Handle soft deleting customer profile."""
    return customer_service.delete_customer(
        customer_id=customer_id,
        actor_id=current_user["user_id"],
    )


def handle_reactivate_customer(customer_id: int, current_user: Dict[str, Any]) -> Dict[str, Any]:
    """Handle reactivating customer profile."""
    return customer_service.reactivate_customer(
        customer_id=customer_id,
        actor_id=current_user["user_id"],
    )
