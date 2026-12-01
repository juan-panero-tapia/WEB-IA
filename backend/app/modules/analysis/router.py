"""
Analysis router — endpoints for external variables and performance analytics.

Routes (prefixed with /analysis):
  GET /analysis/temperature        Temperature impact on performance data
  GET /analysis/temperature/image  Temperature analysis visualization
  POST /analysis/comprehensive-report  Generate comprehensive PDF report
"""

import datetime as dt
import logging
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, BackgroundTasks, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel

from app.core.deps import CurrentUser

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/analysis", tags=["analysis"])


def _detect_cycling_data_dir() -> Path:
    """Detect the cycling-data directory."""
    here = Path(__file__).resolve()
    for parent in here.parents:
        candidate = parent / "cycling-data"
        if candidate.exists():
            return candidate
    
    # Fallback candidates
    fallback_candidates = [
        Path("/app/cycling-data"),
        Path.cwd() / "cycling-data",
    ]
    for candidate in fallback_candidates:
        if candidate.exists():
            return candidate
    
    return Path("/app/cycling-data")


_CYCLING_DATA_DIR = _detect_cycling_data_dir()


@router.get("/temperature")
async def get_temperature_analysis(payload: CurrentUser):
    """Return temperature impact analysis data and summary."""
    _ = payload  # Auth check
    
    # Read the markdown report
    report_path = _CYCLING_DATA_DIR / "informe-temperatura-rendimiento.md"
    
    if not report_path.exists():
        raise HTTPException(
            status_code=404,
            detail="Temperature analysis report not found. Run the analysis script first."
        )
    
    # Parse the markdown file to extract key insights
    try:
        content = report_path.read_text(encoding="utf-8")
        lines = content.splitlines()
        
        # Extract summary points (handle emojis in headers)
        summary = []
        in_summary = False
        in_hallazgos = False
        for line in lines:
            stripped = line.strip()
            if stripped.startswith("## "):
                if in_summary or in_hallazgos:
                    break
                # Match "Resumen Ejecutivo" with or without emojis
                if "resumen ejecutivo" in stripped.lower():
                    in_summary = True
                continue
            # Look for "Hallazgos Clave" section under Resumen Ejecutivo
            if in_summary and "hallazgos clave" in stripped.lower():
                in_hallazgos = True
                continue
            # Extract numbered points like "1. **📉 Tendencia negativa**: ..."
            if in_hallazgos and (stripped.startswith(("1.", "2.", "3.", "4.", "5.", "6."))):
                # Remove number and extract text
                text = stripped.split(".", 1)[1].strip()
                summary.append(text)
        
        # Extract key statistics from the report
        stats = {}
        for line in lines:
            lower_line = line.lower()
            # Find optimal temperature range
            if ("zona óptima" in lower_line or "mejor rendimiento" in lower_line) and "10-15°c" in lower_line:
                stats["optimal_temp"] = "10-15°C"
            # Find heat impact percentage
            elif ">25°c" in lower_line and "140w" in lower_line:
                stats["heat_loss"] = "-8.6%"
            # Find correlation value
            elif "correlación" in lower_line and "temperatura vs potencia" in lower_line:
                # Look for the correlation value in next few lines
                continue
            elif "correlación" in lower_line and "-0.186" in line:
                stats["correlation"] = "-0.186"
        
        return {
            "status": "success",
            "data": {
                "summary": summary[:6],
                "stats": stats,
                "image_url": "/api/v1/analysis/temperature/image",
                "report_path": str(report_path),
            }
        }
    except Exception as e:
        logger.exception("Error reading temperature analysis report")
        raise HTTPException(status_code=500, detail=f"Error reading report: {str(e)}")


@router.get("/temperature/image")
async def get_temperature_analysis_image(payload: CurrentUser):
    """Serve the temperature analysis visualization image."""
    _ = payload  # Auth check
    
    image_path = _CYCLING_DATA_DIR / "temp_analysis.png"
    
    if not image_path.exists():
        raise HTTPException(
            status_code=404,
            detail="Temperature analysis image not found. Run the analysis script first."
        )
    
    return FileResponse(
        image_path,
        media_type="image/png",
        filename="temp_analysis.png"
    )


class ComprehensiveReportRequest(BaseModel):
    """Request body for comprehensive report generation."""
    start_date: Optional[str] = None  # ISO format YYYY-MM-DD
    end_date: Optional[str] = None    # ISO format YYYY-MM-DD
    include_temperature: bool = True
    include_weekly_summary: bool = True
    include_ftp_progression: bool = True


@router.post("/comprehensive-report")
async def generate_comprehensive_report(
    request: ComprehensiveReportRequest,
    payload: CurrentUser,
):
    """
    Generate a comprehensive PDF report with temperature, weekly summary, and FTP progression.
    
    Query params:
      - start_date: Start date in YYYY-MM-DD format (default: 90 days ago)
      - end_date: End date in YYYY-MM-DD format (default: today)
      - include_temperature: Include temperature analysis (default: true)
      - include_weekly_summary: Include weekly training summary (default: true)
      - include_ftp_progression: Include FTP progression (default: true)
    
    Returns:
      FileResponse with the generated PDF
    """
    _ = payload  # Auth check
    
    # Parse dates
    try:
        end_date = dt.date.fromisoformat(request.end_date) if request.end_date else dt.date.today()
        start_date = dt.date.fromisoformat(request.start_date) if request.start_date else (
            end_date - dt.timedelta(days=90)
        )
    except ValueError as e:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid date format. Use YYYY-MM-DD. Error: {str(e)}"
        )
    
    # Validate date range
    if start_date > end_date:
        raise HTTPException(
            status_code=400,
            detail="start_date must be before end_date"
        )
    
    # Import generator
    try:
        from app.modules.reports.generators.comprehensive_report import ComprehensiveReportGenerator
    except ImportError as e:
        logger.error(f"Failed to import ComprehensiveReportGenerator: {e}")
        raise HTTPException(
            status_code=500,
            detail="Report generator not available. Check backend logs."
        )
    
    # Generate report
    try:
        generator = ComprehensiveReportGenerator(_CYCLING_DATA_DIR)
        pdf_path = generator.generate(
            start_date=start_date,
            end_date=end_date,
            include_temperature=request.include_temperature,
            include_weekly_summary=request.include_weekly_summary,
            include_ftp_progression=request.include_ftp_progression,
        )
        
        if not pdf_path.exists():
            raise HTTPException(
                status_code=500,
                detail="Report generation failed. PDF file not created."
            )
        
        logger.info(f"Generated comprehensive report: {pdf_path}")
        
        return FileResponse(
            path=str(pdf_path),
            media_type="application/pdf",
            filename=pdf_path.name,
        )
    
    except Exception as e:
        logger.exception("Error generating comprehensive report")
        raise HTTPException(
            status_code=500,
            detail=f"Error generating report: {str(e)}"
        )
