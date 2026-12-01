#!/usr/bin/env python3
"""
WKO4 Bulk Extractor + DB Importer
Extrae metadatos de los 5,310 archivos WKO4 (2011-2026)
e inserta en la BD cycling_platform para user_id=1 (roval@xfragil.org)
"""

import os, re, json, csv, sys
from pathlib import Path
from datetime import datetime

_DEFAULT_WKO_ROOT = r"C:\Users\jpanerot\OneDrive - azureford\Documentos\WKO5\juan_panero"
WKO_ROOT   = sys.argv[1] if len(sys.argv) > 1 else os.environ.get('WKO_ROOT', _DEFAULT_WKO_ROOT)
OUTPUT_SQL = str(Path(__file__).parent.parent / 'docs' / 'wko4_import.sql')
OUTPUT_CSV = str(Path(__file__).parent.parent / 'docs' / 'wko4_activities.csv')
USER_ID    = 1

# ── helpers ───────────────────────────────────────────────────────────────────

def parse_filename_date(stem: str):
    """Parsea fecha desde nombre de fichero tipo Juan_Panero_2024_01_07_10_03"""
    m = re.search(r'_(\d{4})_(\d{2})_(\d{2})_(\d{2})_(\d{2})', stem)
    if m:
        y, mo, d, h, mi = [int(x) for x in m.groups()]
        try:
            return datetime(y, mo, d, h, mi)
        except ValueError:
            pass
    return None

def binary_to_ascii(data: bytes) -> str:
    return ''.join(chr(b) if 32 <= b < 127 else ' ' for b in data)

def parse_duration(text: str):
    """Devuelve la duración máxima (= workout completo) en segundos."""
    pat = re.compile(r'\b(\d{1,2}):(\d{2}):(\d{2})\.(\d{1,3})\b')
    best = 0
    for h, m, s, _ in pat.findall(text):
        secs = int(h)*3600 + int(m)*60 + int(s)
        if secs > best:
            best = secs
    return best if best > 0 else None

SPORT_MAP = [
    ('Road Cycling',   'Road Cycling'),
    ('Mountain',       'Mountain Bike'),
    ('Triathlon',      'Triathlon'),
    ('Cyclocross',     'Cyclocross'),
    ('Running',        'Running'),
    ('Swimming',       'Swimming'),
    ('Strength',       'Strength'),
    ('IndoorCycling',  'Indoor Cycling'),
    ('VirtualCycling', 'Virtual Cycling'),
]
KNOWN_CHANNELS = [
    'power', 'heartrate', 'cadence', 'speed', 'elevation',
    'balance', 'effectivenessleft', 'smoothnessleft',
    'hrv', 'temperature', 'latitude', 'longitude',
    'frontgear', 'reargear',
]
DEVICE_PAT = re.compile(
    r'\b(EDGE[\s_]\d+\w*|FENIX\w*|FORERUNNER\w*|VENU\w*'
    r'|RALLY\w*|VECTOR\w*|TACX\w*|WAHOO\w*|ELEMNT\w*|ROAM\w*)\b',
    re.IGNORECASE
)

def extract_wko4(fp: Path) -> dict | None:
    try:
        data = fp.read_bytes()
    except Exception:
        return None

    if data[:4] != b'wko4':
        return None  # no es WKO4 válido

    text = binary_to_ascii(data)

    duration = parse_duration(text)

    # laps: cuenta etiquetas únicas "Lap N"
    laps = len(set(re.findall(r'Lap \d+', text)))

    # deporte
    sport = 'Cycling'
    for kw, label in SPORT_MAP:
        if kw in text:
            sport = label
            break

    # dispositivo
    dm = DEVICE_PAT.search(text)
    device = dm.group(0).strip() if dm else None

    # canales disponibles
    channels = [ch for ch in KNOWN_CHANNELS if ch in text]

    return dict(
        duration=duration,
        laps=laps,
        sport=sport,
        device=device,
        channels=channels,
        file_size=len(data),
    )

# ── main ──────────────────────────────────────────────────────────────────────

