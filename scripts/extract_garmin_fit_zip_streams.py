from __future__ import annotations

import argparse
import csv
import gzip
import re
import struct
import sys
import zipfile
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import cast

FIT_EPOCH = datetime(1989, 12, 31, tzinfo=timezone.utc)

CSV_FIELDS = [
    "timestamp",
    "elapsed_s",
    "observed",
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
    "zip_file",
    "zip_entry",
    "activity_start",
    "activity_end",
    "sport",
    "observed_rows",
    "second_rows",
    "missing_seconds",
    "output_csv_gz",
]

SPORT_MAP = {
    0: "generic",
    1: "running",
    2: "cycling",
    3: "transition",
    4: "fitness_equipment",
    5: "swimming",
    6: "basketball",
    7: "soccer",
    8: "tennis",
    9: "american_football",
    10: "training",
    11: "walking",
    12: "cross_country_skiing",
    13: "alpine_skiing",
    14: "snowboarding",
    15: "rowing",
    16: "mountaineering",
    17: "hiking",
    18: "multisport",
    19: "paddling",
    254: "all",
}

BASE_TYPE_INFO = {
    0: ("B", 1, 0xFF),
    1: ("b", 1, 0x7F),
    2: ("B", 1, 0xFF),
    7: ("s", 1, None),
    10: ("B", 1, 0),
    13: ("B", 1, None),
    131: ("h", 2, 0x7FFF),
    132: ("H", 2, 0xFFFF),
    133: ("i", 4, 0x7FFFFFFF),
    134: ("I", 4, 0xFFFFFFFF),
    136: ("f", 4, None),
    137: ("d", 8, None),
    139: ("H", 2, 0),
    140: ("I", 4, 0),
    142: ("q", 8, 0x7FFFFFFFFFFFFFFF),
    143: ("Q", 8, 0xFFFFFFFFFFFFFFFF),
    144: ("Q", 8, 0),
}


@dataclass
class FieldDef:
    number: int
    size: int
    base_type: int


@dataclass
class MessageDef:
    global_id: int
    endian: str
    fields: list[FieldDef]
    developer_sizes: list[int]


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Extract Garmin FIT streams from annual ZIP archives.")
    parser.add_argument("--docs", default=str(Path(__file__).resolve().parents[1] / "docs"), help="Folder containing annual ZIP files")
    parser.add_argument("--out", default=str(Path(__file__).resolve().parents[1] / "academia" / "entrenos" / "garmin_zip_streams"), help="Output folder for per-activity csv.gz files")
    parser.add_argument("--manifest", default=str(Path(__file__).resolve().parents[1] / "academia" / "entrenos" / "garmin_zip_streams_manifest.csv"), help="Manifest CSV path")
    parser.add_argument("--limit", type=int, default=None, help="Process only the first N activities")
    return parser.parse_args()


def slugify(value: str) -> str:
    value = re.sub(r"[^A-Za-z0-9]+", "_", value.strip())
    return value.strip("_") or "activity"


def strip_double_suffix(name: str) -> str:
    lower = name.lower()
    if lower.endswith(".fit.gz"):
        return name[:-7]
    if lower.endswith(".gz"):
        return name[:-3]
    return Path(name).stem


def fit_datetime(value: object) -> datetime | None:
    number = first_numeric_value(value)
    if number is None:
        return None
    return FIT_EPOCH + timedelta(seconds=int(number))


def semicircles_to_degrees(value: object) -> float | None:
    number = first_numeric_value(value)
    if number is None:
        return None
    return float(number) * (180.0 / 2147483648.0)


def collapse_singleton(value: object) -> object:
    if isinstance(value, (list, tuple)) and len(value) == 1:
        return collapse_singleton(value[0])
    return value


def first_numeric_value(value: object) -> float | int | None:
    value = collapse_singleton(value)
    if value is None:
        return None
    if isinstance(value, (list, tuple)):
        for item in value:
            number = first_numeric_value(item)
            if number is not None:
                return number
        return None
    if isinstance(value, bool):
        return int(value)
    if isinstance(value, (int, float)):
        return value
    if isinstance(value, str):
        try:
            return float(value)
        except ValueError:
            return None
    return None


