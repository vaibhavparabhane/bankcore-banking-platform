from datetime import date
from fastapi import APIRouter, Depends, HTTPException, Query
from app.authorization.dependencies import require_role
from app.authorization.permissions import Role
from app.models import audit

router = APIRouter(prefix="/audit", tags=["Audit"])

@router.get("")
def list_audit(action: str | None = Query(None,max_length=100), start: date | None = None,
               end: date | None = None, limit: int = Query(25,ge=1,le=100),
               offset: int = Query(0,ge=0), _: dict = Depends(require_role(Role.ADMIN))):
    if start and end and start > end:
        raise HTTPException(422,"Start date must be on or before end date.")
    return audit.list_audit(action,start,end,limit,offset)
