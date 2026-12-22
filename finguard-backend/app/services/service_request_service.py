"""Service workflow delegates to the transactional model."""
from app.models import service_request as model

def create(user, body):
    return model.create_request(user["user_id"], body)

def list_requests(user, status, limit, offset):
    return model.list_requests(user, status, limit, offset)

def decide(user, request_id, body):
    return model.decide_request(user["user_id"], request_id, body)
