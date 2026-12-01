import struct, re, sys, os
from pathlib import Path

_DEFAULT_WKO4 = r'C:\Users\jpanerot\OneDrive - azureford\Documentos\WKO5\juan_panero\2024\Juan_Panero_2024_01_07_10_03.wko4'
path = sys.argv[1] if len(sys.argv) > 1 else os.environ.get('WKO4_FILE', _DEFAULT_WKO4)
out  = str(Path(__file__).parent.parent / 'docs' / 'wko4_analysis.txt')

with open(path, 'rb') as f:
    data = f.read()

lines = []
lines.append(f'Tamano: {len(data):,} bytes ({len(data)/1024/1024:.2f} MB)')
lines.append(f'Header hex (32b): {data[:32].hex()}')
lines.append(f'Header repr (64b): {repr(data[:64])}')
lines.append('')

lines.append('=== FIRMA DEL ARCHIVO ===')
for i in range(0, 32, 4):
    chunk = data[i:i+4]
    lines.append(f'  offset {i:3d}: {chunk.hex()}  {repr(chunk)}')
lines.append('')

# Buscar strings ASCII printable de >5 caracteres
lines.append('=== STRINGS ASCII LEGIBLES (>5 chars, max 200) ===')
pattern = rb'[ -~]{5,}'
matches = re.findall(pattern, data)
count = 0
for m in matches:
    try:
        s = m.decode('ascii').strip()
        if s:
            lines.append(repr(s))
            count += 1
            if count >= 200:
                break
    except:
        pass
lines.append(f'-- Total ASCII strings: {len(matches)} --')
lines.append('')

# Buscar strings UTF-16 LE
lines.append('=== STRINGS UTF-16 LE (>4 chars, max 100) ===')
pattern16 = re.compile(b'(?:[\x20-\x7e]\x00){4,}')
matches16 = pattern16.findall(data)
count16 = 0
for m in matches16:
    try:
        s = m.decode('utf-16-le').strip()
        if s:
            lines.append(repr(s))
            count16 += 1
            if count16 >= 100:
                break
    except:
        pass
lines.append(f'-- Total UTF-16 strings: {len(matches16)} --')
lines.append('')

# Buscar posibles valores float (potencia, FC, cadencia)
lines.append('=== MUESTRA DE FLOATS (posiciones 1000-1100) ===')
for i in range(1000, 1100, 4):
    try:
        v = struct.unpack_from('<f', data, i)[0]
        if 0 < v < 2000:  # Rango razonable para datos ciclismo
            lines.append(f'  offset {i}: {v:.2f}')
    except:
        pass

with open(out, 'w', encoding='utf-8') as f:
    f.write('\n'.join(lines))

print('OK - guardado en wko4_analysis.txt')
