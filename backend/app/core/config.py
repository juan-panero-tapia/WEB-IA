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
    ACADEMY_DOCS_DIR: str = "/app/media/academia"
    ACADEMY_DOCS_ALLOWED_USER_IDS: str = "91"
    ATHLETE_DOCS_DIR: str = "/app/media/atletas"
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
    DEEPSEEK_MODEL: str = "deepseek-v4-flash"

    # AI Chat
    AI_DAILY_TOKEN_LIMIT: int = 100_000
    AI_REPORT_TTL_DAYS: int = 0  # 0 = never delete, N = delete after N days
    AI_MAX_CONTEXT_MESSAGES: int = 20
    AI_USAGE_REPORT_EMAIL: str = "roval@xfragil.org"

    # Messaging
    TELEGRAM_BOT_TOKEN: str = ""
    WHATSAPP_API_TOKEN: str = ""
    WHATSAPP_PHONE_NUMBER_ID: str = ""

    # TrainingPeaks (OAuth2). Sin client_id/secret la integración queda
    # "no configurada" y los endpoints responden 503 sin romper la app.
    TP_CLIENT_ID: str = ""
    TP_CLIENT_SECRET: str = ""
    TP_REDIRECT_URI: str = (
        "https://www.juanpanero.com/api/v1/integrations/trainingpeaks/callback"
    )
    TP_AUTH_URL: str = "https://oauth.trainingpeaks.com/oauth/authorize"
    TP_TOKEN_URL: str = "https://oauth.trainingpeaks.com/oauth/token"
    TP_API_BASE: str = "https://api.trainingpeaks.com"
    TP_SCOPES: str = "workouts:read athletes:read"

    # Email (Google Workspace / Gmail SMTP)
    SMTP_HOST: str = "smtp.gmail.com"
    SMTP_PORT: int = 587
    SMTP_USER: str = ""            # p. ej. roval@xfragil.org
    SMTP_PASSWORD: str = ""        # contraseña de aplicación de Google
    SMTP_FROM: str = ""            # remitente visible; si vacío usa SMTP_USER
    SMTP_FROM_NAME: str = "NTT Health & Sport"
    SMTP_USE_TLS: bool = True      # STARTTLS en el puerto 587

    # Record notifications (activity best power / best distance emails)
    RECORD_NOTIFICATIONS_ENABLED: bool = True
    COACH_EMAILS: str = ""         # lista separada por comas de destinatarios extra
    APP_PUBLIC_URL: str = "http://localhost"

    # Some devices record outdoor rides with an indoor profile. These users
    # always get indoor/virtual rides stored as outdoor "Ride".
    OUTDOOR_CYCLING_USER_IDS: str = ""  # lista separada por comas de user_id

    # App
    ENVIRONMENT: str = "development"
    PLATFORM_TIMEZONE: str = "Europe/Madrid"
    BACKEND_CORS_ORIGINS: str = "http://localhost,http://localhost:3000"

    @property
    def cors_origins(self) -> list[str]:
        return [o.strip() for o in self.BACKEND_CORS_ORIGINS.split(",")]

    @property
    def smtp_configured(self) -> bool:
        return bool(self.SMTP_HOST.strip() and self.SMTP_USER and self.SMTP_PASSWORD)

    @property
    def tp_configured(self) -> bool:
        """True solo si la app tiene credenciales OAuth de TrainingPeaks."""
        return bool(self.TP_CLIENT_ID.strip() and self.TP_CLIENT_SECRET.strip())

    @property
    def coach_email_list(self) -> list[str]:
        return [email.strip() for email in self.COACH_EMAILS.split(",") if email.strip()]

    @property
    def outdoor_cycling_user_ids(self) -> set[int]:
        ids: set[int] = set()
        for value in self.OUTDOOR_CYCLING_USER_IDS.split(","):
            try:
                ids.add(int(value.strip()))
            except (TypeError, ValueError):
                continue
        return ids


settings = Settings()
