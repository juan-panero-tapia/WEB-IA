from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # Database
    POSTGRES_USER: str = "cycling"
    POSTGRES_PASSWORD: str = "changeme"
    POSTGRES_DB: str = "cycling_platform"
    POSTGRES_HOST: str = "postgres"
    POSTGRES_PORT: int = 5432

    @property
    def DATABASE_URL(self) -> str:
        return (
            f"postgresql+asyncpg://{self.POSTGRES_USER}:{self.POSTGRES_PASSWORD}"
            f"@{self.POSTGRES_HOST}:{self.POSTGRES_PORT}/{self.POSTGRES_DB}"
        )

    @property
    def SYNC_DATABASE_URL(self) -> str:
        return (
            f"postgresql+psycopg2://{self.POSTGRES_USER}:{self.POSTGRES_PASSWORD}"
            f"@{self.POSTGRES_HOST}:{self.POSTGRES_PORT}/{self.POSTGRES_DB}"
        )

    # Redis
    REDIS_URL: str = "redis://redis:6379/0"

    # Auth
    SECRET_KEY: str = "change-this-to-a-random-64-char-secret"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60
    REFRESH_TOKEN_EXPIRE_DAYS: int = 30
    ALGORITHM: str = "HS256"

    # Storage
    MINIO_ROOT_USER: str = "minioadmin"
    MINIO_ROOT_PASSWORD: str = "changeme"
    MINIO_ENDPOINT: str = "minio:9000"
    MINIO_BUCKET: str = "cycling-platform"

    # AI
    ANTHROPIC_API_KEY: str = ""
    DEEPSEEK_API_KEY: str = ""
    DEEPSEEK_BASE_URL: str = "https://api.deepseek.com"
    DEEPSEEK_MODEL: str = "deepseek-flash"

    # AI Chat
    AI_DAILY_TOKEN_LIMIT: int = 100_000
    AI_REPORT_TTL_DAYS: int = 0  # 0 = never delete, N = delete after N days
    AI_MAX_CONTEXT_MESSAGES: int = 20

    # Messaging
    TELEGRAM_BOT_TOKEN: str = ""
    WHATSAPP_API_TOKEN: str = ""
    WHATSAPP_PHONE_NUMBER_ID: str = ""

    # Email (record notifications). Leave SMTP_HOST empty to disable sending.
    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_FROM: str = ""
    SMTP_STARTTLS: bool = True
    SMTP_SSL: bool = False
    SMTP_TIMEOUT_SECONDS: int = 20

    # Record notifications
    RECORD_NOTIFICATIONS_ENABLED: bool = True
    COACH_EMAILS: str = ""  # comma separated extra recipients
    APP_PUBLIC_URL: str = "http://localhost"

    # App
    ENVIRONMENT: str = "development"
    BACKEND_CORS_ORIGINS: str = "http://localhost,http://localhost:3000"
    ACADEMY_INGEST_API_KEY: str = ""

    @property
    def cors_origins(self) -> list[str]:
        return [o.strip() for o in self.BACKEND_CORS_ORIGINS.split(",")]

    @property
    def smtp_configured(self) -> bool:
        return bool(self.SMTP_HOST.strip() and (self.SMTP_FROM or self.SMTP_USER))

    @property
    def coach_email_list(self) -> list[str]:
        return [email.strip() for email in self.COACH_EMAILS.split(",") if email.strip()]


settings = Settings()
