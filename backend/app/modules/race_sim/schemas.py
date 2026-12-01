from typing import Literal

from pydantic import BaseModel, Field


class RoutePoint(BaseModel):
    distance_m: float
    elevation_m: float
    bearing_deg: float | None = None


class RouteResponse(BaseModel):
    name: str | None
    points: list[RoutePoint]
    total_distance_m: float
    total_ascent_m: float
    total_descent_m: float
    min_elevation_m: float
    max_elevation_m: float


class SimParams(BaseModel):
    cp_w: float = Field(gt=50, le=600)
    w_prime_j: float = Field(gt=2000, le=120000)
    mass_kg: float = Field(gt=35, le=160)
    cda: float = Field(gt=0.15, le=0.7, default=0.32)
    crr: float = Field(gt=0.001, le=0.02, default=0.005)
    laps: int = Field(ge=1, le=40, default=1)
    aggressiveness: float = Field(ge=0, le=1, default=0.55)
    auto_balance: bool = False
    mode: Literal["tt", "cx"] = "tt"
    tau_s: float = Field(ge=60, le=1200, default=316)
    recovery_model: Literal["skiba", "linear"] = "skiba"
    bike_mass_kg: float = Field(ge=4, le=25, default=8.5)
    drivetrain_eff: float = Field(ge=0.85, le=1.0, default=0.97)
    temp_c: float = Field(ge=-15, le=50, default=20)
    pressure_hpa: float = Field(ge=750, le=1080, default=1013)
    altitude_m: float = Field(ge=0, le=3500, default=0)
    wind_speed_kmh: float = Field(ge=0, le=120, default=0)
    wind_from_deg: float = Field(ge=0, le=360, default=0)
    target_time_s: float | None = Field(default=None, ge=60, le=36000)


class PlanRequest(BaseModel):
    points: list[RoutePoint] = Field(min_length=2, max_length=6000)
    params: SimParams


class PlanPoint(BaseModel):
    distance_m: float
    elevation_m: float
    gradient_pct: float
    power_w: float
    speed_kmh: float
    time_s: float
    w_balance_kj: float


class Climb(BaseModel):
    start_m: float
    end_m: float
    length_m: float
    avg_gradient_pct: float
    avg_power_w: float


class PlanResponse(BaseModel):
    points: list[PlanPoint]
    required_avg_power_w: float | None = None
    total_distance_m: float
    total_time_s: float
    avg_power_w: float
    normalized_power_w: float
    w_used_kj: float
    w_end_kj: float
    aggressiveness: float
    laps: int
    climbs: list[Climb]
    warnings: list[str]


class IntervalBlock(BaseModel):
    reps: int = Field(ge=1, le=40, default=4)
    work_s: float = Field(ge=10, le=3600, default=240)
    power_pct: float = Field(ge=50, le=250, default=110)
    recovery_s: float = Field(ge=0, le=1800, default=120)
    recovery_pct: float = Field(ge=10, le=100, default=50)


class IntervalRequest(BaseModel):
    cp_w: float = Field(gt=50, le=600)
    w_prime_j: float = Field(gt=2000, le=120000)
    tau_s: float = Field(ge=60, le=1200, default=316)
    blocks: list[IntervalBlock] = Field(min_length=1, max_length=8)


class IntervalPoint(BaseModel):
    time_s: float
    power_w: float
    w_balance_kj: float
    phase: Literal["work", "recovery"]


class BlockSummary(BaseModel):
    index: int
    reps: int
    work_s: float
    power_w: float
    recovery_s: float
    recovery_w: float
    cost_kj: float
    min_balance_kj: float


class IntervalResponse(BaseModel):
    points: list[IntervalPoint]
    blocks: list[BlockSummary]
    total_time_s: float
    total_work_kj: float
    min_balance_kj: float
    feasible: bool
    warnings: list[str]
