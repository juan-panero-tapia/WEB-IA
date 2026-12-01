"""
Audita todos los scripts en la carpeta scripts/ buscando rutas absolutas hardcodeadas.
Ejecutar desde cualquier directorio: python scripts/_check_paths.py
"""
import sys, os, re
from pathlib import Path

sys.stdout.reconfigure(encoding='utf-8', errors='replace')

# Siempre escanea la carpeta donde vive este script (scripts/)
scripts_dir = str(Path(__file__).resolve().parent)
files = [f for f in os.listdir(scripts_dir)]

hardcoded = re.compile(r'[A-Z]:\\|C:/|Users.*opencode|OneDrive', re.IGNORECASE)
file_pattern = re.compile(r'__file__|Path\(__file__\)')

for fname in sorted(files):
    path = os.path.join(scripts_dir, fname)
    if not os.path.isfile(path):
        continue
    with open(path, encoding='utf-8', errors='replace') as f:
        lines = f.readlines()

    hc_lines = [(i+1, l.rstrip()) for i, l in enumerate(lines) if hardcoded.search(l)]
    has_portable = any(file_pattern.search(l) for l in lines)

    if hc_lines:
        status = 'PROBLEMA'
    elif has_portable:
        status = 'OK-portable'
    else:
        status = 'SIN-rutas'

    print(f'[{status}] {fname}')
    for lineno, content in hc_lines:
        print(f'  L{lineno}: {content[:120]}')
