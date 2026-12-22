"""
FinGuard Customer Pydantic Schemas.
"""

from datetime import datetime
from typing import Any, Dict, List, Optional
import email_validator
from pydantic import BaseModel, ConfigDict, EmailStr, Field

# Enable test environment domains (.test, .local) for development and demo users
email_validator.TEST_ENVIRONMENT = True


class CustomerCreate(BaseModel):
    """Schema for registering a customer profile linked to a user account."""
    model_config = ConfigDict(extra="forbid")

    user_id: Optional[int] = Field(None, description="ID of an existing CUSTOMER user (optional)")
    password: Optional[str] = Field(None, min_length=8, max_length=72, description="Initial password for a new customer login")
    name: str = Field(..., description="Customer full legal name (2 to 80 chars)")
    email: EmailStr = Field(..., description="Customer primary contact email")
    phone: str = Field(..., description="Customer 10-digit Indian mobile number")
    city: str = Field(..., description="Customer residential city (2 to 50 chars)")
    address: Optional[str] = Field(None, max_length=255, description="Residential street address")


class CustomerUpdate(BaseModel):
    """Schema for updating an existing customer profile."""
    model_config = ConfigDict(extra="forbid")

    name: Optional[str] = Field(None, description="Customer full legal name")
    email: Optional[EmailStr] = Field(None, description="Customer primary contact email")
    phone: Optional[str] = Field(None, description="Customer phone number")
    city: Optional[str] = Field(None, description="Customer residential city")
    address: Optional[str] = Field(None, max_length=255, description="Residential street address")


class CustomerOut(BaseModel):
    """Public customer record representation."""
    model_config = ConfigDict(from_attributes=True)

    customer_id: int
    user_id: int
    customer_number: str
    name: str
    email: str
    phone: Optional[str] = None
    city: Optional[str] = None
    address: Optional[str] = None
    kyc_status: str = "VERIFIED"
    is_active: bool = True
    created_at: datetime
    created_by: Optional[str] = None


class CustomerListItem(CustomerOut):
    """Customer summary item for paginated listings including account metrics."""
    account_count: int = 0


class CustomerListResponse(BaseModel):
    """Paginated customer listing response with total count."""
    model_config = ConfigDict(from_attributes=True)

    total: int
    limit: int = 20
    offset: int = 0
    items: List[CustomerListItem]
    customers: Optional[List[CustomerListItem]] = None


class CustomerDetailOut(CustomerOut):
    """Detailed customer record representation including linked banking accounts."""
    account_count: int = 0
    accounts: List[Dict[str, Any]] = Field(default_factory=list, description="Linked accounts")


class CustomerDeleteResponse(BaseModel):
    """Response confirming customer deactivation (soft delete)."""
    message: str
    customer_id: int
    is_active: bool = False


class CustomerReactivateResponse(BaseModel):
    """Response confirming customer reactivation."""
    message: str
    customer_id: int
    is_active: bool = True
