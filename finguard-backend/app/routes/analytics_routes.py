"""
FinGuard Analytics Routes (/analytics).
Placeholder endpoints protected by ADMIN role.
"""

from typing import Any, Dict
from fastapi import APIRouter, Depends, status

from app.authorization.dependencies import require_role
from app.authorization.permissions import Role

router = APIRouter(prefix="/analytics", tags=["Analytics"])


@router.get(
    "/ping",
    status_code=status.HTTP_200_OK,
    summary="Analytics Ping",
    description="Accessible ONLY by ADMIN role.",
)
def ping_analytics(
    current_user: Dict[str, Any] = Depends(require_role(Role.ADMIN)),
) -> Dict[str, Any]:
    """Test ping for fraud analytics and monitoring subsystem."""
    return {
        "status": "ok",
        "message": "Fraud analytics subsystem is operational.",
        "caller_role": current_user.get("role"),
        "caller_email": current_user.get("email"),
    }