def scaled_numeric(value: object, factor: float = 1.0, offset: float = 0.0) -> float | None:
    number = first_numeric_value(value)
    if number is None:
        return None
    return float(number) * factor + offset


def rounded_int(value: object) -> int | None:
    number = first_numeric_value(value)
    if number is None:
        return None
    return int(round(float(number)))


def decode_field_value(raw: bytes, endian: str, base_type: int) -> object:
    info = BASE_TYPE_INFO.get(base_type)
    if info is None:
        return raw
    fmt, base_size, invalid = info
    if fmt == "s":
        text = raw.split(bytes([0]), 1)[0].decode("utf-8", errors="ignore").strip()
        return text or None
    if len(raw) == 0:
        return None
    if len(raw) % base_size != 0:
        return raw
    count = len(raw) // base_size
    values = list(struct.unpack(f"{endian}{count}{fmt}", raw))
    if invalid is not None:
        values = [None if item == invalid else item for item in values]
    return values[0] if count == 1 else values


def parse_fit_messages(data: bytes) -> tuple[str, list[dict[str, object]]]:
    if len(data) < 14:
        raise ValueError("FIT payload too short")
    header_size = data[0]
    if header_size < 12 or len(data) < header_size or data[8:12] != b".FIT":
        raise ValueError("Invalid FIT header")
    data_size = struct.unpack("<I", data[4:8])[0]
    data_end = header_size + data_size
    if data_end > len(data):
        raise ValueError("Truncated FIT payload")

    definitions: dict[int, MessageDef] = {}
    last_timestamp: int | None = None
    sport = "unknown"
    records: list[dict[str, object]] = []
    offset = header_size

    while offset < data_end:
        record_header = data[offset]
        offset += 1
        if record_header & 0x80:
            local_id = (record_header >> 5) & 0x03
            compressed_time = record_header & 0x1F
            is_definition = False
            has_developer = False
        else:
            local_id = record_header & 0x0F
            is_definition = bool(record_header & 0x40)
            has_developer = bool(record_header & 0x20)
            compressed_time = None

        if is_definition:
            if offset + 5 > data_end:
                raise ValueError("Truncated definition message")
            offset += 1
            architecture = data[offset]
            offset += 1
            endian = ">" if architecture else "<"
            global_id = struct.unpack(f"{endian}H", data[offset:offset + 2])[0]
            offset += 2
            field_count = data[offset]
            offset += 1
            fields: list[FieldDef] = []
            for _ in range(field_count):
                if offset + 3 > data_end:
                    raise ValueError("Truncated field definition")
                fields.append(FieldDef(data[offset], data[offset + 1], data[offset + 2]))
                offset += 3
            developer_sizes: list[int] = []
            if has_developer:
                if offset + 1 > data_end:
                    raise ValueError("Truncated developer field count")
                developer_count = data[offset]
                offset += 1
                for _ in range(developer_count):
                    if offset + 3 > data_end:
                        raise ValueError("Truncated developer field definition")
                    developer_sizes.append(data[offset + 1])
                    offset += 3
            definitions[local_id] = MessageDef(global_id, endian, fields, developer_sizes)
            continue

        definition = definitions.get(local_id)
        if definition is None:
            raise ValueError(f"Missing definition for local message {local_id}")
        values: dict[int, object] = {}
        for field in definition.fields:
            end = offset + field.size
            if end > data_end:
                raise ValueError("Truncated data field")
            values[field.number] = decode_field_value(data[offset:end], definition.endian, field.base_type)
            offset = end
        for developer_size in definition.developer_sizes:
            end = offset + developer_size
            if end > data_end:
                raise ValueError("Truncated developer field payload")
            offset = end

        if compressed_time is not None and 253 not in values and last_timestamp is not None:
            timestamp = (last_timestamp & ~0x1F) | compressed_time
            if timestamp < last_timestamp:
                timestamp += 0x20
            values[253] = timestamp

        timestamp_value = rounded_int(values.get(253))
        if timestamp_value is not None:
            last_timestamp = timestamp_value
            values[253] = timestamp_value

        if definition.global_id == 18 and sport == "unknown":
            sport_value = rounded_int(values.get(5))
            if sport_value is not None:
                sport = SPORT_MAP.get(sport_value, f"sport_{sport_value}")

        if definition.global_id != 20:
            continue

        ts = fit_datetime(values.get(253))
        if ts is None:
            continue

        altitude_raw = values.get(78)
        if altitude_raw is None:
            altitude_raw = values.get(2)
        speed_raw = values.get(73)
        if speed_raw is None:
            speed_raw = values.get(6)

        records.append({
            "timestamp": ts,
            "distance_m": scaled_numeric(values.get(5), factor=0.01),
            "altitude_m": scaled_numeric(altitude_raw, factor=0.2, offset=-500.0),
            "speed_m_s": scaled_numeric(speed_raw, factor=0.001),
            "heart_rate_bpm": rounded_int(values.get(3)),
            "cadence_rpm": rounded_int(values.get(4)),
            "power_w": rounded_int(values.get(7)),
            "temperature_c": scaled_numeric(values.get(13)),
            "latitude": semicircles_to_degrees(values.get(0)),
            "longitude": semicircles_to_degrees(values.get(1)),
        })

    return sport, records


