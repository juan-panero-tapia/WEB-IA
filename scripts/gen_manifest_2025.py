import csv
import sys
from pathlib import Path

YEAR = sys.argv[1] if len(sys.argv) > 1 else '2025'

SRC = Path(r'C:\Users\jpanerot\OneDrive - azureford\@juan\opencode\web_ia\academia\entrenos\garmin_zip_streams_manifest.csv')
DST = Path(rf'C:\Users\jpanerot\OneDrive - azureford\@juan\opencode\web_ia\scripts\garmin_manifest_{YEAR}.csv')
HOST_STREAMS_ROOT = r'C:\Users\jpanerot\OneDrive - azureford\@juan\opencode\web_ia\academia\entrenos\garmin_zip_streams'
CONTAINER_STREAMS = '/workspace/garmin_zip_streams'

rows = []
with open(SRC, newline='', encoding='utf-8-sig') as f:
    reader = csv.DictReader(f)
    for row in reader:
        if not row.get('activity_start', '').startswith(f'{YEAR}-'):
            continue
        csv_gz = row['output_csv_gz']
        rel = csv_gz.replace(HOST_STREAMS_ROOT, '').replace('\\', '/')
        row['output_csv_gz'] = CONTAINER_STREAMS + rel
        rows.append(row)

with open(DST, 'w', newline='', encoding='utf-8') as f:
    writer = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
    writer.writeheader()
    writer.writerows(rows)
print(f'Written {len(rows)} rows to {DST}')