def main():
    root  = Path(WKO_ROOT)
    files = sorted(root.rglob('*.wko4'))
    total = len(files)
    print(f"Encontrados {total} archivos WKO4\n")

    activities = []
    skipped    = 0

    for i, fp in enumerate(files):
        if i % 500 == 0:
            pct = i * 100 // total
            print(f"  [{pct:3d}%] {i}/{total} procesados, {len(activities)} actividades...", flush=True)

        dt = parse_filename_date(fp.stem)
        if dt is None:
            skipped += 1
            continue

        meta = extract_wko4(fp)
        if meta is None:
            skipped += 1
            continue

        # external_id: lowercase stem, espacios → guiones bajos
        ext_id = fp.stem.lower().replace(' ', '_').replace('#', 'v')
        # nombre legible
        name = (fp.stem
                .replace('Juan_Panero_', '')
                .replace('juan_panero_', '')
                .replace('_', '-')
                .strip())

        activities.append(dict(
            external_id     = ext_id,
            date            = dt.date().isoformat(),
            name            = name,
            activity_type   = meta['sport'],
            moving_time_sec = meta['duration'],
            raw_data        = json.dumps({
                'year'        : dt.year,
                'filename'    : fp.name,
                'file_size_kb': round(meta['file_size'] / 1024, 1),
                'laps'        : meta['laps'],
                'device'      : meta['device'],
                'channels'    : meta['channels'],
            }, ensure_ascii=False),
        ))

    print(f"\nExtracción completa: {len(activities)} actividades | {skipped} omitidos\n")

    # ── CSV ──────────────────────────────────────────────────────────────────
    with open(OUTPUT_CSV, 'w', newline='', encoding='utf-8') as fh:
        cols = ['year','date','name','sport','duration_min','laps','device','channels','file_kb']
        w = csv.DictWriter(fh, fieldnames=cols)
        w.writeheader()
        for a in activities:
            rd = json.loads(a['raw_data'])
            w.writerow({
                'year'        : rd['year'],
                'date'        : a['date'],
                'name'        : a['name'],
                'sport'       : a['activity_type'],
                'duration_min': round(a['moving_time_sec'] / 60, 1) if a['moving_time_sec'] else '',
                'laps'        : rd['laps'],
                'device'      : rd.get('device',''),
                'channels'    : '|'.join(rd['channels']),
                'file_kb'     : rd['file_size_kb'],
            })
    print(f"CSV escrito en: {OUTPUT_CSV}")

    # ── SQL ──────────────────────────────────────────────────────────────────
    def esc(s):
        return str(s).replace("'", "''") if s is not None else ''

    with open(OUTPUT_SQL, 'w', encoding='utf-8') as fh:
        fh.write(f"-- WKO4 Import para roval@xfragil.org (user_id={USER_ID})\n")
        fh.write(f"-- Generado: {datetime.now().isoformat()}\n")
        fh.write(f"-- Total actividades: {len(activities)}\n\n")
        fh.write("BEGIN;\n\n")

        for a in activities:
            dur  = str(a['moving_time_sec']) if a['moving_time_sec'] else 'NULL'
            fh.write(
                f"INSERT INTO activity_records"
                f" (user_id,source,external_id,date,name,activity_type,"
                f"  moving_time_seconds,raw_data,sources,source_external_ids)\n"
                f"VALUES ({USER_ID},'wko4','{esc(a['external_id'])}','{a['date']}',"
                f"        '{esc(a['name'])}','{esc(a['activity_type'])}',{dur},"
                f"        '{esc(a['raw_data'])}'::jsonb,"
                f"        '[\"wko4\"]'::jsonb,"
                f"        '{{\"wko4\":\"{esc(a['external_id'])}\"}}'::jsonb)\n"
                f"ON CONFLICT (user_id,source,external_id) DO UPDATE SET\n"
                f"    name=EXCLUDED.name, date=EXCLUDED.date,\n"
                f"    moving_time_seconds=EXCLUDED.moving_time_seconds,\n"
                f"    raw_data=EXCLUDED.raw_data, synced_at=now();\n\n"
            )

        fh.write("COMMIT;\n")

    print(f"SQL escrito en:  {OUTPUT_SQL}")

    # ── resumen por año ───────────────────────────────────────────────────────
    by_year = {}
    for a in activities:
        y = json.loads(a['raw_data'])['year']
        by_year.setdefault(y, {'count':0, 'hours':0.0})
        by_year[y]['count'] += 1
        if a['moving_time_sec']:
            by_year[y]['hours'] += a['moving_time_sec'] / 3600

    print("\n── RESUMEN POR AÑO ─────────────────────────────────────────────")
    print(f"{'Año':>6} {'Actividades':>12} {'Horas totales':>14}")
    print("-" * 36)
    total_acts = 0
    total_hrs  = 0.0
    for y in sorted(by_year):
        n = by_year[y]['count']
        h = by_year[y]['hours']
        print(f"{y:>6} {n:>12} {h:>14.1f}")
        total_acts += n
        total_hrs  += h
    print("-" * 36)
    print(f"{'TOTAL':>6} {total_acts:>12} {total_hrs:>14.1f}")
    print()

if __name__ == '__main__':
    main()
