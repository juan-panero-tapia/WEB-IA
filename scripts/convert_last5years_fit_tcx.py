from __future__ import annotations

import argparse
import csv
import re
import sys
import xml.etree.ElementTree as ET
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

try:
    from fitparse import FitFile
except ImportError:
    FitFile = None


TCX_NS = {
    "tcx": "http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2",
}

CSV_FIELDS = [
    "timestamp",
    "elapsed_s",
    "distance_m",
    "altitude_m",
    "speed_m_s",
    "heart_rate_bpm",
    "cadence_rpm",
    "power_w",
    "temperature_c",
    "latitude",
    "longitude",
]

MANIFEST_FIELDS = [
    "source_file",
    "format",
    "activity_start",
    "sport",
    "rows",
    "output_csv",
]


def default_since() -> date:
    today = date.today()
    try:
        return today.replace(year=today.year - 5)
    except ValueError:
        return today.replace(month=2, day=28, year=today.year - 5)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Convert FIT/TCX exports from the last 5 years into per-activity CSV streams.",
    )
    parser.add_argument("--source", required=True, help="Folder with .fit and/or .tcx files")
    parser.add_argument("--out", default=str(Path(__file__).resolve().parents[1] / "academia" / "entrenos"), help="Output folder")
    parser.add_argument("--since", default=default_since().isoformat(), help="Include activities on/after YYYY-MM-DD")
    return parser.parse_args()


def slugify(value: str) -> str:
    value = re.sub(r"[^A-Za-z0-9]+", "_", value.strip())
    return value.strip("_") or "activity"


def parse_iso_datetime(value: str | None) -> datetime | None:
    if not value:
        return None
    value = value.strip()
    if value.endswith("Z"):
        value = value[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(value)
    except ValueError:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def local_name(tag: str) -> str:
    return tag.split("}", 1)[-1]


def first_child_text_by_name(element: ET.Element, names: set[str]) -> str | None:
    for child in element.iter():
        if local_name(child.tag) in names and child.text:
            return child.text.strip()
    return None


def to_float(value: object) -> float | None:
    if value in (None, ""):
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def to_int(value: object) -> int | None:
    number = to_float(value)
    if number is None:
        return None
    return int(round(number))


def write_activity_csv(out_dir: Path, activity_start: datetime, source_stem: str, rows: list[dict[str, object]]) -> Path:
    out_name = f"{activity_start.strftime('%Y-%m-%d_%H%M%S')}_{slugify(source_stem)}_streams.csv"
    out_path = out_dir / out_name
    with out_path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=CSV_FIELDS)
        writer.writeheader()
        writer.writerows(rows)
    return out_path


def parse_tcx_file(path: Path) -> tuple[datetime | None, str, list[dict[str, object]]]:
    root = ET.parse(path).getroot()
    activity = root.find(".//tcx:Activity", TCX_NS)
    sport = activity.get("Sport", "Unknown") if activity is not None else "Unknown"
    rows: list[dict[str, object]] = []
    start_dt: datetime | None = None

    for trackpoint in root.findall(".//tcx:Trackpoint", TCX_NS):
        ts = parse_iso_datetime(first_child_text_by_name(trackpoint, {"Time"}))
        if ts is None:
            continue
        if start_dt is None:
            start_dt = ts
        elapsed_s = int((ts - start_dt).total_seconds()) if start_dt else 0
        row = {
            "timestamp": ts.isoformat(),
            "elapsed_s": elapsed_s,
            "distance_m": to_float(first_child_text_by_name(trackpoint, {"DistanceMeters"})),
            "altitude_m": to_float(first_child_text_by_name(trackpoint, {"AltitudeMeters"})),
            "speed_m_s": to_float(first_child_text_by_name(trackpoint, {"Speed"})),
            "heart_rate_bpm": to_int(first_child_text_by_name(trackpoint, {"Value"})),
            "cadence_rpm": to_int(first_child_text_by_name(trackpoint, {"Cadence", "RunCadence"})),
            "power_w": to_int(first_child_text_by_name(trackpoint, {"Watts"})),
            "temperature_c": to_float(first_child_text_by_name(trackpoint, {"Temp", "Temperature"})),
            "latitude": to_float(first_child_text_by_name(trackpoint, {"LatitudeDegrees"})),
            "longitude": to_float(first_child_text_by_name(trackpoint, {"LongitudeDegrees"})),
        }
        rows.append(row)

    return start_dt, sport, rows


