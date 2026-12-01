"""Simulador privado de reparto de esfuerzos para crono y ciclo-cross.

Modelo físico simple: en cada segmento se resuelve la velocidad para una
potencia objetivo, y se lleva la cuenta del balance de W' (depósito finito
por encima de la CP). El objetivo es planificar dónde gastar la batería y
llegar a meta con el depósito vacío, no con una potencia media plana.
"""

from __future__ import annotations

import math
from xml.etree import ElementTree as ET

from fastapi import HTTPException, status

from .schemas import Climb, PlanPoint, PlanRequest, PlanResponse, RoutePoint, RouteResponse

G = 9.81
RHO = 1.225
DRIVETRAIN_EFF = 0.97
W_RECOVERY = 0.35  # fracción de la diferencia a la CP que se recupera por segundo


def _haversine(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def _tag(el: ET.Element) -> str:
    return el.tag.split("}")[-1]


def parse_route(content: bytes, filename: str = "") -> RouteResponse:
    name = filename.rsplit("/", 1)[-1] if filename else None
    try:
        root = ET.fromstring(content)
    except ET.ParseError as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "El archivo no es un XML válido") from exc

    points: list[tuple[float, float, float]] = []  # lat, lon, ele

    # GPX
    for el in root.iter():
        if _tag(el) != "trkpt":
            continue
        lat = el.attrib.get("lat")
        lon = el.attrib.get("lon")
        if lat is None or lon is None:
            continue
        ele = 0.0
        for child in el:
            if _tag(child) == "ele" and child.text:
                ele = float(child.text)
                break
        points.append((float(lat), float(lon), ele))

    # TCX
    if not points:
        for el in root.iter():
            if _tag(el) != "Trackpoint":
                continue
            lat = lon = None
            ele = 0.0
            for child in el.iter():
                t = _tag(child)
                if t == "LatitudeDegrees" and child.text:
                    lat = float(child.text)
                elif t == "LongitudeDegrees" and child.text:
                    lon = float(child.text)
                elif t in ("AltitudeMeters", "Altitude") and child.text:
                    try:
                        ele = float(child.text)
                    except ValueError:
                        pass
            if lat is not None and lon is not None:
                points.append((lat, lon, ele))

    if len(points) < 2:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "El archivo no contiene un track con suficientes puntos")

    route: list[RoutePoint] = [RoutePoint(distance_m=0.0, elevation_m=round(points[0][2], 1))]
    dist = 0.0
    for (lat1, lon1, ele1), (lat2, lon2, ele2) in zip(points, points[1:]):
        step = _haversine(lat1, lon1, lat2, lon2)
        if step < 0.5:
            continue
        dist += step
        route.append(
            RoutePoint(
                distance_m=round(dist, 1),
                elevation_m=round(ele2, 1),
                bearing_deg=round(_bearing(lat1, lon1, lat2, lon2), 1),
            )
        )

    # Suavizado de elevación para que el ruido del GPS no invente rampas
    elevations = [p.elevation_m for p in route]
    window = 5
    smooth = []
    for i in range(len(elevations)):
        lo = max(0, i - window)
        hi = min(len(elevations), i + window + 1)
        smooth.append(sum(elevations[lo:hi]) / (hi - lo))
    for p, e in zip(route, smooth):
        p.elevation_m = round(e, 1)

    ascent = descent = 0.0
    for a, b in zip(smooth, smooth[1:]):
        delta = b - a
        if delta > 0:
            ascent += delta
        else:
            descent -= delta

    return RouteResponse(
        name=name,
        points=route,
        total_distance_m=round(dist, 1),
        total_ascent_m=round(ascent, 1),
        total_descent_m=round(descent, 1),
        min_elevation_m=round(min(smooth), 1),
        max_elevation_m=round(max(smooth), 1),
    )


