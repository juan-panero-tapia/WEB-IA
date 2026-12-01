"""
Stress test service.

File parsing supports:
  - CSV: standard tabular, any delimiter (auto-detected)
  - Excel (.xlsx / .xls): first sheet, configurable header row
  - Time column: auto-detected by name or specified; supports seconds (int/float),
    MM:SS and HH:MM:SS string formats.

Special equipment formats (Cosmed, Cortex, etc.) can be added as named parsers later
by inspecting file metadata or providing a `format` parameter to the upload endpoint.
"""
import csv
import io
import json
from datetime import date

from fastapi import HTTPException, UploadFile, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.stress_tests import repository
from app.modules.stress_tests.schemas import (
    ColumnMetaItem,
    DataPointOut,
    ExpectedValueItem,
    StressTestDetailOut,
    StressTestOut,
)

_TIME_COLUMN_NAMES = {"time", "elapsed", "elapsed_time", "t", "seconds", "tiempo", "seg", "s"}
_SUPPORTED_EXTENSIONS = {".csv", ".xlsx", ".xls"}


# ── Time parsing ───────────────────────────────────────────────────────────────

def _parse_elapsed(val) -> float | None:
    if val is None or str(val).strip() == "":
        return None
    if isinstance(val, (int, float)):
        return float(val)
    s = str(val).strip()
    parts = s.split(":")
    try:
        if len(parts) == 3:
            return int(parts[0]) * 3600 + int(parts[1]) * 60 + float(parts[2])
        if len(parts) == 2:
            return int(parts[0]) * 60 + float(parts[1])
        return float(s)
    except (ValueError, TypeError):
        return None


def _try_numeric(val) -> float | None:
    if val is None or str(val).strip() == "":
        return None
    try:
        return float(str(val).strip())
    except (ValueError, TypeError):
        return None


# ── CSV parsing ────────────────────────────────────────────────────────────────

def _parse_csv(content: bytes, header_row: int) -> tuple[list[str], list[list]]:
    text = content.decode("utf-8-sig", errors="replace")
    sample = text[:4096]
    try:
        dialect = csv.Sniffer().sniff(sample, delimiters=",;\t|")
    except csv.Error:
        dialect = csv.excel

    reader = csv.reader(io.StringIO(text), dialect)
    all_rows = list(reader)

    # header_row is 1-based; skip rows above it
    if header_row < 1 or header_row > len(all_rows):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, f"header_row {header_row} out of range")

    headers = [h.strip() for h in all_rows[header_row - 1]]
    data_rows = all_rows[header_row:]
    return headers, data_rows


# ── Excel parsing ──────────────────────────────────────────────────────────────

def _parse_excel(content: bytes, header_row: int) -> tuple[list[str], list[list]]:
    try:
        import openpyxl
    except ImportError:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            "openpyxl not installed — Excel support unavailable",
        )

    wb = openpyxl.load_workbook(io.BytesIO(content), read_only=True, data_only=True)
    ws = wb.active

    all_rows = [[cell.value for cell in row] for row in ws.iter_rows()]
    wb.close()

    if header_row < 1 or header_row > len(all_rows):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, f"header_row {header_row} out of range")

    raw_headers = all_rows[header_row - 1]
    headers = [str(h).strip() if h is not None else f"col_{i}" for i, h in enumerate(raw_headers)]
    data_rows = all_rows[header_row:]
    return headers, data_rows


# ── Column detection and data normalisation ────────────────────────────────────

def _detect_time_column(headers: list[str]) -> int:
    for i, h in enumerate(headers):
        if h.lower() in _TIME_COLUMN_NAMES:
            return i
    return 0  # default: first column


def _build_data_points(
    headers: list[str], data_rows: list[list], time_col_idx: int
) -> list[dict]:
    points = []
    for row in data_rows:
        if not row or all(v is None or str(v).strip() == "" for v in row):
            continue  # skip blank rows

        # Pad short rows
        while len(row) < len(headers):
            row.append(None)

        elapsed = _parse_elapsed(row[time_col_idx])
        if elapsed is None:
            continue  # skip rows where time can't be parsed (e.g. sub-headers)

        values = {}
        for i, h in enumerate(headers):
            if i == time_col_idx:
                continue
            v = _try_numeric(row[i])
            if v is not None:
                values[h] = v

        if values:
            points.append({"elapsed_seconds": elapsed, "values": values})

    return points


# ── Public API ─────────────────────────────────────────────────────────────────

