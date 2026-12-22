"""
FinGuard Dashboard Service.
Dispatches metric computations according to the caller's server-verified RBAC role.
Security Decision: Client parameters are never trusted for role or user identification;
data scoping is strictly bound to the authenticated JWT claims.
"""

from typing import Any, Dict
from fastapi import HTTPException, status

from app.models import dashboard as dashboard_model
from app.schemas.dashboard_schemas import (
    AdminDashboardSummary,
    BankOfficerDashboardSummary,
    CustomerDashboardSummary,
    DashboardSummaryResponse,
)


def get_dashboard_summary(current_user: Dict[str, Any]) -> DashboardSummaryResponse:
    """
    Generate role-specific dashboard summary.
    - ADMIN: Global user counts, customer counts, account metrics, 7-day velocity, recent users & audit logs.
    - BANK_OFFICER: Branch operational metrics, customers created by caller, customers without accounts, frozen accounts.
    - CUSTOMER: Own profile, member since, account counts, balance total, and masked accounts list.
    """
    role = (current_user.get("role") or "").strip().upper()
    user_id = current_user.get("user_id")

    if not user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User identity could not be verified.",
        )

    if role == "ADMIN":
        metrics = dashboard_model.get_admin_dashboard_metrics()
        return AdminDashboardSummary(**metrics)

    elif role == "BANK_OFFICER":
        metrics = dashboard_model.get_officer_dashboard_metrics(officer_user_id=user_id)
        return BankOfficerDashboardSummary(**metrics)

    elif role == "CUSTOMER":
        metrics = dashboard_model.get_customer_dashboard_metrics(user_id=user_id)
        return CustomerDashboardSummary(**metrics)

    else:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Role '{role}' is not authorized to access dashboard summaries.",
        )