def build_second_grid(records: list[dict[str, object]]) -> tuple[datetime, datetime, list[dict[str, object]], int, int]:
    ordered = sorted(records, key=lambda row: cast(datetime, row["timestamp"]))
    start_dt = cast(datetime, ordered[0]["timestamp"])
    end_dt = cast(datetime, ordered[-1]["timestamp"])
    observed_by_second: dict[datetime, dict[str, object]] = {}

    for record in ordered:
        second_dt = cast(datetime, record["timestamp"]).replace(microsecond=0)
        existing = observed_by_second.get(second_dt)
        if existing is None:
            observed_by_second[second_dt] = {
                "timestamp": second_dt.isoformat(),
                "elapsed_s": int((second_dt - start_dt).total_seconds()),
                "observed": 1,
                "distance_m": record["distance_m"],
                "altitude_m": record["altitude_m"],
                "speed_m_s": record["speed_m_s"],
                "heart_rate_bpm": record["heart_rate_bpm"],
                "cadence_rpm": record["cadence_rpm"],
                "power_w": record["power_w"],
                "temperature_c": record["temperature_c"],
                "latitude": record["latitude"],
                "longitude": record["longitude"],
            }
            continue

        for field in CSV_FIELDS:
            if field in {"timestamp", "elapsed_s", "observed"}:
                continue
            if record[field] is not None:
                existing[field] = record[field]

    start_second = start_dt.replace(microsecond=0)
    end_second = end_dt.replace(microsecond=0)
    second_rows = int((end_second - start_second).total_seconds()) + 1
    rows: list[dict[str, object]] = []

    for elapsed_s in range(second_rows):
        second_dt = start_second + timedelta(seconds=elapsed_s)
        observed = observed_by_second.get(second_dt)
        if observed is not None:
            observed["elapsed_s"] = elapsed_s
            rows.append(observed)
            continue

        rows.append({
            "timestamp": second_dt.isoformat(),
            "elapsed_s": elapsed_s,
            "observed": 0,
            "distance_m": None,
            "altitude_m": None,
            "speed_m_s": None,
            "heart_rate_bpm": None,
            "cadence_rpm": None,
            "power_w": None,
            "temperature_c": None,
            "latitude": None,
            "longitude": None,
        })

    observed_rows = len(observed_by_second)
    missing_seconds = second_rows - observed_rows
    return start_second, end_second, rows, observed_rows, missing_seconds


