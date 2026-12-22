"""Authorization and balance-history service."""
from app.models import ledger
from app.services.account_service import get_account
from app.schemas.ledger_schemas import TransferRequest


def get_statement(account_id, user, limit, offset, **filters):
    # Existing account service enforces customer ownership and hides other accounts.
    get_account(account_id, user)
    return ledger.list_entries(account_id, limit, offset, **filters)


def transfer(body: TransferRequest, user):
    return ledger.transfer_between_own_accounts(user["user_id"], body)


def post_cash(body, user):
    return ledger.post_cash(user["user_id"], body)