def semicircles_to_degrees(value: object) -> float | None:
    number = to_float(value)
    if number is None:
        return None
    return number * (180.0 / 2147483648.0)


def parse_fit_file(path: Path) -> tuple[datetime | None, str, list[dict[str, object]]]:
    if FitFile is None:
        raise RuntimeError("FIT support requires 'fitparse'. Install it with: python -m pip install fitparse")

    fit = FitFile(str(path))
    rows: list[dict[str, object]] = []
    start_dt: datetime | None = None
    sport = "Unknown"

    for message in fit.get_messages():
        if message.name == "session" and sport == "Unknown":
            fields = {field.name: field.value for field in message}
            if fields.get("sport"):
                sport = str(fields["sport"])
        if message.name != "record":
            continue

        fields = {field.name: field.value for field in message}
        ts_value = fields.get("timestamp")
        if isinstance(ts_value, datetime):
            ts = ts_value if ts_value.tzinfo else ts_value.replace(tzinfo=timezone.utc)
            ts = ts.astimezone(timezone.utc)
        else:
            ts = parse_iso_datetime(str(ts_value) if ts_value else None)
        if ts is None:
            continue
        if start_dt is None:
            start_dt = ts

        rows.append(
            {
                "timestamp": ts.isoformat(),
                "elapsed_s": int((ts - start_dt).total_seconds()),
                "distance_m": to_float(fields.get("distance")),
                "altitude_m": to_float(fields.get("altitude")),
                "speed_m_s": to_float(fields.get("speed")),
                "heart_rate_bpm": to_int(fields.get("heart_rate")),
                "cadence_rpm": to_int(fields.get("cadence")),
                "power_w": to_int(fields.get("power")),
                "temperature_c": to_float(fields.get("temperature")),
                "latitude": semicircles_to_degrees(fields.get("position_lat")),
                "longitude": semicircles_to_degrees(fields.get("position_long")),
            }
        )

    return start_dt, sport, rows


def convert_file(path: Path, out_dir: Path, since_date: date) -> dict[str, object] | None:
    suffix = path.suffix.lower()
    if suffix == ".tcx":
        start_dt, sport, rows = parse_tcx_file(path)
        file_format = "tcx"
    elif suffix == ".fit":
        start_dt, sport, rows = parse_fit_file(path)
        file_format = "fit"
    else:
        return None

    if start_dt is None or not rows or start_dt.date() < since_date:
        return None

    out_path = write_activity_csv(out_dir, start_dt, path.stem, rows)
    return {
        "source_file": str(path),
        "format": file_format,
        "activity_start": start_dt.isoformat(),
        "sport": sport,
        "rows": len(rows),
        "output_csv": str(out_path),
    }


def main() -> int:
    args = parse_args()
    source_dir = Path(args.source)
    out_dir = Path(args.out)
    since_date = datetime.fromisoformat(args.since).date()

    if not source_dir.exists():
        print(f"Source folder not found: {source_dir}", file=sys.stderr)
        return 1

    out_dir.mkdir(parents=True, exist_ok=True)
    manifest_rows: list[dict[str, object]] = []
    errors: list[str] = []

    files = sorted(list(source_dir.rglob("*.fit")) + list(source_dir.rglob("*.tcx")))
    for file_path in files:
        try:
            result = convert_file(file_path, out_dir, since_date)
        except Exception as exc:
            errors.append(f"{file_path}: {exc}")
            continue
        if result is not None:
            manifest_rows.append(result)

    manifest_path = out_dir / "last5years_manifest.csv"
    with manifest_path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=MANIFEST_FIELDS)
        writer.writeheader()
        writer.writerows(manifest_rows)

    print(f"Converted: {len(manifest_rows)}")
    print(f"Manifest: {manifest_path}")
    if errors:
        print("Errors:")
        for error in errors:
            print(f"- {error}")
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
