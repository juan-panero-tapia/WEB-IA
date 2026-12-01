from datetime import date
from typing import Annotated

from fastapi import APIRouter, Form, Query, UploadFile
from fastapi.responses import StreamingResponse

from app.core.deps import AdminUser, CurrentUser, DB
from app.modules.stress_tests import repository, service
from app.modules.stress_tests.schemas import CpetAnalyzeRequest, StressTestUpdate
from app.shared.schemas import ok

# Any changes to these routes must be reflected in docs/api-reference.md
# Note: /upload must be declared before /{test_id} to avoid routing conflicts.
router = APIRouter(prefix="/stress-tests", tags=["stress-tests"])

TEST_TYPES = {"ramp", "step", "incremental", "field", "custom"}


# ── Own tests (any authenticated user) ────────────────────────────────────────

@router.get("")
async def list_my_tests(
    payload: CurrentUser,
    db: DB,
    page: Annotated[int, Query(ge=1)] = 1,
    per_page: Annotated[int, Query(ge=1, le=100)] = 20,
):
    user_id = int(payload["sub"])
    rows, total = await repository.list_tests(db, user_id, page, per_page)
    data = [
        {**service._to_out(r["test"], r["point_count"]).model_dump()}
        for r in rows
    ]
    return {"data": data, "meta": {"total": total, "page": page, "per_page": per_page}, "error": None}


@router.post("/upload", status_code=201)
async def upload_test(
    payload: CurrentUser,
    db: DB,
    file: UploadFile,
    name: Annotated[str, Form()],
    test_type: Annotated[str, Form()] = "custom",
    date: Annotated[str, Form()] = "",
    notes: Annotated[str | None, Form()] = None,
    expected_values: Annotated[str | None, Form()] = None,
    time_column: Annotated[str | None, Form()] = None,
    header_row: Annotated[int, Form(ge=1)] = 1,
):
    from datetime import date as date_type

    try:
        test_date = date_type.fromisoformat(date) if date else date_type.today()
    except ValueError:
        from fastapi import HTTPException, status
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Invalid date format (expected YYYY-MM-DD)")

    user_id = int(payload["sub"])
    test = await service.parse_and_create(
        db,
        user_id,
        name=name,
        test_type=test_type if test_type in TEST_TYPES else "custom",
        test_date=test_date,
        notes=notes or None,
        expected_values_json=expected_values,
        time_column=time_column or None,
        header_row=header_row,
        file=file,
    )
    return ok(test.model_dump())


@router.get("/{test_id}")
async def get_my_test(test_id: int, payload: CurrentUser, db: DB):
    user_id = int(payload["sub"])
    detail = await service.get_detail(db, test_id, user_id)
    return ok(detail.model_dump())


@router.patch("/{test_id}")
async def update_my_test(test_id: int, body: StressTestUpdate, payload: CurrentUser, db: DB):
    user_id = int(payload["sub"])
    data = body.model_dump(exclude_unset=True)
    if "expected_values" in data and data["expected_values"] is not None:
        data["expected_values"] = [e.model_dump() for e in body.expected_values]
    if "column_meta" in data and data["column_meta"] is not None:
        data["column_meta"] = {k: v.model_dump() for k, v in body.column_meta.items()}
    test = await service.update(db, test_id, user_id, data)
    return ok(test.model_dump())


@router.delete("/{test_id}", status_code=204)
async def delete_my_test(test_id: int, payload: CurrentUser, db: DB):
    user_id = int(payload["sub"])
    await service.delete(db, test_id, user_id)


@router.post("/{test_id}/analyze", status_code=200)
async def analyze_my_test(test_id: int, body: CpetAnalyzeRequest, payload: CurrentUser, db: DB):
    """Run CPET analysis (VT1/VT2/V-slope) and persist results."""
    user_id = int(payload["sub"])
    results = await service.run_analysis(db, test_id, user_id, peso_kg=body.peso_kg)
    # Return summary only (smooth_data excluded from response to limit size)
    summary = {k: v for k, v in results.items() if k != "smooth_data"}
    return ok(summary)


@router.get("/{test_id}/report")
async def download_my_report(test_id: int, payload: CurrentUser, db: DB):
    """Download PDF report for a previously analyzed test."""
    user_id = int(payload["sub"])
    pdf_bytes = await service.generate_report(db, test_id, user_id)
    return StreamingResponse(
        iter([pdf_bytes]),
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="cpet-report-{test_id}.pdf"'},
    )


# ── Admin: view any athlete's tests ───────────────────────────────────────────

@router.get("/athlete/{user_id}")
async def admin_list_tests(
    user_id: int,
    _: AdminUser,
    db: DB,
    page: Annotated[int, Query(ge=1)] = 1,
    per_page: Annotated[int, Query(ge=1, le=100)] = 20,
):
    rows, total = await repository.list_tests(db, user_id, page, per_page)
    data = [
        {**service._to_out(r["test"], r["point_count"]).model_dump()}
        for r in rows
    ]
    return {"data": data, "meta": {"total": total, "page": page, "per_page": per_page}, "error": None}


@router.get("/athlete/{user_id}/{test_id}")
async def admin_get_test(user_id: int, test_id: int, _: AdminUser, db: DB):
    row = await repository.get_test_with_point_count(db, test_id)
    if not row or row["test"].user_id != user_id:
        from fastapi import HTTPException, status
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Stress test not found")
    data_points = await repository.get_data_points(db, test_id)
    test = row["test"]
    columns = list(test.column_meta.keys()) if test.column_meta else []
    if not columns and data_points:
        columns = list(data_points[0].values.keys())
    from app.modules.stress_tests.schemas import DataPointOut, StressTestDetailOut
    detail = StressTestDetailOut(
        **service._to_out(test, row["point_count"]).model_dump(),
        data_points=[
            DataPointOut(id=p.id, elapsed_seconds=p.elapsed_seconds, values=p.values, seq=p.seq)
            for p in data_points
        ],
        columns=columns,
    )
    return ok(detail.model_dump())
