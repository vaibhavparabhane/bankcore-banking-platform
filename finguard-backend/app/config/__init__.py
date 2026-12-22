"""
FinGuard Application Configuration Module.
Loads environment variables and provides centralized access to application settings.
"""

import os
from pathlib import Path
from dotenv import load_dotenv

# Base directory for finguard-backend
BASE_DIR = Path(__file__).resolve().parent.parent.parent

# Load .env file
ENV_PATH = BASE_DIR / ".env"
load_dotenv(dotenv_path=ENV_PATH)

# Logs directory
LOGS_DIR = BASE_DIR / ".logs"
LOGS_DIR.mkdir(parents=True, exist_ok=True)


class Settings:
    """Application configuration settings with type enforcement."""

    # Application Settings
    APP_ENV: str = os.getenv("ENVIRONMENT", "development")
    APP_HOST: str = os.getenv("APP_HOST", "127.0.0.1")
    APP_PORT: int = int(os.getenv("APP_PORT", "8000"))

    # Database Configuration (PostgreSQL)
    DB_HOST: str = os.getenv("DB_HOST", "localhost")
    DB_PORT: int = int(os.getenv("DB_PORT", "5432"))
    DB_NAME: str = os.getenv("DB_NAME", "finguard")
    DB_USER: str = os.getenv("DB_USER", "postgres")
    DB_PASSWORD: str = os.getenv("DB_PASSWORD", "postgres")
    DB_MIN_CONN: int = int(os.getenv("DB_MIN_CONN", "1"))
    DB_MAX_CONN: int = int(os.getenv("DB_MAX_CONN", "20"))

    # JWT Authentication Settings
    JWT_SECRET_KEY: str = os.getenv(
        "JWT_SECRET_KEY",
        "finguard_super_secret_jwt_key_change_me_in_production_32bytes_min",
    )
    JWT_ALGORITHM: str = os.getenv("JWT_ALGORITHM", "HS256")
    ACCESS_TOKEN_EXPIRE_MINUTES: int = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "15"))
    REFRESH_TOKEN_EXPIRE_DAYS: int = int(os.getenv("REFRESH_TOKEN_EXPIRE_DAYS", "7"))

    # Account Lockout & Fraud Defense Policy
    MAX_FAILED_LOGIN_ATTEMPTS: int = int(os.getenv("MAX_FAILED_LOGIN_ATTEMPTS", "5"))
    LOCKOUT_DURATION_MINUTES: int = int(os.getenv("LOCKOUT_DURATION_MINUTES", "15"))

    # File Logging Paths
    ACCESS_LOG_PATH: Path = LOGS_DIR / "access.log"
    SECURITY_LOG_PATH: Path = LOGS_DIR / "security.log"


settings = Settings()
