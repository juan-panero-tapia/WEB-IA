"""
CPET Analyzer — Ventilatory threshold detection (VT1/VT2) and V-slope.

Algorithm:
  - VT1: nadir of VE/VO2 in first 55% of data + sustained rise > 1.2 units
  - VT2: nadir of VE/VCO2 in first 75% + search ONLY after nadir + rise > 1.5 units
         + (RER >= 0.99 OR PetCO2 falling)
  - V-slope: dual linear regression on VCO2 vs VO2

Input:
  data_points: list of {elapsed_seconds: float, values: {col: float}} from DB
  peso_kg:     optional athlete weight (used only if VO2/kg not in data)

Output: dict with maximal, vt1, vt2, vslope, zones, quality, smooth_data
"""
from __future__ import annotations

import math
import numpy as np
import pandas as pd
from scipy.signal import savgol_filter
from scipy.stats import linregress

# ---------------------------------------------------------------------------
# Column aliases for common CPET equipment naming conventions
# ---------------------------------------------------------------------------
_ALIASES: dict[str, list[str]] = {
    "VO2":     ["VO2", "VO₂", "vo2"],
    "VCO2":    ["VCO2", "VCO₂", "vco2"],
    "RQ":      ["RQ", "RER", "rq", "rer"],
    "VE_VO2":  ["VE/VO2", "VE/VO₂", "VEVO2"],
    "VE_VCO2": ["VE/VCO2", "VE/VCO₂", "VEVCO2"],
    "VO2kg":   ["VO2/kg", "VO₂/kg", "VO2kg", "vo2kg"],
    "HR":      ["HR", "FC", "Heart Rate", "BPM"],
    "PetO2":   ["PetO2", "PetO₂", "PETO2", "ETO2"],
    "PetCO2":  ["PetCO2", "PetCO₂", "PETCO2", "ETCO2"],
    "VE":      ["VE", "Ve", "ve"],
    "W":       ["Potencia Bicicleta", "Potencia", "Power", "W", "Watts"],
    "Grasa":   ["Grasa", "Fat", "FAT"],
    "CHO":     ["CHO", "Carb", "Carbs"],
}


def _find_col(df: pd.DataFrame, key: str) -> str | None:
    for alias in _ALIASES.get(key, [key]):
        if alias in df.columns:
            return alias
    return None


def _get_series(df: pd.DataFrame, key: str) -> pd.Series:
    col = _find_col(df, key)
    if col is None:
        return pd.Series([float("nan")] * len(df), index=df.index, dtype=float)
    return df[col].astype(float)


def _smooth(series: pd.Series, win: int) -> np.ndarray:
    filled = series.interpolate(limit_direction="both").ffill().bfill()
    n = len(filled)
    if n < 5:
        return filled.values.astype(float)
    w = min(win, n)
    w = w if w % 2 == 1 else max(w - 1, 5)
    w = max(w, 5)
    try:
        return savgol_filter(filled.values.astype(float), w, 2)
    except Exception:
        return (
            filled.rolling(w, center=True, min_periods=3).mean().values.astype(float)
        )


def _safe(v) -> float | None:
    if v is None:
        return None
    try:
        f = float(v)
        return None if math.isnan(f) else round(f, 2)
    except (TypeError, ValueError):
        return None


def _is_nan(v) -> bool:
    if v is None:
        return True
    try:
        return math.isnan(float(v))
    except (TypeError, ValueError):
        return True


def _rf(v, d: int = 1) -> float | None:
    if v is None:
        return None
    try:
        f = float(v)
        return None if math.isnan(f) else round(f, d)
    except (TypeError, ValueError):
        return None


# ---------------------------------------------------------------------------
# Public entry point
# ---------------------------------------------------------------------------

