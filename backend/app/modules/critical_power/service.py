"""Modelos de Critical Power (CP) y W'.

Implementa el ajuste de 2 parámetros (Monod & Scherrer, forma lineal
trabajo-tiempo) y el de 3 parámetros (Morton, 1996) sobre ensayos de
carga constante hasta el fallo.
"""

from __future__ import annotations

import math

import numpy as np
from scipy.optimize import least_squares

from .schemas import FitResponse, Prediction, TlimResponse, Trial

# Rango en el que el modelo de 2 parámetros se considera identificable.
VALID_MIN_S = 120.0
VALID_MAX_S = 1200.0

PREDICTION_DURATIONS = (60, 180, 300, 720, 1200, 3600)


def _label(seconds: float) -> str:
    if seconds < 60:
        return f"{int(round(seconds))} s"
    minutes = seconds / 60
    if abs(minutes - round(minutes)) < 0.05:
        return f"{int(round(minutes))} min"
    return f"{minutes:.1f} min".replace(".", ",")


def _r2(observed: np.ndarray, predicted: np.ndarray) -> float | None:
    if len(observed) < 3:
        return None
    ss_res = float(np.sum((observed - predicted) ** 2))
    ss_tot = float(np.sum((observed - np.mean(observed)) ** 2))
    if ss_tot <= 0:
        return None
    return 1.0 - ss_res / ss_tot


def fit_2p(trials: list[Trial]) -> tuple[float, float, np.ndarray, np.ndarray]:
    t = np.array([x.duration_s for x in trials], dtype=float)
    p = np.array([x.power_w for x in trials], dtype=float)
    work = p * t
    cp, wp = np.polyfit(t, work, 1)
    predicted_work = cp * t + wp
    return float(cp), float(wp), work, predicted_work


def fit_3p(trials: list[Trial]) -> tuple[float, float, float, np.ndarray, np.ndarray]:
    t_obs = np.array([x.duration_s for x in trials], dtype=float)
    p_obs = np.array([x.power_w for x in trials], dtype=float)

    cp0, wp0, _, _ = fit_2p(trials)
    pmax0 = max(float(np.max(p_obs)) * 1.4, cp0 + wp0 / 20.0)

    def residuals(theta: np.ndarray) -> np.ndarray:
        cp, wp, pmax = theta
        out = []
        for ti, pi in zip(t_obs, p_obs):
            if pi <= cp or pmax <= cp:
                out.append(1e4 + (cp - pi) * 100)
                continue
            t_pred = wp / (pi - cp) - wp / (pmax - cp)
            out.append(t_pred - ti)
        return np.array(out, dtype=float)

    lower = np.array([50.0, 1000.0, float(np.max(p_obs)) * 1.001])
    upper = np.array([600.0, 120000.0, 3000.0])
    x0 = np.clip(np.array([cp0, max(wp0, 2000.0), pmax0]), lower + 1e-6, upper - 1e-6)

    sol = least_squares(residuals, x0=x0, bounds=(lower, upper), max_nfev=20000)
    cp, wp, pmax = (float(v) for v in sol.x)

    t_pred = np.array(
        [
            wp / (pi - cp) - wp / (pmax - cp)
            if pi > cp and pmax > cp
            else np.nan
            for pi in p_obs
        ],
        dtype=float,
    )
    return cp, wp, pmax, t_obs, t_pred


def _tlim(power_w: float, cp: float, wp: float, pmax: float | None = None) -> float | None:
    if power_w <= cp:
        return None
    if pmax is not None:
        value = wp / (power_w - cp) - wp / (pmax - cp)
        return value if value > 0 else None
    return wp / (power_w - cp)


def fit(trials: list[Trial], model: str = "2p", weight_kg: float | None = None) -> FitResponse:
    warnings: list[str] = []

    if any(x.duration_s < VALID_MIN_S for x in trials):
        warnings.append(
            "Hay ensayos por debajo de 2 min: el modelo de 2 parámetros pierde validez en esa zona y la CP puede quedar sobreestimada."
        )
    if any(x.duration_s > VALID_MAX_S for x in trials):
        warnings.append(
            "Hay ensayos por encima de 20 min: la deriva del VO2 y la motivación contaminan la estimación de CP."
        )

    if model == "3p":
        if len(trials) < 3:
            raise ValueError("El modelo de 3 parámetros necesita al menos 3 ensayos (idealmente 4, con uno ≤1 min).")
        cp, wp, pmax, observed, predicted = fit_3p(trials)
        r2 = _r2(observed, predicted)
        if len(trials) < 4:
            warnings.append("Con 3 ensayos y 3 parámetros el ajuste queda saturado: no hay grados de libertad para validarlo.")
        if not any(x.duration_s < 120 for x in trials):
            warnings.append("Sin ensayos ≤2 min, Pmax queda poco identificado y el ajuste de 3 parámetros es inestable.")
        if r2 is not None and r2 < 0:
            warnings.append("El ajuste de 3 parámetros no converge bien con estos datos: revisa los ensayos.")
    else:
        cp, wp, _, _ = fit_2p(trials)
        pmax = None
        r2 = _r2(
            np.array([x.duration_s for x in trials], dtype=float),
            np.array([wp / (x.power_w - cp) if x.power_w > cp else np.nan for x in trials]),
        )
        if len(trials) == 2:
            warnings.append("Con dos ensayos el ajuste es exacto: no hay R² ni forma de detectar un test mal ejecutado.")
        if r2 is not None and r2 < 0.9:
            warnings.append("R² bajo: algún ensayo no fue maximal o los dominios fisiológicos están mezclados.")

    if cp <= 0 or wp <= 0:
        raise ValueError("Los ensayos introducidos no permiten estimar una CP y un W' fisiológicamente plausibles.")

    predictions: list[Prediction] = []
    for duration in PREDICTION_DURATIONS:
        if pmax is not None:
            power = cp + wp / (duration + wp / (pmax - cp))
        else:
            power = cp + wp / duration
        predictions.append(
            Prediction(
                duration_s=float(duration),
                duration_label=_label(duration),
                power_w=round(float(power), 1),
            )
        )

    residuals = []
    for x in trials:
        predicted_t = _tlim(x.power_w, cp, wp, pmax)
        residuals.append(round(float(predicted_t - x.duration_s), 2) if predicted_t is not None else None)

    return FitResponse(
        model="3p" if pmax is not None else "2p",
        cp_w=round(cp, 1),
        w_prime_j=round(wp, 0),
        w_prime_kj=round(wp / 1000.0, 2),
        p_max_w=round(pmax, 1) if pmax is not None else None,
        r2=round(r2, 4) if r2 is not None else None,
        n_trials=len(trials),
        residuals=[r if r is not None else 0.0 for r in residuals],
        predictions=predictions,
        warnings=warnings,
        cp_per_kg=round(cp / weight_kg, 2) if weight_kg and weight_kg > 0 else None,
    )