def write_activity_csv(out_root: Path, activity_start: datetime, zip_entry: str, rows: list[dict[str, object]]) -> Path:
    year_dir = out_root / activity_start.strftime("%Y")
    year_dir.mkdir(parents=True, exist_ok=True)
    source_name = slugify(strip_double_suffix(Path(zip_entry).name))
    file_name = f"{activity_start.strftime('%Y-%m-%d_%H%M%S')}_{source_name}_streams.csv.gz"
    out_path = year_dir / file_name
    with gzip.open(out_path, "wt", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=CSV_FIELDS)
        writer.writeheader()
        writer.writerows(rows)
    return out_path


def process_zip_entry(zip_path: Path, entry_name: str, out_root: Path) -> dict[str, object] | None:
    with zipfile.ZipFile(zip_path) as archive:
        payload = gzip.decompress(archive.read(entry_name))

    sport, records = parse_fit_messages(payload)
    if not records:
        return None

    activity_start, activity_end, rows, observed_rows, missing_seconds = build_second_grid(records)
    out_path = write_activity_csv(out_root, activity_start, entry_name, rows)
    return {
        "zip_file": str(zip_path),
        "zip_entry": entry_name,
        "activity_start": activity_start.isoformat(),
        "activity_end": activity_end.isoformat(),
        "sport": sport,
        "observed_rows": observed_rows,
        "second_rows": len(rows),
        "missing_seconds": missing_seconds,
        "output_csv_gz": str(out_path),
    }


def process_fit_gz_file(fit_gz_path: Path, out_root: Path) -> dict[str, object] | None:
    payload = gzip.decompress(fit_gz_path.read_bytes())

    sport, records = parse_fit_messages(payload)
    if not records:
        return None

    activity_start, activity_end, rows, observed_rows, missing_seconds = build_second_grid(records)
    out_path = write_activity_csv(out_root, activity_start, fit_gz_path.name, rows)
    return {
        "zip_file": str(fit_gz_path),
        "zip_entry": fit_gz_path.name,
        "activity_start": activity_start.isoformat(),
        "activity_end": activity_end.isoformat(),
        "sport": sport,
        "observed_rows": observed_rows,
        "second_rows": len(rows),
        "missing_seconds": missing_seconds,
        "output_csv_gz": str(out_path),
    }


def iter_fit_gz_entries(docs_dir: Path) -> list[tuple[Path, str]]:
    entries: list[tuple[Path, str]] = []
    for zip_path in sorted(docs_dir.glob("*.zip")):
        with zipfile.ZipFile(zip_path) as archive:
            for name in sorted(archive.namelist()):
                if name.lower().endswith(".fit.gz"):
                    entries.append((zip_path, name))
    return entries


def write_manifest(manifest_path: Path, rows: list[dict[str, object]]) -> None:
    manifest_path.parent.mkdir(parents=True, exist_ok=True)
    with manifest_path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=MANIFEST_FIELDS)
        writer.writeheader()
        writer.writerows(rows)


def main() -> int:
    args = parse_args()
    docs_dir = Path(args.docs)
    out_root = Path(args.out)
    manifest_path = Path(args.manifest)

    if not docs_dir.exists():
        print(f"Docs folder not found: {docs_dir}", file=sys.stderr)
        return 1

    out_root.mkdir(parents=True, exist_ok=True)
    manifest_rows: list[dict[str, object]] = []
    errors: list[str] = []

    entries = iter_fit_gz_entries(docs_dir)
    if args.limit is not None:
        entries = entries[: args.limit]

    for zip_path, entry_name in entries:
        try:
            result = process_zip_entry(zip_path, entry_name, out_root)
        except Exception as exc:
            errors.append(f"{zip_path.name}:{entry_name}: {exc}")
            continue
        if result is not None:
            manifest_rows.append(result)

    write_manifest(manifest_path, manifest_rows)

    print(f"Processed activities: {len(manifest_rows)}")
    print(f"Manifest: {manifest_path}")
    if errors:
        print("Errors:")
        for error in errors:
            print(f"- {error}")
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