def analyze_cpet(data_points: list[dict], peso_kg: float | None = None) -> dict:
    """Run full CPET analysis on stored data points."""
    if not data_points:
        return {"error": "No data points provided"}

    # Build DataFrame
    rows = []
    for dp in data_points:
        row = {"t_sec": float(dp["elapsed_seconds"])}
        row.update({k: float(v) if v is not None else float("nan")
                    for k, v in dp.get("values", {}).items()
                    if _try_float(v) is not None})
        rows.append(row)

    df = pd.DataFrame(rows).sort_values("t_sec").reset_index(drop=True)

    # ── Detect exercise phase ─────────────────────────────────────────────────
    # Fase column is stored as string → _try_numeric skips it → not in values.
    # Smart fallback: use data up to VO2/VO2kg peak + 90s buffer.
    vo2_col_raw = _find_col(df, "VO2kg") or _find_col(df, "VO2")
    if vo2_col_raw:
        smoothed_for_peak = df[vo2_col_raw].rolling(10, center=True, min_periods=3).mean()
        peak_idx = smoothed_for_peak.idxmax()
        if peak_idx is not None:
            peak_t = float(df.loc[peak_idx, "t_sec"])
            df_ex = df[df["t_sec"] <= peak_t + 90].reset_index(drop=True)
        else:
            df_ex = df.copy()
    else:
        df_ex = df.copy()

    if len(df_ex) < 20:
        df_ex = df.copy()

    # ── Power column ──────────────────────────────────────────────────────────
    w_col = None
    for alias in _ALIASES["W"]:
        if alias in df_ex.columns and df_ex[alias].notna().sum() > 20:
            w_col = alias
            break

    # ── Compute VO2/kg if missing ─────────────────────────────────────────────
    if _find_col(df_ex, "VO2kg") is None and peso_kg and _find_col(df_ex, "VO2") is not None:
        vo2_abs_col = _find_col(df_ex, "VO2")
        df_ex = df_ex.copy()
        df_ex["VO2/kg"] = df_ex[vo2_abs_col] / peso_kg

    # ── Raw maximal values (p97 to avoid artefacts) ────────────────────────────
    def p97(key: str) -> float:
        s = _get_series(df_ex, key).dropna()
        if len(s) < 5:
            return float("nan")
        return float(s.quantile(0.97))

    vo2max_kg  = p97("VO2kg")
    vo2max_abs = p97("VO2")
    hrmax      = p97("HR")
    rqmax      = p97("RQ")
    wmax       = p97("W") if w_col else float("nan")
    vemax      = p97("VE")

    # ── Smoothing (30s Savitzky-Golay window) ─────────────────────────────────
    dt_med = float(df_ex["t_sec"].diff().median())
    if math.isnan(dt_med) or dt_med <= 0:
        dt_med = 2.0
    win = max(5, int(30 / dt_med))
    win = win if win % 2 == 1 else win + 1

    sm = pd.DataFrame({"t_sec": df_ex["t_sec"].values,
                        "t_min": df_ex["t_sec"].values / 60})

    smooth_keys = ["VO2", "VCO2", "RQ", "VE_VO2", "VE_VCO2", "VO2kg",
                   "HR", "PetO2", "PetCO2", "VE", "Grasa", "CHO"]
    for key in smooth_keys:
        sm[key] = _smooth(_get_series(df_ex, key), win)

    sm["W"] = _smooth(df_ex[w_col], win) if w_col else np.full(len(sm), float("nan"))

    # Exclude first 90s (artefacts at test start)
    sm_c = sm[sm["t_sec"] >= 90].copy().reset_index(drop=True)
    if len(sm_c) < 10:
        sm_c = sm.copy().reset_index(drop=True)

    t_arr      = sm_c["t_sec"].values
    ve_vo2     = sm_c["VE_VO2"].values
    ve_vco2    = sm_c["VE_VCO2"].values
    rq_arr     = sm_c["RQ"].values
    petco2_arr = sm_c["PetCO2"].values
    n          = len(sm_c)

    # ── VT1: nadir VE/VO2 + sustained rise > 1.2 ────────────────────────────
    half = max(int(n * 0.55), 5)
    valid_first_half = ve_vo2[:half]
    nd1_idx = int(np.nanargmin(valid_first_half)) if not np.all(np.isnan(valid_first_half)) else 0
    nd1_val = float(ve_vo2[nd1_idx])

    vt1_idx = None
    for i in range(nd1_idx + 3, min(nd1_idx + 80, n - 5)):
        if not np.isnan(ve_vo2[i]) and ve_vo2[i] > nd1_val + 1.2:
            if np.nanmean(ve_vo2[i:i + 5]) > nd1_val + 0.8:
                vt1_idx = i
                break
    if vt1_idx is None:
        vt1_idx = min(nd1_idx + 10, n - 1)

    # ── VT2: nadir VE/VCO2, search ONLY after nadir ─────────────────────────
    three_q = max(int(n * 0.75), 5)
    valid_3q = ve_vco2[:three_q]
    nd2_idx = int(np.nanargmin(valid_3q)) if not np.all(np.isnan(valid_3q)) else 0
    nd2_val = float(ve_vco2[nd2_idx])

    vt2_idx = None
    for i in range(nd2_idx + 3, min(nd2_idx + 100, n - 5)):
        if np.isnan(ve_vco2[i]):
            continue
        rising  = ve_vco2[i] > nd2_val + 1.5
        rq_ok   = not np.isnan(rq_arr[i]) and rq_arr[i] >= 0.99
        co2_fall = False
        if i + 5 < n and not np.isnan(petco2_arr[i]) and not np.isnan(petco2_arr[i + 5]):
            co2_fall = petco2_arr[i + 5] < petco2_arr[i] - 0.5
        if rising and (rq_ok or co2_fall):
            if np.nanmean(ve_vco2[i:i + 5]) > nd2_val + 1.0:
                vt2_idx = i
                break

    if vt2_idx is None:
        # Fallback: first RER >= 1.02 after nadir
        for i in range(nd2_idx + 3, n - 5):
            if not np.isnan(rq_arr[i]) and rq_arr[i] >= 1.02:
                vt2_idx = i
                break
    if vt2_idx is None:
        vt2_idx = min(nd2_idx + 20, n - 1)

    def _row_vals(idx: int) -> dict:
        row = sm_c.iloc[idx]
        t = int(row["t_sec"])
        return {
            "t_str":   f"{t // 60}:{t % 60:02d}",
            "t_sec":   t,
            "W":       _safe(row.get("W")),
            "VO2kg":   _safe(row.get("VO2kg")),
            "VO2abs":  _safe(row.get("VO2")),
            "RQ":      _safe(row.get("RQ")),
            "VE_VO2":  _safe(row.get("VE_VO2")),
            "VE_VCO2": _safe(row.get("VE_VCO2")),
            "PetO2":   _safe(row.get("PetO2")),
            "PetCO2":  _safe(row.get("PetCO2")),
            "HR":      _safe(row.get("HR")),
        }

    vt1 = {**_row_vals(vt1_idx), "nadir_ve_vo2": round(nd1_val, 1)}
    vt2 = {**_row_vals(vt2_idx), "nadir_ve_vco2": round(nd2_val, 1)}

    # ── V-slope: dual linear regression VCO2 vs VO2 ─────────────────────────
    vo2_s  = sm_c["VO2"].dropna().values
    vco2_s = sm_c["VCO2"].dropna().values
    ml = min(len(vo2_s), len(vco2_s))
    vo2_s, vco2_s = vo2_s[:ml], vco2_s[:ml]

    s1 = i1 = s2 = i2 = float("nan")
    vslope_kg = float("nan")
    vslope_L  = float("nan")
    mid_ = int(ml * 0.35)
    end_ = int(ml * 0.65)

    if mid_ > 5 and end_ > mid_ + 3:
        try:
            r1 = linregress(vo2_s[:mid_], vco2_s[:mid_])
            r2 = linregress(vo2_s[mid_:end_], vco2_s[mid_:end_])
            s1, i1 = float(r1.slope), float(r1.intercept)
            s2, i2 = float(r2.slope), float(r2.intercept)
            if abs(s1 - s2) > 0.05:
                x_int_mL = (i2 - i1) / (s1 - s2)  # in mL/min
                vslope_L = x_int_mL / 1000
                _peso = peso_kg
                if not _peso and not _is_nan(vo2max_abs) and not _is_nan(vo2max_kg) and vo2max_kg > 0:
                    _peso = vo2max_abs / vo2max_kg  # estimate from max values
                if _peso:
                    vslope_kg = x_int_mL / _peso
        except Exception:
            pass

    # Build V-slope scatter data for frontend (subsample to max 300 pts)
    step = max(1, ml // 300)
    vslope_scatter = [
        {"VO2_L": round(float(vo2_s[i]) / 1000, 3),
         "VCO2_L": round(float(vco2_s[i]) / 1000, 3),
         "t_sec": round(float(sm_c["t_sec"].iloc[i]), 1)}
        for i in range(0, ml, step)
    ]

    # ── Training zones ────────────────────────────────────────────────────────
    zones = _build_zones(
        vt1["W"], vt2["W"], wmax,
        vt1["HR"], vt2["HR"], hrmax,
    )

    # ── Quality flags ──────────────────────────────────────────────────────────
    quality = {
        "max_test_confirmed": not _is_nan(rqmax) and rqmax >= 1.10,
        "rqmax": round(rqmax, 2) if not _is_nan(rqmax) else None,
        "hrmax_achieved": not _is_nan(hrmax) and hrmax >= 180,
        "has_power": not _is_nan(wmax),
    }

    # ── Smooth data for frontend charts ───────────────────────────────────────
    smooth_data = []
    for i in range(len(sm_c)):
        row = sm_c.iloc[i]
        vo2_raw = row.get("VO2")
        vco2_raw = row.get("VCO2")
        smooth_data.append({
            "t_sec":   _rf(row.get("t_sec"), 1),
            "t_min":   _rf(row.get("t_min"), 3),
            "VO2":     _rf(vo2_raw),
            "VCO2":    _rf(vco2_raw),
            "VO2_L":   _rf(vo2_raw / 1000 if vo2_raw is not None and not math.isnan(float(vo2_raw)) else None, 3),
            "VCO2_L":  _rf(vco2_raw / 1000 if vco2_raw is not None and not math.isnan(float(vco2_raw)) else None, 3),
            "VO2kg":   _rf(row.get("VO2kg")),
            "RQ":      _rf(row.get("RQ"), 3),
            "VE_VO2":  _rf(row.get("VE_VO2")),
            "VE_VCO2": _rf(row.get("VE_VCO2")),
            "VE":      _rf(row.get("VE")),
            "HR":      _rf(row.get("HR")),
            "W":       _rf(row.get("W")),
            "PetO2":   _rf(row.get("PetO2")),
            "PetCO2":  _rf(row.get("PetCO2")),
            "Grasa":   _rf(row.get("Grasa")),
            "CHO":     _rf(row.get("CHO")),
        })

    return {
        "maximal": {
            "vo2max_kg":   _rf(vo2max_kg),
            "vo2max_abs":  _rf(vo2max_abs),
            "hrmax":       _rf(hrmax),
            "rqmax":       _rf(rqmax, 2),
            "wmax":        _rf(wmax),
            "vemax":       _rf(vemax),
        },
        "vt1": vt1,
        "vt2": vt2,
        "vslope": {
            "slope1":    _rf(s1, 3),
            "slope2":    _rf(s2, 3),
            "vo2_L":     _rf(vslope_L, 3),
            "vo2_kg":    _rf(vslope_kg),
            "scatter":   vslope_scatter,
        },
        "zones": zones,
        "quality": quality,
        "smooth_data": smooth_data,
    }


# ---------------------------------------------------------------------------
# Training zones
# ---------------------------------------------------------------------------

def _build_zones(
    vt1_W: float | None, vt2_W: float | None, wmax: float,
    vt1_HR: float | None, vt2_HR: float | None, hrmax: float,
) -> list[dict]:
    def fW(w) -> str:
        return f"{w:.0f} W" if not _is_nan(w) else "—"
    def fHR(h) -> str:
        return f"{h:.0f} bpm" if not _is_nan(h) else "—"

    v1W = float(vt1_W) if not _is_nan(vt1_W) else float("nan")
    v2W = float(vt2_W) if not _is_nan(vt2_W) else float("nan")
    mW  = float(wmax)  if not _is_nan(wmax)  else float("nan")
    v1H = float(vt1_HR) if not _is_nan(vt1_HR) else float("nan")
    v2H = float(vt2_HR) if not _is_nan(vt2_HR) else float("nan")
    mH  = float(hrmax)  if not _is_nan(hrmax)  else float("nan")

    z1_whi = v1W * 0.80 if not _is_nan(v1W) else float("nan")
    z1_hhi = v1H * 0.87 if not _is_nan(v1H) else float("nan")
    z4_wlo = v2W * 0.95 if not _is_nan(v2W) else float("nan")
    z4_whi = v2W * 1.05 if not _is_nan(v2W) else float("nan")
    z4_hhi = v2H * 1.05 if not _is_nan(v2H) else float("nan")
    z5_whi = mW  * 0.87 if not _is_nan(mW)  else float("nan")
    z5_hhi = mH  * 0.96 if not _is_nan(mH)  else float("nan")

    def _i(v): return None if _is_nan(v) else int(round(v))

    return [
        {"zone": "Z1", "name": "Recuperación activa",
         "watts": f"< {fW(z1_whi)}", "bpm": f"< {fHR(z1_hhi)}",
         "w_lo": None, "w_hi": _i(z1_whi), "hr_lo": None, "hr_hi": _i(z1_hhi)},
        {"zone": "Z2", "name": "Base aeróbica",
         "watts": f"{fW(z1_whi)}–{fW(v1W)}", "bpm": f"{fHR(z1_hhi)}–{fHR(v1H)}",
         "w_lo": _i(z1_whi), "w_hi": _i(v1W), "hr_lo": _i(z1_hhi), "hr_hi": _i(v1H)},
        {"zone": "Z3", "name": "Tempo (VT1 → VT2)",
         "watts": f"{fW(v1W)}–{fW(v2W)}", "bpm": f"{fHR(v1H)}–{fHR(v2H)}",
         "w_lo": _i(v1W), "w_hi": _i(v2W), "hr_lo": _i(v1H), "hr_hi": _i(v2H)},
        {"zone": "Z4", "name": "Umbral (VT2 ±5%)",
         "watts": f"{fW(z4_wlo)}–{fW(z4_whi)}", "bpm": f"{fHR(v2H)}–{fHR(z4_hhi)}",
         "w_lo": _i(z4_wlo), "w_hi": _i(z4_whi), "hr_lo": _i(v2H), "hr_hi": _i(z4_hhi)},
        {"zone": "Z5", "name": "VO₂max",
         "watts": f"{fW(z4_whi)}–{fW(z5_whi)}", "bpm": f"{fHR(z4_hhi)}–{fHR(z5_hhi)}",
         "w_lo": _i(z4_whi), "w_hi": _i(z5_whi), "hr_lo": _i(z4_hhi), "hr_hi": _i(z5_hhi)},
        {"zone": "Z6", "name": "Anaeróbico / Sprint",
         "watts": f"> {fW(z5_whi)}", "bpm": f"> {fHR(z5_hhi)}",
         "w_lo": _i(z5_whi), "w_hi": None, "hr_lo": _i(z5_hhi), "hr_hi": None},
    ]


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _try_float(v) -> float | None:
    if v is None:
        return None
    try:
        f = float(v)
        return None if math.isnan(f) else f
    except (TypeError, ValueError):
        return None