def tlim(power_w: float, cp_w: float, w_prime_j: float, p_max_w: float | None = None) -> TlimResponse:
    value = _tlim(power_w, cp_w, w_prime_j, p_max_w)
    if value is None:
        if p_max_w is not None and power_w >= p_max_w:
            return TlimResponse(power_w=power_w, tlim_s=0.0, tlim_label="por encima de Pmax", sustainable=False)
        return TlimResponse(power_w=power_w, tlim_s=None, tlim_label="ilimitado", sustainable=True)
    label = _label(value) if value < 3600 else "> 1 h"
    return TlimResponse(power_w=power_w, tlim_s=round(value, 1), tlim_label=label, sustainable=False)


PROTOCOLS = {
    "valid_range_s": [VALID_MIN_S, VALID_MAX_S],
    "models": [
        {
            "id": "2p",
            "name": "2 parámetros (Monod & Scherrer)",
            "params": ["CP", "W'"],
            "best_for": "Uso aplicado, campo y modelos de W' balance",
            "min_trials": 2,
            "recommended_trials": "3-5",
            "valid_range": "2-15 min",
            "notes": "Simple y robusto. Predice potencia infinita en t=0; asume W' constante.",
        },
        {
            "id": "3p",
            "name": "3 parámetros (Morton)",
            "params": ["CP", "W'", "Pmax"],
            "best_for": "Perfil completo y esfuerzos cortos",
            "min_trials": 3,
            "recommended_trials": "4+ (incluye ≤1 min)",
            "valid_range": "10 s-15 min",
            "notes": "Mejor ajuste global, pero inestable con ruido o rango estrecho de duraciones.",
        },
    ],
    "pairs": [
        {
            "rank": 1,
            "times": "3 + 12 min",
            "verdict": "Mejor equilibrio",
            "reason": "Δt de 9 min, ambos puntos dentro del rango válido y el corto ya es predominantemente aeróbico. Validado en campo (Karsten et al., 2015).",
        },
        {
            "rank": 2,
            "times": "2 + 12 min",
            "verdict": "Algo más precisa, menos fiable",
            "reason": "Mayor Δt mejora la pendiente, pero el punto de 2 min está en el límite: más contribución anaeróbica y variabilidad entre días.",
        },
        {
            "rank": 3,
            "times": "4 + 15 min",
            "verdict": "Sólida, más costosa",
            "reason": "Fisiológicamente robusta, pero el esfuerzo de 15 min acusa el componente lento del VO2 y la motivación.",
        },
        {
            "rank": 4,
            "times": "5 + 20 min",
            "verdict": "Clásica pero al límite",
            "reason": "El de 20 min está en el borde del rango: a tiempos largos el término W'/t pesa poco y el error de ritmo se traslada casi 1:1.",
        },
        {
            "rank": 5,
            "times": "1 + 10 min",
            "verdict": "Rápida y sesgada",
            "reason": "El minuto es claramente anaeróbico y el modelo de 2 parámetros no describe esa zona: CP inflada.",
        },
        {
            "rank": 6,
            "times": "12 + 20 min",
            "verdict": "Evitar",
            "reason": "Poco Δt relativo, dos esfuerzos largos con gran error de ritmo y violación del rango del modelo.",
        },
    ],
    "references": [
        "Hill, D. W. (1993). The critical power concept: A review. Sports Medicine, 16(4), 237-254.",
        "Karsten, B., Jobson, S. A., Hopker, J., Stevens, L., & Beedie, C. (2015). Validity and reliability of critical power field testing. European Journal of Applied Physiology, 115(1), 197-204.",
        "Mattioni Maturana, F., Fontana, F. Y., Pogliaghi, S., Passfield, L., & Murias, J. M. (2018). Critical power: How different protocols and models affect its determination. Journal of Science and Medicine in Sport, 21(7), 742-747.",
        "Monod, H., & Scherrer, J. (1965). The work capacity of a synergic muscular group. Ergonomics, 8(3), 329-338.",
        "Morton, R. H. (1996). A 3-parameter critical power model. Ergonomics, 39(4), 611-619.",
        "Poole, D. C., Burnley, M., Vanhatalo, A., Rossiter, H. B., & Jones, A. M. (2016). Critical power: An important fatigue threshold in exercise physiology. Medicine & Science in Sports & Exercise, 48(11), 2320-2334.",
    ],
}
