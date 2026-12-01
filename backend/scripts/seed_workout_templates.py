"""Siembra la biblioteca de entrenamientos (plantillas globales de ciclismo).

Idempotente: si una plantilla global con el mismo nombre ya existe, actualiza
sus datos en lugar de duplicarla.

Uso (dentro del contenedor backend):
    python scripts/seed_workout_templates.py
    python scripts/seed_workout_templates.py --dry-run   # solo imprime la tabla

Referencia usada para los rangos de vatios: FTP 210 W, FC máx 185 ppm.
FTP = 210 W, zonas: Z1 <115, Z2 118-158, Z3 160-189, Z4 191-221,
Z5 223-252, Z6 254-315, Z7 >315.
"""

import asyncio
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

FTP = 210.0


# ── Helpers de estructura ────────────────────────────────────────────────────

def ph(seconds: int, low: int, high: int) -> dict:
    """Fase por tiempo con objetivo de vatios absolutos."""
    return {
        "duration_type": "time",
        "duration_seconds": seconds,
        "target": {"type": "power_watts", "watts_low": low, "watts_high": high},
    }


def blk(reps: int, work: dict, recovery: dict | None = None) -> dict:
    return {"repetitions": reps, "work": work, "recovery": recovery}


def build(name: str, warmup: dict | None, intervals: list[dict], cooldown: dict | None) -> dict:
    return {"name": name, "warmup": warmup, "intervals": intervals, "cooldown": cooldown}


def _phase_seconds(phase: dict | None) -> int:
    if not phase:
        return 0
    return int(phase.get("duration_seconds") or 0)


def duration_of(structure: dict) -> int:
    total = _phase_seconds(structure.get("warmup"))
    for block in structure.get("intervals") or []:
        reps = int(block.get("repetitions") or 1)
        total += reps * (
            _phase_seconds(block.get("work")) + _phase_seconds(block.get("recovery"))
        )
    total += _phase_seconds(structure.get("cooldown"))
    return total


def _if_of(phase: dict | None) -> float:
    """Intensidad aproximada (vatios medios / FTP) de una fase."""
    if not phase:
        return 0.0
    target = phase.get("target") or {}
    low, high = target.get("watts_low"), target.get("watts_high")
    if low is None or high is None:
        return 0.5
    return ((low + high) / 2.0) / FTP


def estimate_tss(structure: dict) -> float:
    """TSS ≈ Σ (segundos × IF²) / 36, con IF de cada fase."""
    weighted = (_phase_seconds(structure.get("warmup")) * _if_of(structure.get("warmup")) ** 2)
    for block in structure.get("intervals") or []:
        reps = int(block.get("repetitions") or 1)
        for key in ("work", "recovery"):
            phase = block.get(key)
            weighted += reps * _phase_seconds(phase) * _if_of(phase) ** 2
    weighted += _phase_seconds(structure.get("cooldown")) * _if_of(structure.get("cooldown")) ** 2
    return round(weighted / 36.0, 1)


# ── Definición de plantillas ─────────────────────────────────────────────────

Z1 = (95, 115)
Z2 = (125, 160)
Z2_HIGH = (135, 160)
Z3 = (162, 185)
SST = (185, 198)
Z4 = (200, 218)
Z5 = (230, 250)
Z6 = (265, 310)
NEURO = (400, 600)

