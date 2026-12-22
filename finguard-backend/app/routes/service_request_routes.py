"""Customer self-service and officer request processing."""
from fastapi import APIRouter, Depends, Query
from app.authorization.dependencies import require_role
from app.authorization.permissions import Role
from app.schemas.service_request_schemas import ServiceRequestCreate, ServiceRequestDecision, RequestStatus
from app.services import service_request_service as service

router = APIRouter(prefix="/service-requests", tags=["Service Requests"])

@router.get("")
def list_requests(status: RequestStatus | None = None, limit: int = Query(25,ge=1,le=100),
                  offset: int = Query(0,ge=0),
                  user: dict = Depends(require_role(Role.CUSTOMER, Role.BANK_OFFICER, Role.ADMIN))):
    return service.list_requests(user, status, limit, offset)

@router.post("", status_code=201)
def create_request(body: ServiceRequestCreate, user: dict = Depends(require_role(Role.CUSTOMER))):
    return service.create(user, body)

@router.patch("/{request_id}")
def decision(request_id: int, body: ServiceRequestDecision, user: dict = Depends(require_role(Role.BANK_OFFICER))):
    return service.decide(user, request_id, body)
