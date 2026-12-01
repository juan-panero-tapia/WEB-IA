"""
Batch downloader: descarga streams segundo a segundo de TODAS las actividades
de Intervals.icu que no tengan ya un archivo local de streams.

Uso:
  python download_all_streams.py [--oldest YYYY-MM-DD]

Salida: cycling-data/@entrenos/{date}_{name}_streams.csv  (JSON dentro)
"""

import base64
import json
import re
import subprocess
import sys
import time
from datetime import date, datetime
from pathlib import Path

# ── Configuración ──────────────────────────────────────────────────────────────
ATHLETE_ID   = 'i214383'
API_KEY      = '5bqfycfsxo0kqnigd3xkejxuf'
BASE         = 'https://intervals.icu/api/v1'
AUTH_HEADER  = 'Basic ' + base64.b64encode(f'API_KEY:{API_KEY}'.encode()).decode()
OUT_DIR      = Path(__file__).parent.parent / 'cycling-data' / '@entrenos'
STREAM_TYPES = 'time,watts,heartrate,cadence,distance,altitude,velocity_smooth,temp'
DELAY_S      = 0.4   # pausa entre peticiones (cortesía con la API)
OLDEST       = '2023-01-01'   # límite histórico
NEWEST       = date.today().isoformat()
# ──────────────────────────────────────────────────────────────────────────────


def slugify(text: str) -> str:
    text = re.sub(r'[^A-Za-z0-9]+', '_', text.strip())
    return text.strip('_') or 'activity'


def ps_get(url: str):
    """Llama a la URL usando PowerShell (fiable detrás de proxy corporativo)."""
    ps = (
        "$ProgressPreference='SilentlyContinue'; "
        f"$headers=@{{Authorization='{AUTH_HEADER}'}}; "
        "$r=Invoke-RestMethod "
        f"-Uri '{url}' "
        "-Headers $headers -Method Get -TimeoutSec 120; "
        "$r | ConvertTo-Json -Depth 100"
    )
    result = subprocess.run(
        ['powershell', '-NoProfile', '-Command', ps],
        capture_output=True, text=True, encoding='utf-8', errors='replace',
        timeout=200,
    )
    if result.returncode != 0:
        raise RuntimeError(result.stderr.strip() or result.stdout.strip() or 'PS error')
    out = result.stdout.strip()
    if not out:
        return []
    return json.loads(out)


def try_python(url: str):
    """Intenta con requests; si falla por DNS/proxy usa PowerShell."""
    try:
        import requests
        r = requests.get(url, auth=('API_KEY', API_KEY), timeout=60)
        r.raise_for_status()
        return r.json()
    except Exception:
        return ps_get(url)


def get_activities() -> list:
    print(f'  Descargando lista de actividades {OLDEST} -> {NEWEST} ...')
    url = f'{BASE}/athlete/{ATHLETE_ID}/activities?oldest={OLDEST}&newest={NEWEST}'
    all_acts = try_python(url)
    rides = [a for a in all_acts if a.get('type') == 'Ride']
    rides.sort(key=lambda a: a.get('start_date_local', ''))
    return rides


def existing_stream_files() -> set:
    return {f.name for f in OUT_DIR.glob('*_streams.csv')}


def expected_filename(act: dict) -> str:
    act_date = str(act.get('start_date_local', ''))[:10]
    name     = act.get('name', 'activity')
    return f'{act_date}_{slugify(name)}_streams.csv'


def download_stream(act: dict) -> bool:
    act_id   = act['id']
    url      = f'{BASE}/activity/{act_id}/streams?types={STREAM_TYPES}'
    fname    = expected_filename(act)
    out_path = OUT_DIR / fname
    try:
        payload = try_python(url)
        out_path.write_text(json.dumps(payload), encoding='utf-8')
        return True
    except Exception as e:
        print(f'      ERROR: {e}')
        return False


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    # Argumento --oldest opcional
    oldest_override = None
    for i, arg in enumerate(sys.argv[1:]):
        if arg == '--oldest' and i + 1 < len(sys.argv[1:]):
            oldest_override = sys.argv[i + 2]
    if oldest_override:
        global OLDEST
        OLDEST = oldest_override

    print('=' * 60)
    print('  Batch stream downloader - Intervals.icu')
    print(f'  Rango: {OLDEST} -> {NEWEST}')
    print('=' * 60)

    rides   = get_activities()
    existing = existing_stream_files()

    print(f'\n  Total rides en Intervals: {len(rides)}')
    print(f'  Streams locales ya descargados: {len(existing)}')

    # Determinar cuáles faltan
    missing = []
    for act in rides:
        fname = expected_filename(act)
        if fname not in existing:
            missing.append(act)

    print(f'  Streams FALTANTES a descargar: {len(missing)}\n')

    if not missing:
        print('  OK Todos los streams ya estan descargados. Nada que hacer.')
        return

    ok = err = 0
    t0 = time.time()
    for i, act in enumerate(missing, 1):
        act_date = str(act.get('start_date_local', ''))[:10]
        act_name = act.get('name', 'activity')
        act_id   = act.get('id', '?')
        fname    = expected_filename(act)
        pct      = i / len(missing) * 100
        elapsed  = time.time() - t0
        eta      = (elapsed / i) * (len(missing) - i) if i > 1 else 0

        print(f'  [{i:3d}/{len(missing)}  {pct:5.1f}%  ETA {eta/60:.1f}min]  '
              f'{act_date}  {act_name[:40]:<40}  id={act_id}')

        success = download_stream(act)
        if success:
            ok  += 1
            print(f'      OK {fname}')
        else:
            err += 1

        time.sleep(DELAY_S)

    elapsed_total = time.time() - t0
    print('\n' + '=' * 60)
    print(f'  Completado en {elapsed_total/60:.1f} min')
    print(f'  OK Descargados: {ok}')
    print(f'  ERR Errores:    {err}')
    total_streams = len(list(OUT_DIR.glob('*_streams.csv')))
    print(f'  Total streams en disco: {total_streams}')
    print('=' * 60)


if __name__ == '__main__':
    main()