TEMPLATES: list[dict] = [
    # Recuperación (Z1)
    {
        "name": "Recuperación activa 60'",
        "category": "recovery",
        "description": "Pedaleo suave continuo para mover la pierna y recuperar.",
        "structure": build("Recuperación activa 60'", ph(300, *Z1), [blk(1, ph(3000, *Z1))], ph(300, *Z1)),
    },
    {
        "name": "Recuperación con cadencia 60'",
        "category": "recovery",
        "description": "Z1 con 4 aceleraciones suaves de cadencia (sin carga).",
        "structure": build(
            "Recuperación con cadencia 60'",
            ph(300, *Z1),
            [blk(4, ph(480, *Z1), ph(180, *Z1)), blk(1, ph(360, *Z1))],
            ph(300, *Z1),
        ),
    },
    # Fondo / Endurance (Z2)
    {
        "name": "Fondo Z2 2h",
        "category": "endurance",
        "description": "Base aeróbica continua en Z2, cadencia cómoda 85-95 rpm.",
        "structure": build("Fondo Z2 2h", ph(600, *Z2), [blk(1, ph(6000, *Z2))], ph(600, *Z2)),
    },
    {
        "name": "Fondo Z2 2h30",
        "category": "endurance",
        "description": "Salida larga en Z2 con 3×10' algo más vivos dentro de Z2 alto.",
        "structure": build(
            "Fondo Z2 2h30",
            ph(900, *Z2),
            [blk(1, ph(3600, *Z2)), blk(3, ph(600, *Z2_HIGH), ph(600, *Z2))],
            ph(900, *Z2),
        ),
    },
    {
        "name": "Fondo Z2 3h",
        "category": "endurance",
        "description": "Volumen aeróbico de 3 horas, hidratación y ritmo constante.",
        "structure": build("Fondo Z2 3h", ph(600, *Z2), [blk(1, ph(9600, *Z2))], ph(600, *Z2)),
    },
    {
        "name": "Fondo Z2 4h",
        "category": "endurance",
        "description": "Salida de fondo de 4 horas para construir base y resistencia.",
        "structure": build("Fondo Z2 4h", ph(600, *Z2), [blk(1, ph(13200, *Z2))], ph(600, *Z2)),
    },
    # Tempo (Z3)
    {
        "name": "Tempo 3×15'",
        "category": "tempo",
        "description": "Bloques de tempo con recuperación corta; ritmo sostenido.",
        "structure": build(
            "Tempo 3×15'",
            ph(900, *Z2),
            [blk(3, ph(900, *Z3), ph(300, *Z1))],
            ph(600, *Z2),
        ),
    },
    {
        "name": "Tempo 2×20'",
        "category": "tempo",
        "description": "Dos bloques largos de tempo para trabajar la resistencia al ritmo.",
        "structure": build(
            "Tempo 2×20'",
            ph(900, *Z2),
            [blk(2, ph(1200, *Z3), ph(300, *Z1))],
            ph(600, *Z2),
        ),
    },
    # Sweet Spot
    {
        "name": "Sweet Spot 3×15'",
        "category": "sweet_spot",
        "description": "3×15' justo por debajo del umbral: máximo retorno con carga controlada.",
        "structure": build(
            "Sweet Spot 3×15'",
            ph(900, *Z2),
            [blk(3, ph(900, *SST), ph(300, *Z1))],
            ph(600, *Z2),
        ),
    },
    {
        "name": "Sweet Spot 2×20'",
        "category": "sweet_spot",
        "description": "2×20' en SST con recuperaciones de 5'; sesión clásica de calidad.",
        "structure": build(
            "Sweet Spot 2×20'",
            ph(1200, *Z2),
            [blk(2, ph(1200, *SST), ph(300, *Z1))],
            ph(900, *Z2),
        ),
    },
    # Umbral (FTP)
    {
        "name": "Umbral 2×20'",
        "category": "threshold",
        "description": "2×20' a ritmo FTP con 5' de recuperación entre bloques.",
        "structure": build(
            "Umbral 2×20'",
            ph(1500, *Z2),
            [blk(2, ph(1200, *Z4), ph(300, *Z1))],
            ph(900, *Z2),
        ),
    },
    {
        "name": "Umbral 4×10'",
        "category": "threshold",
        "description": "Cuatro bloques de 10' a umbral con recuperaciones de 4'.",
        "structure": build(
            "Umbral 4×10'",
            ph(1200, *Z2),
            [blk(4, ph(600, *Z4), ph(240, *Z1))],
            ph(600, *Z2),
        ),
    },
    # VO2max
    {
        "name": "VO2max 5×4'",
        "category": "vo2max",
        "description": "5×4' en Z5 con recuperación igual al trabajo; activa la capacidad aeróbica.",
        "structure": build(
            "VO2max 5×4'",
            ph(1500, *Z2),
            [blk(5, ph(240, *Z5), ph(240, *Z1))],
            ph(1080, *Z2),
        ),
    },
    {
        "name": "VO2max 8×3'",
        "category": "vo2max",
        "description": "8×3' a Z5 con 3' de recuperación: mucho tiempo cerca de VO2max.",
        "structure": build(
            "VO2max 8×3'",
            ph(1200, *Z2),
            [blk(8, ph(180, *Z5), ph(180, *Z1))],
            ph(900, *Z2),
        ),
    },
    # Anaeróbico (Z6)
    {
        "name": "Anaeróbico 8×1'",
        "category": "anaerobic",
        "description": "8×1' en Z6 con 3' de recuperación; potencia anaeróbica.",
        "structure": build(
            "Anaeróbico 8×1'",
            ph(1200, *Z2),
            [blk(8, ph(60, *Z6), ph(180, *Z1))],
            ph(900, *Z2),
        ),
    },
    {
        "name": "Anaeróbico 5×2'",
        "category": "anaerobic",
        "description": "5×2' en Z6 con 3' de recuperación; resistencia anaeróbica.",
        "structure": build(
            "Anaeróbico 5×2'",
            ph(1200, *Z2),
            [blk(5, ph(120, *Z6), ph(180, *Z1))],
            ph(900, *Z2),
        ),
    },
    # Sprints / Neuromuscular
    {
        "name": "Sprints 8×15s",
        "category": "sprints",
        "description": "8 sprints de 15s con recuperación completa (4').",
        "structure": build(
            "Sprints 8×15s",
            ph(1200, *Z2),
            [blk(8, ph(15, *NEURO), ph(240, *Z1))],
            ph(600, *Z2),
        ),
    },
    {
        "name": "Sprints 10×10s",
        "category": "sprints",
        "description": "10 aceleraciones de 10s a máxima cadencia, recuperación 3'.",
        "structure": build(
            "Sprints 10×10s",
            ph(1200, *Z2),
            [blk(10, ph(10, *NEURO), ph(180, *Z1))],
            ph(600, *Z2),
        ),
    },
    # Fuerza (cadencia baja)
    {
        "name": "Fuerza 4×10' 55-60 rpm",
        "category": "strength",
        "description": "4×10' sentado a 55-60 rpm en Z3: fuerza específica sin salir de aeróbico.",
        "structure": build(
            "Fuerza 4×10' 55-60 rpm",
            ph(1200, *Z2),
            [blk(4, ph(600, *Z3), ph(180, *Z1))],
            ph(600, *Z2),
        ),
    },
    {
        "name": "Fuerza 8×5' 50-55 rpm",
        "category": "strength",
        "description": "8×5' a 50-55 rpm en Z3 con 2' suaves entre bloques.",
        "structure": build(
            "Fuerza 8×5' 50-55 rpm",
            ph(1200, *Z2),
            [blk(8, ph(300, 165, 190), ph(120, *Z1))],
            ph(600, *Z2),
        ),
    },
    # Simulación de carrera / CX
    {
        "name": "Simulación CX 8×5'",
        "category": "race_sim",
        "description": "8×5' con arranques y cambios de ritmo tipo circuito de ciclocross.",
        "structure": build(
            "Simulación CX 8×5'",
            ph(900, *Z2),
            [blk(8, ph(300, 215, 250), ph(120, *Z1))],
            ph(600, *Z2),
        ),
    },
    {
        "name": "Simulación carrera 5×8'",
        "category": "race_sim",
        "description": "5×8' con ataques y surges, ritmo de carrera en grupo.",
        "structure": build(
            "Simulación carrera 5×8'",
            ph(900, *Z2),
            [blk(5, ph(480, 210, 245), ph(240, *Z1))],
            ph(600, *Z2),
        ),
    },
    # Test
    {
        "name": "Test FTP 20'",
        "category": "test",
        "description": "20' a tope tras 20' de SST y 5' de recuperación; FTP = 95% de la potencia media.",
        "structure": build(
            "Test FTP 20'",
            ph(1200, *Z2),
            [blk(1, ph(1200, *SST)), blk(1, ph(1200, 200, 220), ph(300, *Z1))],
            ph(900, *Z2),
        ),
    },
    {
        "name": "Test MAP 5'",
        "category": "test",
        "description": "Test de 5' a máxima potencia sostenible para estimar MAP/VO2max.",
        "structure": build(
            "Test MAP 5'",
            ph(1500, *Z2),
            [blk(1, ph(300, 270, 340), ph(300, *Z1))],
            ph(900, *Z2),
        ),
    },
]


