"""
FinGuard FastAPI Authorization & Authentication Dependencies.
Enforces JWT bearer token authentication and dynamic server-side RBAC.
"""

from typing import Any, Callable, Dict
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
import jwt

from app.authorization.permissions import get_role_permissions
from app.models.user import get_user_by_id
from app.utils.jwt_utils import decode_token
from app.utils.logger import log_security_event

# Bearer security scheme for OpenAPI / Swagger UI
bearer_scheme = HTTPBearer(
    auto_error=False,
    scheme_name="BearerAuth",
    description="Enter JWT Bearer token format: Bearer <access_token>",
)


def get_current_user(
    auth: HTTPAuthorizationCredentials = Depends(bearer_scheme),
) -> Dict[str, Any]:
    """
    FastAPI dependency that extracts and validates the Bearer JWT access token.
    Retrieves the corresponding active user from PostgreSQL.
    """
    if auth is None or not auth.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication credentials were not provided",
            headers={"WWW-Authenticate": "Bearer"},
        )

    token = auth.credentials

    try:
        payload = decode_token(token)
    except jwt.ExpiredSignatureError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Access token has expired",
            headers={"WWW-Authenticate": "Bearer"},
        )
    except jwt.PyJWTError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or malformed authentication token",
            headers={"WWW-Authenticate": "Bearer"},
        )

    # Enforce token type separation (access token vs refresh token)
    if payload.get("type") != "access":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token type: access token required",
            headers={"WWW-Authenticate": "Bearer"},
        )

    user_id = payload.get("sub")
    if not user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token subject identifier is missing",
            headers={"WWW-Authenticate": "Bearer"},
        )

    user = get_user_by_id(int(user_id))
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account no longer exists",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not user.get("is_active"):
        log_security_event("INACTIVE_USER_ACCESS_ATTEMPT", {"user_id": user_id})
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account is deactivated",
            headers={"WWW-Authenticate": "Bearer"},
        )

    return user


def require_role(*allowed_roles: str) -> Callable:
    """
    FastAPI dependency factory enforcing server-side Role-Based Access Control (RBAC).
    Checks caller's dynamically queried database role against allowed_roles.
    Returns 403 Forbidden if user's role is not within allowed_roles.
    """
    normalized_allowed = {r.strip().upper() for r in allowed_roles}

    def role_checker(current_user: Dict[str, Any] = Depends(get_current_user)) -> Dict[str, Any]:
        user_role = (current_user.get("role") or "").strip().upper()

        if user_role not in normalized_allowed:
            log_security_event("UNAUTHORIZED_ROLE_ACCESS", {
                "user_id": current_user.get("user_id"),
                "email": current_user.get("email"),
                "user_role": user_role,
                "required_roles": list(normalized_allowed),
            })
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Forbidden: this resource requires one of the following roles: {', '.join(allowed_roles)}",
            )
        return current_user

    return role_checker


def require_permission(action: str) -> Callable:
    """
    FastAPI dependency factory enforcing action-level permissions.
    Dynamically maps the caller's role to allowed actions.
    """
    def permission_checker(current_user: Dict[str, Any] = Depends(get_current_user)) -> Dict[str, Any]:
        user_role = (current_user.get("role") or "").strip().upper()
        permissions = get_role_permissions(user_role)

        if action not in permissions:
            log_security_event("UNAUTHORIZED_ACTION_ATTEMPT", {
                "user_id": current_user.get("user_id"),
                "email": current_user.get("email"),
                "user_role": user_role,
                "required_action": action,
            })
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Forbidden: role '{user_role}' lacks required action '{action}'",
            )
        return current_user

    return permission_checker
