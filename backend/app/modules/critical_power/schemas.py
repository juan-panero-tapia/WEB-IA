from typing import Literal

from pydantic import BaseModel, Field, field_validator


class Trial(BaseModel):
    duration_s: float = Field(gt=0, le=7200, description="Duración del ensayo en segundos")
    power_w: float = Field(gt=30, le=2500, description="Potencia media sostenida en vatios")

    @field_validator("duration_s")
    @classmethod
    def duration_sane(cls, v: float) -> float:
        if v < 20:
            raise ValueError("La duración mínima es 20 s")
        return v


class FitRequest(BaseModel):
    trials: list[Trial] = Field(min_length=2, max_length=8)
    model: Literal["2p", "3p"] = "2p"


class Prediction(BaseModel):
    duration_s: float
    duration_label: str
    power_w: float


class FitResponse(BaseModel):
    model: Literal["2p", "3p"]
    cp_w: float
    w_prime_j: float
    w_prime_kj: float
    p_max_w: float | None
    r2: float | None
    n_trials: int
    residuals: list[float]
    predictions: list[Prediction]
    warnings: list[str]
    cp_per_kg: float | None = None


class TlimRequest(BaseModel):
    cp_w: float = Field(gt=0, le=2000)
    w_prime_j: float = Field(gt=0, le=200000)
    power_w: float = Field(gt=0, le=3000)
    p_max_w: float | None = None


class TlimResponse(BaseModel):
    power_w: float
    tlim_s: float | None
    tlim_label: str
    sustainable: bool
