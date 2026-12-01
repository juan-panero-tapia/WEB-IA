from pydantic import BaseModel, EmailStr, Field


class CoachCreate(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8)
    first_name: str
    last_name: str


class CoachOut(BaseModel):
    id: int
    email: str
    first_name: str
    last_name: str
    is_active: bool
    athlete_count: int
    role: str = "coach"


class CoachAthleteOut(BaseModel):
    user_id: int
    email: str
    first_name: str
    last_name: str
    is_active: bool
    ftp_watts: int | None = None


class CoachAthletesUpdate(BaseModel):
    athlete_ids: list[int] = Field(default_factory=list)