def _bearing(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dl = math.radians(lon2 - lon1)
    x = math.sin(dl) * math.cos(p2)
    y = math.cos(p1) * math.sin(p2) - math.sin(p1) * math.cos(p2) * math.cos(dl)
    return (math.degrees(math.atan2(x, y)) + 360) % 360


def _air_density(temp_c: float, pressure_hpa: float, altitude_m: float) -> float:
    pressure_pa = pressure_hpa * 100.0 * math.exp(-altitude_m / 8400.0)
    return pressure_pa / (287.05 * (temp_c + 273.15))


def _wind_along(wind_speed_kmh: float, wind_from_deg: float, bearing: float | None) -> float:
    """Componente del viento en el sentido de la marcha (m/s, positivo = cola)."""
    if not wind_speed_kmh or bearing is None:
        return 0.0
    wind_mps = wind_speed_kmh / 3.6
    return wind_mps * math.cos(math.radians(wind_from_deg - bearing))


def _speed_for_power(
    power_w: float,
    gradient: float,
    mass: float,
    cda: float,
    crr: float,
    rho: float = RHO,
    wind_along: float = 0.0,
    eff: float = DRIVETRAIN_EFF,
) -> float:
    if power_w <= 1:
        return 0.5
    lo, hi = 0.3, 32.0
    for _ in range(70):
        mid = (lo + hi) / 2
        v_rel = mid - wind_along
        drag = 0.5 * rho * cda * v_rel * abs(v_rel)
        needed = mid * (mass * G * (gradient + crr) + drag) / eff
        if needed < power_w:
            lo = mid
        else:
            hi = mid
    return (lo + hi) / 2


def _target_power(gradient: float, cp: float, aggressiveness: float, mode: str) -> float:
    if mode == "cx":
        # Ciclo-cross: arranques y zonas técnicas, más explosivo y con menos
        # potencia en las bajadas.
        if gradient > 0.03:
            return cp * (1.12 + 0.35 * aggressiveness)
        if gradient < -0.03:
            return cp * 0.45
        return cp * (0.95 + 0.15 * aggressiveness)
    if gradient > 0.02:
        return cp * (1.0 + (0.55 * aggressiveness) * min(1.0, gradient / 0.07))
    if gradient < -0.02:
        return cp * (0.45 + 0.2 * aggressiveness)
    return cp * (0.92 + 0.18 * aggressiveness)


def _simulate(route: RouteResponse, params, aggressiveness: float, scale: float = 1.0) -> PlanResponse:
    cp = params.cp_w
    wp = params.w_prime_j
    balance = wp
    t = 0.0
    out: list[PlanPoint] = []
    work = 0.0
    np_sum = 0.0
    climbs: list[Climb] = []
    current_climb: dict | None = None
    total_distance = route.total_distance_m

    mass_total = params.mass_kg + getattr(params, "bike_mass_kg", 8.5)
    eff = getattr(params, "drivetrain_eff", DRIVETRAIN_EFF)
    rho = _air_density(
        getattr(params, "temp_c", 20.0),
        getattr(params, "pressure_hpa", 1013.0),
        getattr(params, "altitude_m", 0.0),
    )

    for lap in range(params.laps):
        base = lap * total_distance
        for a, b in zip(route.points, route.points[1:]):
            ds = b.distance_m - a.distance_m
            if ds <= 0.5:
                continue
            dh = b.elevation_m - a.elevation_m
            gradient = dh / ds
            power = _target_power(gradient, cp, aggressiveness, params.mode) * scale

            if power > cp:
                spendable = balance / max(ds / 3.0, 1.0)
                power = min(power, cp + spendable)

            wind_along = _wind_along(
                getattr(params, "wind_speed_kmh", 0.0),
                getattr(params, "wind_from_deg", 0.0),
                b.bearing_deg,
            )
            # CdA efectivo con componente cruzada (yaw)
            cda_eff = params.cda
            if getattr(params, "wind_speed_kmh", 0.0) and b.bearing_deg is not None:
                cross = abs(math.sin(math.radians(getattr(params, "wind_from_deg", 0.0) - b.bearing_deg)))
                cda_eff = params.cda * (1.0 + 0.10 * cross)

            speed = _speed_for_power(power, gradient, mass_total, cda_eff, params.crr, rho, wind_along, eff)
            dt = ds / speed if speed > 0 else 0.0
            t += dt
            work += power * dt
            np_sum += (power ** 3) * dt

            if power > cp:
                balance = max(0.0, balance - (power - cp) * dt)
            else:
                if getattr(params, "recovery_model", "skiba") == "skiba":
                    balance = wp - (wp - balance) * math.exp(-dt / getattr(params, "tau_s", 316.0))
                else:
                    balance = min(wp, balance + (cp - power) * dt * W_RECOVERY)

            out.append(
                PlanPoint(
                    distance_m=round(base + b.distance_m, 1),
                    elevation_m=b.elevation_m,
                    gradient_pct=round(gradient * 100, 2),
                    power_w=round(power, 1),
                    speed_kmh=round(speed * 3.6, 1),
                    time_s=round(t, 1),
                    w_balance_kj=round(balance / 1000, 3),
                )
            )

            if gradient > 0.02:
                if current_climb is None:
                    current_climb = {
                        "start": base + a.distance_m,
                        "end": base + b.distance_m,
                        "length": ds,
                        "weighted": gradient * ds,
                        "power": power * ds,
                    }
                else:
                    current_climb["end"] = base + b.distance_m
                    current_climb["length"] += ds
                    current_climb["weighted"] += gradient * ds
                    current_climb["power"] += power * ds
            elif current_climb is not None:
                length = current_climb["length"]
                if length >= 150:
                    climbs.append(
                        Climb(
                            start_m=round(current_climb["start"], 1),
                            end_m=round(current_climb["end"], 1),
                            length_m=round(length, 1),
                            avg_gradient_pct=round(100 * current_climb["weighted"] / length, 2),
                            avg_power_w=round(current_climb["power"] / length, 1),
                        )
                    )
                current_climb = None

    if current_climb is not None and current_climb["length"] >= 150:
        length = current_climb["length"]
        climbs.append(
            Climb(
                start_m=round(current_climb["start"], 1),
                end_m=round(current_climb["end"], 1),
                length_m=round(length, 1),
                avg_gradient_pct=round(100 * current_climb["weighted"] / length, 2),
                avg_power_w=round(current_climb["power"] / length, 1),
            )
        )

    avg_power = work / t if t > 0 else 0.0
    npower = (np_sum / t) ** (1 / 3) if t > 0 else 0.0
    warnings: list[str] = []
    if balance / wp > 0.25:
        warnings.append("Sobra batería: puedes subir la agresividad o el ritmo para aprovechar el W' disponible.")
    if balance <= 1 and params.laps > 1:
        warnings.append("Llegas con el depósito vacío: el reparto está al límite en la última vuelta.")

    return PlanResponse(
        points=out,
        required_avg_power_w=None,
        total_distance_m=round(total_distance * params.laps, 1),
        total_time_s=round(t, 1),
        avg_power_w=round(avg_power, 1),
        normalized_power_w=round(npower, 1),
        w_used_kj=round((wp - balance) / 1000, 2),
        w_end_kj=round(balance / 1000, 2),
        aggressiveness=round(aggressiveness, 3),
        laps=params.laps,
        climbs=climbs,
        warnings=warnings,
    )


def plan(req: PlanRequest) -> PlanResponse:
    route = RouteResponse(
        name=None,
        points=req.points,
        total_distance_m=req.points[-1].distance_m,
        total_ascent_m=0.0,
        total_descent_m=0.0,
        min_elevation_m=min(p.elevation_m for p in req.points),
        max_elevation_m=max(p.elevation_m for p in req.points),
    )

    if req.params.target_time_s:
        # Cálculo inverso: escala de potencia que clava el tiempo objetivo.
        best = None
        best_gap = float("inf")
        lo, hi = 0.55, 1.75
        for _ in range(22):
            mid = (lo + hi) / 2
            result = _simulate(route, req.params, req.params.aggressiveness, scale=mid)
            gap = abs(result.total_time_s - req.params.target_time_s)
            if gap < best_gap:
                best_gap = gap
                best = result
            if result.total_time_s > req.params.target_time_s:
                lo = mid
            else:
                hi = mid
        result = best or _simulate(route, req.params, req.params.aggressiveness)
        result.required_avg_power_w = result.avg_power_w
        if abs(result.total_time_s - req.params.target_time_s) > 5:
            result.warnings.append("El tiempo objetivo no es alcanzable con ese W' y ese reparto: revisa CP, CdA o el W'.")
        return result

    if not req.params.auto_balance:
        return _simulate(route, req.params, req.params.aggressiveness)

    # Búsqueda binaria: la agresividad que deja el depósito a cero al cruzar meta.
    best = None
    best_gap = float("inf")
    lo, hi = 0.0, 1.0
    for _ in range(14):
        mid = (lo + hi) / 2
        result = _simulate(route, req.params, mid)
        gap = result.w_end_kj
        if gap < best_gap:
            best_gap = gap
            best = result
        if gap > 0.05 * (req.params.w_prime_j / 1000):
            lo = mid
        else:
            hi = mid
    return best or _simulate(route, req.params, req.params.aggressiveness)


def simulate_intervals(req) -> "IntervalResponse":
    """Sesión de series con balance de W' (modelo de Skiba).

    Cada bloque tiene repeticiones, duración y potencia de trabajo y de
    recuperación. Se comprueba si el depósito aguanta la sesión completa y
    cuánto margen queda al final.
    """
    from .schemas import BlockSummary, IntervalPoint, IntervalResponse

    cp = req.cp_w
    wp = req.w_prime_j
    tau = req.tau_s
    balance = wp
    t = 0.0
    points: list[IntervalPoint] = []
    summaries: list[BlockSummary] = []
    total_work = 0.0
    min_balance = wp
    feasible = True
    warnings: list[str] = []

    step = 1.0

    for index, block in enumerate(req.blocks):
        work_power = cp * block.power_pct / 100.0
        rec_power = cp * block.recovery_pct / 100.0
        block_min = balance
        block_cost = 0.0

        for _ in range(block.reps):
            # Trabajo
            remaining = block.work_s
            while remaining > 0:
                dt = min(step, remaining)
                remaining -= dt
                t += dt
                total_work += work_power * dt
                if work_power > cp:
                    cost = (work_power - cp) * dt
                    block_cost += cost
                    if cost > balance:
                        feasible = False
                    balance = max(0.0, balance - cost)
                else:
                    balance = wp - (wp - balance) * math.exp(-dt / tau)
                block_min = min(block_min, balance)
                min_balance = min(min_balance, balance)
                points.append(IntervalPoint(time_s=round(t, 1), power_w=round(work_power, 1), w_balance_kj=round(balance / 1000, 3), phase="work"))

            # Recuperación
            remaining = block.recovery_s
            while remaining > 0 and block.recovery_s > 0:
                dt = min(step, remaining)
                remaining -= dt
                t += dt
                total_work += rec_power * dt
                if rec_power > cp:
                    balance = max(0.0, balance - (rec_power - cp) * dt)
                else:
                    balance = wp - (wp - balance) * math.exp(-dt / tau)
                block_min = min(block_min, balance)
                min_balance = min(min_balance, balance)
                points.append(IntervalPoint(time_s=round(t, 1), power_w=round(rec_power, 1), w_balance_kj=round(balance / 1000, 3), phase="recovery"))
            if block.recovery_s > 0:
                # La última recuperación del bloque no se repite fuera de la serie
                pass

        summaries.append(
            BlockSummary(
                index=index + 1,
                reps=block.reps,
                work_s=block.work_s,
                power_w=round(work_power, 1),
                recovery_s=block.recovery_s,
                recovery_w=round(rec_power, 1),
                cost_kj=round(block_cost / 1000, 2),
                min_balance_kj=round(block_min / 1000, 2),
            )
        )

    # Reducir puntos para el gráfico manteniendo la forma
    if len(points) > 900:
        stride = max(1, len(points) // 900)
        points = points[::stride] + [points[-1]]

    if not feasible:
        warnings.append("La sesión no es completable con ese W': el depósito se agota antes de terminar.")
    elif min_balance < 0.1 * wp:
        warnings.append("Llegas al límite en algún punto: margen menor del 10 % de W'.")
    if balance / wp > 0.6:
        warnings.append("Sobra mucho W' al terminar: puedes subir potencia o añadir repeticiones.")

    return IntervalResponse(
        points=points,
        blocks=summaries,
        total_time_s=round(t, 1),
        total_work_kj=round(total_work / 1000, 1),
        min_balance_kj=round(min_balance / 1000, 2),
        feasible=feasible,
        warnings=warnings,
    )
