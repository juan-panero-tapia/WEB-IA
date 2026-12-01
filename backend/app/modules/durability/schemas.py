from pydantic import BaseModel, Field


class DurabilityBlock(BaseModel):
    start_s: float
    end_s: float
    power_w: float
    np_w: float
    hr_bpm: float
    ef: float
    decoupling_pct: float


class Window(BaseModel):
    start_s: float = Field(ge=0)
    end_s: float = Field(ge=0)


class DurabilityRequest(BaseModel):
    activity_id: int
    block_seconds: int = Field(ge=120, le=3600, default=600)
    warmup_s: int = Field(ge=0, le=3600, default=300)
    cooldown_s: int = Field(ge=0, le=3600, default=300)
    user_id: int | None = None
    split_s: float | None = None
    window_a: Window | None = None
    window_b: Window | None = None


class Comparison(BaseModel):
    a_start_s: float
    a_end_s: float
    b_start_s: float
    b_end_s: float
    a_ef: float
    b_ef: float
    a_np_w: float
    a_hr_bpm: float
    b_np_w: float
    b_hr_bpm: float
    decoupling_pct: float


class DurabilityResponse(BaseModel):
    activity_id: int
    name: str | None
    date: str
    duration_s: float
    block_seconds: int
    blocks: list[DurabilityBlock]
    overall_ef: float
    overall_decoupling_pct: float
    verdict: str
    warnings: list[str]
    comparison: Comparison | None = None


class ActivityOption(BaseModel):
    id: int
    date: str
    name: str | None
    activity_type: str | None
    duration_min: float
