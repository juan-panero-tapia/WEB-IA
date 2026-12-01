"""
Analisis profundo del archivo WKO4 de Juan Panero.
Busca todos los metadatos y datos estructurados que sean legibles.
"""
import struct
import re
import os
import sys
from pathlib import Path

_DEFAULT_WKO4 = r'C:\Users\jpanerot\OneDrive - azureford\Documentos\WKO5\juan_panero\2024\Juan_Panero_2024_01_07_10_03.wko4'
path = sys.argv[1] if len(sys.argv) > 1 else os.environ.get('WKO4_FILE', _DEFAULT_WKO4)
out  = str(Path(__file__).parent.parent / 'docs' / 'wko4_deep.txt')

with open(path, 'rb') as f:
    data = f.read()

lines = []
SIZE = len(data)

# ── 1. Header ────────────────────────────────────────────────────────────────
lines.append('=' * 70)
lines.append('WKO4 FILE DEEP ANALYSIS')
lines.append(f'File: {os.path.basename(path)}')
lines.append(f'Size: {SIZE:,} bytes ({SIZE/1024:.1f} KB)')
lines.append('=' * 70)

# ── 2. Buscar TODAS las strings legibles con su offset ───────────────────────
lines.append('\n--- STRINGS LEGIBLES CON OFFSET ---')
pattern = re.compile(rb'[\x20-\x7e]{4,}')
for m in pattern.finditer(data):
    s = m.group().decode('ascii', errors='replace').strip()
    if len(s) >= 4 and not s.startswith("'") and any(c.isalpha() for c in s):
        lines.append(f'  [{m.start():7d}]  {repr(s)}')

# ── 3. Buscar fechas en formato ISO ─────────────────────────────────────────
lines.append('\n--- FECHAS ISO ----')
date_pat = re.compile(rb'\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}')
for m in date_pat.finditer(data):
    lines.append(f'  [{m.start():7d}]  {m.group().decode()}')

# ── 4. Buscar numeros de 4 bytes que parezcan valores de ciclismo ───────────
lines.append('\n--- VALORES NUMERICOS INTERESANTES (int32 y float32) ---')
for i in range(0, min(50000, SIZE - 4), 1):
    try:
        v_int = struct.unpack_from('<I', data, i)[0]
        v_float = struct.unpack_from('<f', data, i)[0]
        # FTP / NP / potencia: 100-500
        if 100 <= v_int <= 500:
            ctx = repr(data[max(0,i-8):i+12])
            lines.append(f'  [{i:7d}] INT32={v_int:5d}  ctx={ctx}')
        # Duracion en segundos: 1800-25200 (30min a 7h)
        elif 1800 <= v_int <= 25200:
            ctx = repr(data[max(0,i-4):i+8])
            lines.append(f'  [{i:7d}] DURATION={v_int}s = {v_int/3600:.2f}h  ctx={ctx}')
        # TSS: 20-500
        elif 20 <= v_float <= 500 and abs(v_float - round(v_float, 1)) < 0.01:
            ctx = repr(data[max(0,i-4):i+8])
            lines.append(f'  [{i:7d}] FLOAT={v_float:.2f}  ctx={ctx}')
    except:
        pass

# ── 5. Seccion de datos numericos de los primeros 2000 bytes ─────────────────
lines.append('\n--- DUMP DETALLADO PRIMEROS 1500 BYTES ---')
for i in range(0, min(1500, SIZE), 16):
    chunk = data[i:i+16]
    hex_str = ' '.join(f'{b:02x}' for b in chunk)
    asc_str = ''.join(chr(b) if 32 <= b < 127 else '.' for b in chunk)
    # Ints
    ints = []
    for j in range(0, len(chunk)-3, 4):
        try:
            v = struct.unpack_from('<i', chunk, j)[0]
            ints.append(str(v))
        except:
            ints.append('?')
    lines.append(f'  {i:6d}: {hex_str:<48}  |{asc_str}|  ints:{",".join(ints)}')

# ── 6. Buscar bloques de datos numericos compactos (posibles time-series) ───
lines.append('\n--- ANALISIS DE BLOQUES (buscando series temporales) ---')
# Buscar secuencias de valores que parezcan potencia (80-400W)
consecutive = 0
start_block = -1
power_values = []
for i in range(0, SIZE - 4, 2):
    try:
        v = struct.unpack_from('<H', data, i)[0]  # uint16
        if 50 <= v <= 600:
            if consecutive == 0:
                start_block = i
            consecutive += 1
            if consecutive <= 20:
                power_values.append(v)
        else:
            if consecutive >= 8:
                lines.append(f'  Bloque uint16 [{start_block}..{i}] len={consecutive} primeros={power_values[:10]}')
            consecutive = 0
            power_values = []
    except:
        consecutive = 0

with open(out, 'w', encoding='utf-8') as f:
    f.write('\n'.join(lines))

print(f'Guardado en {out}')
print(f'Lineas generadas: {len(lines)}')
