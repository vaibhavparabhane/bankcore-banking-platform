"""
FinGuard Account Pydantic Schemas.
Uses centralized constants for domain validation and options responses.
"""

from datetime import datetime
from typing import List, Optional
from pydantic import BaseModel, ConfigDict, Field

from app.config.constants import (
    ACCOUNT_STATUSES,
    ACCOUNT_TYPES,
    MIN_FREEZE_REASON_LENGTH,
)


class AccountOptionsResponse(BaseModel):
    """Schema for GET /accounts/options endpoint."""
    account_types: List[str] = Field(default_factory=lambda: ACCOUNT_TYPES)
    statuses: List[str] = Field(default_factory=lambda: ACCOUNT_STATUSES)
    min_freeze_reason_length: int = MIN_FREEZE_REASON_LENGTH


class AccountCreate(BaseModel):
    """Schema for creating a new banking ledger account."""
    model_config = ConfigDict(extra="forbid")

    customer_id: int = Field(..., description="Customer ID owning this account")
    account_type: str = Field(..., description="Account type: SAVINGS or CURRENT")
    nickname: Optional[str] = Field(None, max_length=100, description="Optional custom nickname")


class AccountCreateOut(BaseModel):
    """
    Schema returned by POST /accounts.
    Includes full account_number, customer name, created_by name, and 2-decimal balance.
    """
    model_config = ConfigDict(from_attributes=True)

    account_id: int
    account_number: str
    account_type: str
    nickname: Optional[str] = None
    balance: str = "0.00"
    status: str
    customer_name: str
    created_by_name: str
    created_at: datetime


class AccountUpdate(BaseModel):
    """Schema for updating account metadata (only nickname and account_type allowed)."""
    model_config = ConfigDict(extra="forbid")

    account_type: Optional[str] = Field(None, description="Updated account type")
    nickname: Optional[str] = Field(None, max_length=100, description="Updated nickname")


class AccountFreezeRequest(BaseModel):
    """Schema for freezing an account with audit reason."""
    model_config = ConfigDict(extra="forbid")

    reason: str = Field(
        ...,
        min_length=MIN_FREEZE_REASON_LENGTH,
        description=f"Auditable reason for account freeze (min {MIN_FREEZE_REASON_LENGTH} characters)",
    )


class AccountReopenRequest(BaseModel):
    """Schema for reopening a closed account with audit reason."""
    model_config = ConfigDict(extra="forbid")

    reason: str = Field(
        ...,
        min_length=MIN_FREEZE_REASON_LENGTH,
        description=f"Auditable reason for reopening account (min {MIN_FREEZE_REASON_LENGTH} characters)",
    )


class AccountOut(BaseModel):
    """
    Representation of a banking ledger account.
    Balance is serialized as a 2-decimal string (Decimal, never float).
    Account number is masked to last 4 digits for CUSTOMER role.
    """
    model_config = ConfigDict(from_attributes=True)

    account_id: int
    account_number: str
    customer_id: int
    customer_name: Optional[str] = None
    customer_number: Optional[str] = None
    account_type: str
    nickname: Optional[str] = None
    balance: str = Field(..., description="Current balance formatted with 2 decimals")
    status: str
    is_active: bool
    freeze_reason: Optional[str] = None
    frozen_by: Optional[int] = None
    created_by: Optional[int] = None
    closed_at: Optional[datetime] = None
    closed_by: Optional[int] = None
    created_at: datetime
    updated_at: datetime
