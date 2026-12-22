"""
FinGuard Dashboard Schemas.
Pydantic schema definitions for role-tailored dashboard summaries.
"""

from datetime import datetime
from typing import Dict, List, Optional, Union
from pydantic import BaseModel, ConfigDict, Field


class DailyAccountCount(BaseModel):
    """Account openings count for a single day."""
    model_config = ConfigDict(from_attributes=True)

    date: str = Field(..., description="Date formatted as YYYY-MM-DD")
    count: int = Field(..., ge=0, description="Number of accounts opened on this date")


class RecentUserItem(BaseModel):
    """Summary item for a recently created user."""
    model_config = ConfigDict(from_attributes=True)

    name: Optional[str] = None
    role: str
    created_at: datetime
    created_by_name: Optional[str] = None


class RecentActivityItem(BaseModel):
    """Summary item for an immutable audit event (no before/after state)."""
    model_config = ConfigDict(from_attributes=True)

    action: str
    actor_name: str
    target: str
    time: datetime


class AdminDashboardSummary(BaseModel):
    """Comprehensive system-wide metrics for Administrator."""
    model_config = ConfigDict(from_attributes=True)

    role: str = "ADMIN"
    users_by_role: Dict[str, int]
    users_active: int
    users_inactive: int
    locked_users: int
    customers_total: int
    customers_active: int
    accounts_by_status: Dict[str, int]
    accounts_by_type: Dict[str, int]
    accounts_opened_last_7_days: List[DailyAccountCount]
    recent_users: List[RecentUserItem]
    recent_activity: List[RecentActivityItem]


class CustomerWithoutAccountItem(BaseModel):
    """Customer profile without any opened banking accounts."""
    model_config = ConfigDict(from_attributes=True)

    name: str
    customer_number: Optional[str] = None


class FrozenAccountItem(BaseModel):
    """Account flagged with FROZEN status."""
    model_config = ConfigDict(from_attributes=True)

    customer_name: str
    masked_account_number: str
    reason: str
    frozen_at: Optional[datetime] = None


class CustomersWithoutAccountsSummary(BaseModel):
    """Metric aggregate and sample list of customers without accounts."""
    model_config = ConfigDict(from_attributes=True)

    count: int
    items: List[CustomerWithoutAccountItem]


class FrozenAccountsSummary(BaseModel):
    """Metric aggregate and sample list of frozen accounts."""
    model_config = ConfigDict(from_attributes=True)

    count: int
    items: List[FrozenAccountItem]


class RecentCustomerItem(BaseModel):
    """Customer profile details for officer recent activity."""
    model_config = ConfigDict(from_attributes=True)

    customer_id: int
    user_id: int
    name: str
    email: str
    phone: Optional[str] = None
    city: Optional[str] = None
    is_active: bool
    customer_number: Optional[str] = None
    kyc_status: str
    created_at: datetime


class BankOfficerDashboardSummary(BaseModel):
    """Branch operational metrics tailored for Bank Officers."""
    model_config = ConfigDict(from_attributes=True)

    role: str = "BANK_OFFICER"
    customers_total: int
    customers_created_by_me: int
    accounts_opened_by_me: int
    accounts_by_status: Dict[str, int]
    accounts_by_type: Dict[str, int]
    customers_without_accounts: CustomersWithoutAccountsSummary
    frozen_accounts: FrozenAccountsSummary
    recent_customers: List[RecentCustomerItem]


class CustomerAccountItem(BaseModel):
    """Individual account overview for a customer."""
    model_config = ConfigDict(from_attributes=True)

    account_id: int
    type: str
    nickname: Optional[str] = None
    masked_number: str
    status: str
    balance: str
    is_primary: bool


class CustomerDashboardSummary(BaseModel):
    """Self-service personal banking summary for Customer."""
    model_config = ConfigDict(from_attributes=True)

    role: str = "CUSTOMER"
    customer_number: Optional[str] = None
    name: Optional[str] = None
    city: Optional[str] = None
    kyc_status: Optional[str] = None
    member_since: Optional[datetime] = None
    accounts_count: int
    accounts_by_type: Dict[str, int]
    accounts_by_status: Dict[str, int]
    total_balance: str
    accounts: List[CustomerAccountItem]


DashboardSummaryResponse = Union[
    AdminDashboardSummary,
    BankOfficerDashboardSummary,
    CustomerDashboardSummary,
]
