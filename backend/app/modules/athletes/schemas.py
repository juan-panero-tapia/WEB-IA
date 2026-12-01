from datetime import date, datetime
from typing import Any, Literal

from pydantic import BaseModel, EmailStr, Field, model_validator


class AthleteCreate(BaseModel):
    email: EmailStr
    password: str
    first_name: str
    last_name: str
    birth_date: date | None = None
    phone: str | None = None
    ftp_watts: int | None = Field(default=None, ge=100, le=600)


class AthleteUpdate(BaseModel):
    email: EmailStr | None = None
    first_name: str | None = None
    last_name: str | None = None
    birth_date: date | None = None
    phone: str | None = None
    bio: str | None = None
    ftp_watts: int | None = Field(default=None, ge=100, le=600)
    cp_watts: int | None = Field(default=None, ge=50, le=800)
    frc_joules: int | None = Field(default=None, ge=0, le=200000)
    max_heart_rate: int | None = Field(default=None, ge=100, le=230)
    power_zones: list[dict[str, Any]] | None = None
    hr_zones: list[dict[str, Any]] | None = None
    # Ajustes de IA: solo admin puede modificarlos (PATCH /athletes/{id})
    ai_enabled: bool | None = None
    ai_daily_token_limit: int | None = Field(default=None, ge=1000, le=10_000_000)


class AthleteOut(BaseModel):
    user_id: int
    email: str
    role: str
    is_active: bool
    access_expires_at: datetime | None
    is_trial: bool
    first_name: str
    last_name: str
    birth_date: date | None
    phone: str | None
    bio: str | None
    ftp_watts: int | None
    cp_watts: int | None = None
    frc_joules: int | None = None
    max_heart_rate: int | None = None
    power_zones: list[dict[str, Any]] | None = None
    hr_zones: list[dict[str, Any]] | None = None
    ai_enabled: bool = False
    ai_daily_token_limit: int = 100000
    ai_tokens_used_today: int | None = None
    created_at: datetime

    @classmethod
    def from_profile(cls, profile: Any) -> "AthleteOut":
        expires_at = profile.user.access_expires_at
        return cls(
            user_id=profile.user_id,
            email=profile.user.email,
            role=getattr(profile.user.role, "value", str(profile.user.role)),
            is_active=profile.user.is_active,
            access_expires_at=expires_at,
            is_trial=expires_at is not None,
            first_name=profile.first_name,
            last_name=profile.last_name,
            birth_date=profile.birth_date,
            phone=profile.phone,
            bio=profile.bio,
            ftp_watts=profile.ftp_watts,
            cp_watts=profile.cp_watts,
            frc_joules=profile.frc_joules,
            max_heart_rate=profile.max_heart_rate,
            power_zones=profile.power_zones,
            hr_zones=profile.hr_zones,
            ai_enabled=bool(getattr(profile, "ai_enabled", False)),
            ai_daily_token_limit=int(
                getattr(profile, "ai_daily_token_limit", None) or 100000
            ),
            ai_tokens_used_today=None,
            created_at=profile.created_at,
        )


class UserPermissionOut(BaseModel):
    user_id: int
    features: dict[str, Any]


class RoleUpdate(BaseModel):
    role: Literal["athlete", "analyst", "self_coached", "coach", "admin"]


class TrainingZone(BaseModel):
    zone: int = Field(ge=1, le=10)
    from_value: int = Field(ge=0)
    to_value: int | None = Field(default=None, ge=0)


class TrainingMetricsUpdate(BaseModel):
    ftp_watts: int | None = Field(default=None, ge=50, le=800)
    cp_watts: int | None = Field(default=None, ge=50, le=800)
    frc_joules: int | None = Field(default=None, ge=0, le=200000)
    max_heart_rate: int | None = Field(default=None, ge=100, le=230)
    power_zones: list[TrainingZone] | None = None
    hr_zones: list[TrainingZone] | None = None


class UserPermissionUpdate(BaseModel):
    features: dict[str, Any]


class PasswordResetBody(BaseModel):
    new_password: str = Field(min_length=8)
    confirm_password: str

    @model_validator(mode="after")
    def passwords_match(self) -> "PasswordResetBody":
        if self.new_password != self.confirm_password:
            raise ValueError("Passwords do not match")
        return self
