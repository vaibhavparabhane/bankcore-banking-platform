"""
FinGuard Authentication Service.
Handles login verification, brute-force defense with account lockout,
token refresh, and secure revocation.
"""

from datetime import datetime, timezone
from typing import Optional
from fastapi import HTTPException, status
import jwt

from app.config import settings
from app.models.user import (
    get_refresh_token,
    get_user_by_email,
    get_user_by_id,
    increment_failed_attempts,
    record_login_attempt,
    reset_failed_attempts,
    revoke_refresh_token,
    store_refresh_token,
)
from app.schemas.auth_schemas import RefreshTokenResponse, TokenResponse
from app.services.audit_service import log_audit
from app.utils.jwt_utils import (
    create_access_token,
    create_refresh_token,
    decode_token,
    hash_token,
)
from app.utils.logger import log_security_event
from app.utils.password_utils import verify_password


def authenticate_user(
    email: str,
    password: str,
    ip_address: Optional[str] = None,
) -> TokenResponse:
    """
    Authenticate user credentials with brute-force defense:
    - 5 failed attempts -> 15-minute account lockout (HTTP 423)
    - Successful login resets failed attempts counter
    - Logs attempts to login_attempts, security.log, and audit_logs
    """
    normalized_email = email.strip().lower()
    user = get_user_by_email(normalized_email)

    if not user:
        # Prevent user enumeration by logging attempt and returning standard 401
        record_login_attempt(normalized_email, success=False, ip_address=ip_address)
        log_security_event("LOGIN_FAILED_NONEXISTENT_USER", {
            "email": normalized_email,
            "ip_address": ip_address,
        })
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    user_id = user["user_id"]
    locked_until = user.get("locked_until")
    now_utc = datetime.now(timezone.utc)

    # Check if user account is active
    if not user.get("is_active", True):
        record_login_attempt(normalized_email, success=False, ip_address=ip_address)
        log_security_event("LOGIN_ATTEMPT_INACTIVE_USER", {
            "user_id": user_id,
            "email": normalized_email,
            "ip_address": ip_address,
        })
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account has been deactivated. Please contact an administrator.",
        )

    # Check active account lockout
    if locked_until is not None:
        # Postgres returns naive or aware timestamp; standardize comparison
        if locked_until.tzinfo is None:
            locked_until = locked_until.replace(tzinfo=timezone.utc)

        if locked_until > now_utc:
            # Account is actively locked
            record_login_attempt(normalized_email, success=False, ip_address=ip_address)
            log_security_event("LOGIN_ATTEMPT_LOCKED_ACCOUNT", {
                "user_id": user_id,
                "email": normalized_email,
                "locked_until": locked_until.isoformat(),
                "ip_address": ip_address,
            })
            raise HTTPException(
                status_code=status.HTTP_423_LOCKED,
                detail=f"Account is temporarily locked due to multiple failed login attempts. Try again after {locked_until.strftime('%Y-%m-%d %H:%M:%S UTC')}.",
            )
        else:
            # Lockout period has elapsed; reset counter
            reset_failed_attempts(user_id)

    # Verify password hash
    password_valid = verify_password(password, user["password_hash"])

    if not password_valid:
        record_login_attempt(normalized_email, success=False, ip_address=ip_address)
        updated = increment_failed_attempts(
            user_id,
            max_attempts=settings.MAX_FAILED_LOGIN_ATTEMPTS,
            lockout_minutes=settings.LOCKOUT_DURATION_MINUTES,
        )

        attempts = updated.get("failed_attempts", 0)
        lock_status = updated.get("locked_until")

        # If threshold reached, record lockout
        if lock_status is not None:
            log_security_event("ACCOUNT_LOCKED", {
                "user_id": user_id,
                "email": normalized_email,
                "failed_attempts": attempts,
                "locked_until": lock_status.isoformat() if hasattr(lock_status, "isoformat") else str(lock_status),
                "ip_address": ip_address,
            })
            log_audit(
                action="ACCOUNT_LOCKED",
                user_id=user_id,
                details={
                    "reason": "Exceeded maximum failed login attempts",
                    "failed_attempts": attempts,
                    "ip_address": ip_address,
                },
            )
            raise HTTPException(
                status_code=status.HTTP_423_LOCKED,
                detail="Account has been locked for 15 minutes due to 5 consecutive failed login attempts.",
            )

        log_security_event("LOGIN_FAILED_PASSWORD_MISMATCH", {
            "user_id": user_id,
            "email": normalized_email,
            "failed_attempts": attempts,
            "ip_address": ip_address,
        })
        log_audit(
            action="LOGIN_FAILED",
            user_id=user_id,
            details={"failed_attempts": attempts, "ip_address": ip_address},
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    # Authentication succeeded: reset failure counter
    reset_failed_attempts(user_id)
    record_login_attempt(normalized_email, success=True, ip_address=ip_address)

    # Generate JWT tokens
    token_claims = {
        "sub": str(user_id),
        "email": user["email"],
        "role": user["role"],
    }
    access_token = create_access_token(token_claims)
    refresh_token = create_refresh_token(token_claims)

    # Store hashed refresh token in database for secure revocation
    token_hash_val = hash_token(refresh_token)
    decoded_refresh = decode_token(refresh_token)
    expires_at = datetime.fromtimestamp(decoded_refresh["exp"], tz=timezone.utc)

    store_refresh_token(user_id, token_hash_val, expires_at)

    log_audit(
        action="LOGIN_SUCCESS",
        user_id=user_id,
        details={"ip_address": ip_address, "role": user["role"]},
    )

    return TokenResponse(
        access_token=access_token,
        refresh_token=refresh_token,
        token_type="bearer",
        expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
    )


def refresh_access_token(refresh_token_str: str) -> RefreshTokenResponse:
    """
    Issue a new access token using a valid, unrevoked refresh token.
    Validates token signature, expiration, and database revocation state.
    """
    try:
        payload = decode_token(refresh_token_str)
    except jwt.ExpiredSignatureError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token has expired. Please log in again.",
        )
    except jwt.PyJWTError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid refresh token.",
        )

    if payload.get("type") != "refresh":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Provided token is not a refresh token.",
        )

    # Verify token record in database
    token_hash_val = hash_token(refresh_token_str)
    stored = get_refresh_token(token_hash_val)

    if not stored:
        log_security_event("REFRESH_TOKEN_NOT_FOUND", {"token_hash": token_hash_val[:10] + "..."})
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token is unrecognized or invalid.",
        )

    if stored.get("revoked") is True:
        log_security_event("REVOKED_REFRESH_TOKEN_REUSE_ATTEMPT", {
            "user_id": stored.get("user_id"),
        })
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token has been revoked. Please log in again.",
        )

    expires_at = stored.get("expires_at")
    if expires_at is not None:
        if expires_at.tzinfo is None:
            expires_at = expires_at.replace(tzinfo=timezone.utc)
        if expires_at < datetime.now(timezone.utc):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Refresh token has expired.",
            )

    user_id = int(payload["sub"])
    user = get_user_by_id(user_id)
    if not user or not user.get("is_active"):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account is deactivated or no longer exists.",
        )

    # Issue fresh access token
    new_claims = {
        "sub": str(user_id),
        "email": user["email"],
        "role": user["role"],
    }
    new_access_token = create_access_token(new_claims)

    log_audit(
        action="TOKEN_REFRESH",
        user_id=user_id,
        details={"role": user["role"]},
    )

    return RefreshTokenResponse(
        access_token=new_access_token,
        token_type="bearer",
        expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
    )


def logout_user(refresh_token_str: Optional[str], current_user_id: Optional[int] = None) -> None:
    """
    Revoke the refresh token on user logout.
    """
    if refresh_token_str:
        token_hash_val = hash_token(refresh_token_str)
        revoke_refresh_token(token_hash_val)
        log_security_event("REFRESH_TOKEN_REVOKED", {"token_hash_prefix": token_hash_val[:10]})

    if current_user_id:
        log_audit(action="LOGOUT", user_id=current_user_id, details={})
