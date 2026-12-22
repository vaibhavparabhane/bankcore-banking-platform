"""
FinGuard Dashboard Controller.
Request/response coordination for dashboard metrics.
"""

from typing import Any, Dict
from app.schemas.dashboard_schemas import DashboardSummaryResponse
from app.services import dashboard_service


def handle_get_dashboard_summary(current_user: Dict[str, Any]) -> DashboardSummaryResponse:
    """Coordinate retrieving role-tailored dashboard summary."""
    return dashboard_service.get_dashboard_summary(current_user)