def prepared_rows() -> list[dict]:
    rows = []
    for tpl in TEMPLATES:
        structure = tpl["structure"]
        rows.append(
            {
                "name": tpl["name"],
                "category": tpl["category"],
                "description": tpl["description"],
                "duration_seconds": duration_of(structure),
                "planned_tss": estimate_tss(structure),
                "structure": structure,
            }
        )
    return rows


async def seed() -> None:
    from sqlalchemy import select

    from app.core.database import AsyncSessionLocal
    # Importar los modelos con FK (users) para que SQLAlchemy resuelva la metadata
    from app.modules.auth.models import User  # noqa: F401
    from app.modules.athletes.models import AthleteProfile  # noqa: F401
    from app.modules.workout_templates.models import WorkoutTemplate

    async with AsyncSessionLocal() as db:
        created = updated = 0
        for row in prepared_rows():
            existing = await db.scalar(
                select(WorkoutTemplate).where(
                    WorkoutTemplate.owner_user_id.is_(None),
                    WorkoutTemplate.name == row["name"],
                )
            )
            if existing is None:
                db.add(
                    WorkoutTemplate(
                        owner_user_id=None,
                        sport_type="cycling",
                        is_active=True,
                        **row,
                    )
                )
                created += 1
            else:
                existing.category = row["category"]
                existing.description = row["description"]
                existing.duration_seconds = row["duration_seconds"]
                existing.planned_tss = row["planned_tss"]
                existing.structure = row["structure"]
                existing.is_active = True
                updated += 1
        await db.commit()
        print(f"Plantillas globales: {created} creadas, {updated} actualizadas")


def main() -> None:
    rows = prepared_rows()
    if "--dry-run" in sys.argv:
        print(f"{'Nombre':42} {'Categoría':12} {'Dur':>6} {'TSS':>6}  Resumen")
        for row in rows:
            minutes = row["duration_seconds"] // 60
            print(
                f"{row['name'][:42]:42} {row['category']:12} {minutes:4} min "
                f"{row['planned_tss']:6.1f}"
            )
        print(f"\nTotal: {len(rows)} plantillas")
        return
    asyncio.run(seed())


if __name__ == "__main__":
    main()
