"""
BankCore Application Factory & Entrypoint.
Initializes FastAPI app, registers middleware, global exception handlers,
and configures the connection pool lifecycle.
"""

import time
import os
from contextlib import asynccontextmanager
import email_validator
from fastapi import FastAPI, HTTPException, Request, status

# Enable test environment domains (.test, .local) for development and demo users
email_validator.TEST_ENVIRONMENT = True
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.openapi.utils import get_openapi
from fastapi.responses import JSONResponse

from app.models.db import close_db_pool, init_db_pool
from app.routes.account_routes import router as account_router
from app.routes.service_request_routes import router as service_request_router
from app.routes.audit_routes import router as audit_router
from app.routes.analytics_routes import router as analytics_router
from app.routes.auth import router as auth_router
from app.routes.customer_routes import router as customer_router
from app.routes.dashboard_routes import router as dashboard_router
from app.routes.user_routes import router as user_router
from app.utils.logger import log_access


@asynccontextmanager
async def lifespan(app: FastAPI):
    """
    Manage lifecycle events: initialize DB connection pool on startup
    and gracefully close pool on shutdown.
    """
    # Startup
    init_db_pool()
    yield
    # Shutdown
    close_db_pool()


app = FastAPI(
    title="BankCore — ACID-Compliant Digital Banking Platform",
    description="ACID transaction engine featuring multi-tier RBAC, JWT authentication with secure token revocation, brute-force lockout defense, and audit logging.",
    version="1.3.0",
    lifespan=lifespan,
    docs_url="/docs",
    redoc_url="/redoc",
)

# CORS Middleware (allows standard development frontends/dashboards)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in os.getenv("FRONTEND_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000").split(",") if origin.strip()],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


# Access Log Middleware: writes one JSON line per request to .logs/access.log
@app.middleware("http")
async def access_log_middleware(request: Request, call_next):
    start_time = time.perf_counter()
    client_ip = request.client.host if request.client else "unknown"

    try:
        response = await call_next(request)
        process_time_ms = round((time.perf_counter() - start_time) * 1000, 2)
        log_access({
            "client_ip": client_ip,
            "method": request.method,
            "path": request.url.path,
            "status_code": response.status_code,
            "process_time_ms": process_time_ms,
            "user_agent": request.headers.get("user-agent", "unknown"),
        })
        return response
    except Exception as exc:
        process_time_ms = round((time.perf_counter() - start_time) * 1000, 2)
        log_access({
            "client_ip": client_ip,
            "method": request.method,
            "path": request.url.path,
            "status_code": 500,
            "process_time_ms": process_time_ms,
            "error": str(exc),
        })
        raise exc


# Global Exception Handlers for consistent JSON error responses
@app.exception_handler(HTTPException)
def http_exception_handler(request: Request, exc: HTTPException):
    """
    Ensure all HTTPExceptions return a standard {"error": "message"} schema.
    """
    return JSONResponse(
        status_code=exc.status_code,
        content={"detail": exc.detail, "error": exc.detail},
        headers=exc.headers or {},
    )


@app.exception_handler(RequestValidationError)
def validation_exception_handler(request: Request, exc: RequestValidationError):
    """
    Format Pydantic schema validation errors with standard {"error": "message"} schema.
    """
    errors = exc.errors()
    first_error = errors[0]["msg"] if errors else "Invalid request payload"
    return JSONResponse(
        status_code=status.HTTP_400_BAD_REQUEST,
        content={
            "error": f"Validation Error: {first_error}",
            "details": [
                {
                    "loc": list(err.get("loc", [])),
                    "msg": err.get("msg"),
                    "type": err.get("type"),
                }
                for err in errors
            ],
        },
    )


# Register Routers
app.include_router(auth_router)
app.include_router(user_router)
app.include_router(customer_router)
app.include_router(account_router)
app.include_router(service_request_router)
app.include_router(audit_router)
app.include_router(analytics_router)
app.include_router(dashboard_router)


@app.get("/", tags=["Health"])
def health_check():
    """Health check endpoint confirming API service status."""
    return {
        "service": "BankCore Banking Ledger",
        "status": "operational",
        "documentation": "/docs",
    }


def custom_openapi():
    """
    Customize OpenAPI schema to configure Swagger UI Bearer authentication button.
    """
    if app.openapi_schema:
        return app.openapi_schema
    openapi_schema = get_openapi(
        title=app.title,
        version=app.version,
        description=app.description,
        routes=app.routes,
    )
    openapi_schema["components"] = openapi_schema.get("components", {})
    openapi_schema["components"]["securitySchemes"] = {
        "BearerAuth": {
            "type": "http",
            "scheme": "bearer",
            "bearerFormat": "JWT",
            "description": "Enter JWT access token received from /auth/login or /auth/refresh.",
        }
    }
    # Apply security requirement globally to protected endpoints
    for path, path_item in openapi_schema.get("paths", {}).items():
        for method, operation in path_item.items():
            if method in ["get", "post", "put", "delete", "patch"]:
                # Endpoints under /auth/login and / do not require security
                if path not in ["/auth/login", "/auth/refresh", "/"]:
                    operation["security"] = [{"BearerAuth": []}]

    app.openapi_schema = openapi_schema
    return app.openapi_schema


app.openapi = custom_openapi
