from datetime import date, datetime
from typing import Any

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
    first_name: str | None = None
    last_name: str | None = None
    birth_date: date | None = None
    phone: str | None = None
    bio: str | None = None
    ftp_watts: int | None = Field(default=None, ge=100, le=600)


class AthleteOut(BaseModel):
    user_id: int
    email: str
    is_active: bool
    access_expires_at: datetime | None
    is_trial: bool
    first_name: str
    last_name: str
    birth_date: date | None
    phone: str | None
    bio: str | None
    ftp_watts: int | None
    created_at: datetime

    @classmethod
    def from_profile(cls, profile: Any) -> "AthleteOut":
        expires_at = profile.user.access_expires_at
        return cls(
            user_id=profile.user_id,
            email=profile.user.email,
            is_active=profile.user.is_active,
            access_expires_at=expires_at,
            is_trial=expires_at is not None,
            first_name=profile.first_name,
            last_name=profile.last_name,
            birth_date=profile.birth_date,
            phone=profile.phone,
            bio=profile.bio,
            ftp_watts=profile.ftp_watts,
            created_at=profile.created_at,
        )


class UserPermissionOut(BaseModel):
    user_id: int
    features: dict[str, Any]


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
