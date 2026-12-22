"""
FinGuard Dashboard Routes (/dashboard).
Protected endpoints for role-specific dashboard metrics.
All endpoints use plain def (sync) for non-blocking worker thread execution.
"""

from typing import Any, Dict
from fastapi import APIRouter, Depends, status

from app.authorization.dependencies import get_current_user
from app.controllers import dashboard_controller
from app.schemas.dashboard_schemas import DashboardSummaryResponse

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])


@router.get(
    "/summary",
    response_model=DashboardSummaryResponse,
    status_code=status.HTTP_200_OK,
    summary="Get Role-Tailored Dashboard Summary",
    description="Accessible by any authenticated user (ADMIN, BANK_OFFICER, CUSTOMER). Returns aggregate metrics tailored to caller role.",
)
def get_dashboard_summary(
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> DashboardSummaryResponse:
    """Return role-specific dashboard summary computed strictly on the backend."""
    return dashboard_controller.handle_get_dashboard_summary(current_user)


from fastapi import Query
from app.authorization.dependencies import require_role
from app.authorization.permissions import Role
from app.models import ledger


@router.get("/recent-activity")
def recent_activity(
    limit: int = Query(10, ge=1, le=50),
    user: Dict[str, Any] = Depends(require_role(Role.CUSTOMER)),
):
    rows = ledger.recent_customer_activity(user["user_id"], limit)
    # Preserve exact money values as decimal strings.
    for row in rows:
        row["delta"] = str(row["delta"])
        row["balance_after"] = str(row["balance_after"])
    return rows