async def parse_and_create(
    db: AsyncSession,
    user_id: int,
    *,
    name: str,
    test_type: str,
    test_date: date,
    notes: str | None,
    expected_values_json: str | None,
    time_column: str | None,
    header_row: int,
    file: UploadFile,
) -> StressTestOut:
    filename = file.filename or ""
    ext = ("." + filename.rsplit(".", 1)[-1].lower()) if "." in filename else ""
    if ext not in _SUPPORTED_EXTENSIONS:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            f"Unsupported file type '{ext}'. Accepted: CSV, XLSX, XLS",
        )

    content = await file.read()

    if ext == ".csv":
        headers, data_rows = _parse_csv(content, header_row)
    else:
        headers, data_rows = _parse_excel(content, header_row)

    if not headers:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "File has no headers")

    # Resolve time column index
    if time_column:
        if time_column in headers:
            time_col_idx = headers.index(time_column)
        else:
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_ENTITY,
                f"Column '{time_column}' not found. Available: {headers}",
            )
    else:
        time_col_idx = _detect_time_column(headers)

    points = _build_data_points(headers, data_rows, time_col_idx)
    if not points:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "No valid data rows found after parsing")

    # Parse expected values
    expected: list[dict] = []
    if expected_values_json:
        try:
            raw = json.loads(expected_values_json)
            expected = [ExpectedValueItem(**item).model_dump() for item in raw]
        except Exception:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Invalid expected_values JSON")

    # Build column_meta from non-time headers
    data_cols = [h for i, h in enumerate(headers) if i != time_col_idx]
    column_meta = {col: {"label": col, "unit": None} for col in data_cols}

    test_data = {
        "name": name,
        "test_type": test_type,
        "date": test_date,
        "notes": notes,
        "expected_values": expected,
        "column_meta": column_meta,
        "file_name": filename,
    }

    test = await repository.create_test(db, user_id, test_data)
    await repository.bulk_insert_data_points(db, test.id, points)
    await db.commit()
    await db.refresh(test)

    return _to_out(test, len(points))


async def get_detail(db: AsyncSession, test_id: int, user_id: int) -> StressTestDetailOut:
    row = await repository.get_test_with_point_count(db, test_id)
    if not row or row["test"].user_id != user_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Stress test not found")

    test = row["test"]
    data_points = await repository.get_data_points(db, test_id)

    columns = list(test.column_meta.keys()) if test.column_meta else []
    if not columns and data_points:
        columns = list(data_points[0].values.keys())

    points_out = [
        DataPointOut(id=p.id, elapsed_seconds=p.elapsed_seconds, values=p.values, seq=p.seq)
        for p in data_points
    ]

    return StressTestDetailOut(
        **_to_out(test, row["point_count"]).model_dump(),
        data_points=points_out,
        columns=columns,
        analysis_results=getattr(test, "analysis_results", None),
    )


async def update(
    db: AsyncSession, test_id: int, user_id: int, data: dict
) -> StressTestOut:
    row = await repository.get_test_with_point_count(db, test_id)
    if not row or row["test"].user_id != user_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Stress test not found")

    test = await repository.update_test(db, row["test"], data)
    return _to_out(test, row["point_count"])


async def delete(db: AsyncSession, test_id: int, user_id: int) -> None:
    row = await repository.get_test_with_point_count(db, test_id)
    if not row or row["test"].user_id != user_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Stress test not found")
    await repository.delete_test(db, row["test"])


async def run_analysis(
    db: AsyncSession, test_id: int, user_id: int, peso_kg: float | None = None
) -> dict:
    """Run CPET analysis on stored data points and persist results."""
    from app.modules.stress_tests.analyzer import analyze_cpet

    row = await repository.get_test_with_point_count(db, test_id)
    if not row or row["test"].user_id != user_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Stress test not found")

    data_points = await repository.get_data_points(db, test_id)
    if not data_points:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "No data points to analyze")

    points_list = [
        {"elapsed_seconds": p.elapsed_seconds, "values": p.values}
        for p in data_points
    ]

    results = analyze_cpet(points_list, peso_kg=peso_kg)

    if "error" in results:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, results["error"])

    await repository.save_analysis_results(db, row["test"], results)
    return results


async def generate_report(
    db: AsyncSession, test_id: int, user_id: int
) -> bytes:
    """Generate PDF report for an analyzed test."""
    from app.modules.stress_tests.pdf_generator import generate_pdf

    row = await repository.get_test_with_point_count(db, test_id)
    if not row or row["test"].user_id != user_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Stress test not found")

    test = row["test"]
    analysis = getattr(test, "analysis_results", None)
    if not analysis:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            "No analysis results found. Run POST /stress-tests/{id}/analyze first.",
        )

    return generate_pdf(
        analysis,
        athlete_name=test.name,
        test_date=str(test.date),
        test_notes=test.notes,
    )


# ── Serialisation helper ───────────────────────────────────────────────────────

def _to_out(test: object, point_count: int) -> StressTestOut:
    return StressTestOut(
        id=test.id,
        user_id=test.user_id,
        name=test.name,
        test_type=test.test_type,
        date=test.date,
        notes=test.notes,
        expected_values=[ExpectedValueItem(**e) for e in (test.expected_values or [])],
        column_meta={k: ColumnMetaItem(**v) for k, v in (test.column_meta or {}).items()},
        file_name=test.file_name,
        point_count=point_count,
        has_analysis=bool(getattr(test, "analysis_results", None)),
        created_at=test.created_at,
        updated_at=test.updated_at,
    )
