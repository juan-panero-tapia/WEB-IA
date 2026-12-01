"""
Extrae datos estructurados del WKO4: actividades, rangos, potencias pico, duraciones.
"""
import struct
import re
import os
import sys
from pathlib import Path

_DEFAULT_WKO4 = r'C:\Users\jpanerot\OneDrive - azureford\Documentos\WKO5\juan_panero\2024\Juan_Panero_2024_01_07_10_03.wko4'
path = sys.argv[1] if len(sys.argv) > 1 else os.environ.get('WKO4_FILE', _DEFAULT_WKO4)
out  = str(Path(__file__).parent.parent / 'docs' / 'wko4_structured.txt')

with open(path, 'rb') as f:
    data = f.read()

lines = []
lines.append('WKO4 STRUCTURED DATA EXTRACTION')
lines.append(f'File: {os.path.basename(path)}  Size: {len(data):,} bytes')
lines.append('=' * 70)

# Buscar todos los patrones de nombres de ranges/laps/workouts
lines.append('\n=== ACTIVIDADES / WORKOUTS / RANGES DETECTADOS ===')
label_pat = re.compile(rb'(Entire Workout|Lap \d+|range\d+|Peak [^|]{3,30})')
for m in label_pat.finditer(data):
    label = m.group().decode('ascii', errors='replace')
    offset = m.start()
    # Contexto: 120 bytes alrededor
    ctx = data[max(0, offset-4):offset+80]
    ctx_str = ' '.join(f'{b:02x}' for b in ctx)
    lines.append(f'\n  [{offset:7d}] >>> {label}')
    lines.append(f'           hex: {ctx_str}')
    # Intentar leer floats cerca de ahi
    floats_near = []
    for j in range(max(0, offset-40), min(len(data), offset+120), 4):
        try:
            v = struct.unpack_from('<d', data, j)[0]  # double 64-bit
            if 0 < abs(v) < 1e8 and not (v > 1e300):
                floats_near.append(f'@{j}:{v:.4f}')
        except:
            pass
    if floats_near:
        lines.append(f'           doubles nearby: {" | ".join(floats_near[:8])}')

# Buscar valores de "calculatePowerMetrics" - deberian tener TSS, IF, NP, etc.
lines.append('\n\n=== calculatePowerMetrics ENTRADAS ===')
pm_pat = re.compile(rb'calculatePowerMetrics\|(\w+)')
for m in pm_pat.finditer(data):
    offset = m.start()
    seg_name = m.group(1).decode('ascii', errors='replace')
    # Leer los siguientes 200 bytes buscando strings numericas y doubles
    chunk = data[offset:offset+300]
    # Strings legibles en el chunk
    str_matches = re.findall(rb'[\x20-\x7e]{3,}', chunk)
    readable = [s.decode('ascii', errors='replace') for s in str_matches[:8]]
    # Doubles en el chunk
    doubles = []
    for j in range(0, min(200, len(chunk)-8), 4):
        try:
            v = struct.unpack_from('<d', chunk, j)[0]
            if 0 < v < 1e6 and not (v > 1e300):
                doubles.append(f'{v:.4f}')
        except:
            pass
    lines.append(f'\n  [{offset:7d}] {seg_name}:')
    lines.append(f'    strings: {readable}')
    lines.append(f'    doubles: {doubles[:12]}')

# Buscar los bestpower con sus duraciones
lines.append('\n\n=== BEST POWER CURVE (MMP) ===')
bp_pat = re.compile(rb'bestpower(\d+)')
seen_durations = set()
for m in bp_pat.finditer(data):
    dur_s = int(m.group(1))
    if dur_s in seen_durations:
        continue
    seen_durations.add(dur_s)
    offset = m.start()
    # Buscar doubles antes del nombre del bestpower (suelen estar antes)
    chunk_before = data[max(0, offset-80):offset]
    doubles_before = []
    for j in range(0, len(chunk_before)-8, 4):
        try:
            v = struct.unpack_from('<d', chunk_before, j)[0]
            if 50 < v < 2500 and not (v > 1e300):  # rango de potencia ciclismo
                doubles_before.append(f'{v:.1f}W')
        except:
            pass
    # También después
    chunk_after = data[offset:offset+100]
    doubles_after = []
    for j in range(0, len(chunk_after)-8, 4):
        try:
            v = struct.unpack_from('<d', chunk_after, j)[0]
            if 50 < v < 2500 and not (v > 1e300):
                doubles_after.append(f'{v:.1f}W')
        except:
            pass
    lines.append(f'  bestpower{dur_s:5d}s ({dur_s//60:4d}min{dur_s%60:02d}s): '
                 f'before={doubles_before[:4]}  after={doubles_after[:4]}')

# Buscar todas las "Road Bike|NNNN|..." con sus valores numericos
lines.append('\n\n=== SEGMENTOS "Road Bike|...|..." ===')
rb_pat = re.compile(rb'Road Bike\|(\d+)\|(\d+)')
for m in rb_pat.finditer(data):
    offset = m.start()
    n1 = int(m.group(1))
    n2 = int(m.group(2))
    # n1 podria ser duracion en segundos
    dur_h = n1 / 3600
    full_str = data[offset:offset+80]
    readable = re.findall(rb'[\x20-\x7e]{3,}', full_str)
    ctx = [s.decode('ascii', errors='replace') for s in readable]
    lines.append(f'  [{offset:7d}] Road Bike|{n1}|{n2}  ({dur_h:.2f}h)  ctx={ctx}')

# Buscar frecuencias cardiacas (40-250 bpm) en bloques de uint16
lines.append('\n\n=== MUESTRA: ANALISIS DE CANALES DE DATOS ===')
# Buscar despues de la palabra "heartrate" o "power"
for keyword in [b'heartrate', b'power', b'cadence', b'speed']:
    kw_offsets = [m.start() for m in re.finditer(re.escape(keyword), data)][:3]
    for koff in kw_offsets:
        chunk = data[koff:koff+200]
        doubles_here = []
        for j in range(0, min(180, len(chunk)-8), 4):
            try:
                v = struct.unpack_from('<d', chunk, j)[0]
                if 0 < v < 3000 and not (v > 1e300):
                    doubles_here.append(f'{v:.3f}')
            except:
                pass
        if doubles_here:
            lines.append(f'  [{koff:7d}] {keyword.decode()}: {doubles_here[:10]}')

with open(out, 'w', encoding='utf-8') as f:
    f.write('\n'.join(lines))

print(f'OK - {len(lines)} lineas -> {out}')
