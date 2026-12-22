"""Typed request and response contracts for account history and internal transfers."""
from datetime import datetime
from decimal import Decimal
from uuid import UUID
from pydantic import BaseModel, ConfigDict, Field, field_validator


class ExactAmountRequest(BaseModel):
    """Require decimal strings, exact integers or Python Decimal; never floats."""
    model_config = ConfigDict(extra="forbid")
    amount: Decimal = Field(gt=0, max_digits=15, decimal_places=2, allow_inf_nan=False)

    @field_validator("amount", mode="before")
    @classmethod
    def reject_float(cls, value):
        if isinstance(value, bool) or not isinstance(value, (str, int, Decimal)):
            raise ValueError("Send the amount as a decimal string, e.g. '125.50'.")
        return value


class TransferRequest(ExactAmountRequest):
    model_config = ConfigDict(extra="forbid")
    source_account_id: int = Field(gt=0)
    destination_account_id: int = Field(gt=0)
    request_id: UUID


class TransferReceipt(BaseModel):
    reference: str
    amount: Decimal
    created_at: datetime
    status: str


class LedgerEntry(BaseModel):
    reference: str
    txn_type: str
    description: str | None
    delta: Decimal
    balance_after: Decimal
    created_at: datetime


class LedgerPage(BaseModel):
    entries: list[LedgerEntry]
    has_more: bool


from typing import Literal

class CashPostingRequest(ExactAmountRequest):
    model_config = ConfigDict(extra="forbid")
    account_id: int = Field(gt=0)
    txn_type: Literal["DEPOSIT", "WITHDRAWAL"]
    request_id: UUID
    description: str = Field(min_length=3, max_length=200)
