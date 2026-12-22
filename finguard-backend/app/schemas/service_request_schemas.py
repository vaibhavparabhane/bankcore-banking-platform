"""Service request domain types."""
from typing import Literal
from uuid import UUID
from pydantic import BaseModel, ConfigDict, Field, field_validator

RequestKind = Literal["CHEQUE_BOOK", "CONTACT_UPDATE", "TRANSACTION_QUERY", "GENERAL_HELP"]
RequestStatus = Literal["SUBMITTED", "IN_REVIEW", "RESOLVED", "REJECTED"]

class ServiceRequestCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    kind: RequestKind
    account_id: int | None = Field(default=None, gt=0)
    description: str = Field(min_length=5, max_length=500)
    client_request_id: UUID

    @field_validator("description")
    @classmethod
    def strip_description(cls, value):
        value = value.strip()
        if len(value) < 5:
            raise ValueError("Describe the request in at least five characters.")
        return value

class ServiceRequestDecision(BaseModel):
    model_config = ConfigDict(extra="forbid")
    status: Literal["IN_REVIEW", "RESOLVED", "REJECTED"]
    officer_note: str = Field(min_length=5, max_length=500)

    @field_validator("officer_note")
    @classmethod
    def strip_note(cls, value):
        value = value.strip()
        if len(value) < 5:
            raise ValueError("Enter a meaningful response.")
        return value
