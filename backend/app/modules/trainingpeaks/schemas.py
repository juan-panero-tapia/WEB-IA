from pydantic import BaseModel, Field


class TrainingPeaksSyncIn(BaseModel):
    days_back: int = Field(default=30, ge=0, le=365)
    days_ahead: int = Field(default=30, ge=0, le=365)
