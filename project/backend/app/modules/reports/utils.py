"""
Shared PDF utilities for all report generators.

Design language:
- A4 portrait, 15 mm margins
- White background, #F1F5F9 section backgrounds
- Primary color: #1E40AF (blue); accent: #0D9488 (teal)
- Built-in Helvetica font (supports Latin-1, covers Spanish accents)
"""

import io
from datetime import datetime

import matplotlib
matplotlib.use("Agg")  # must come before any pyplot import
import matplotlib.pyplot as plt
import matplotlib.ticker as mticker

from fpdf import FPDF

# ── Palette (R, G, B) ──────────────────────────────────────────────────────
C_PRIMARY   = (30,  64,  175)   # #1E40AF
C_TEAL      = (13,  148, 136)   # #0D9488
C_AMBER     = (217, 119, 6)     # #D97706
C_GREEN     = (5,   150, 105)   # #059669
C_RED       = (220, 38,  38)    # #DC2626
C_PURPLE    = (124, 58,  237)   # #7C3AED
C_TEXT      = (30,  41,  59)    # #1E293B
C_MUTED     = (100, 116, 139)   # #64748B
C_BG        = (241, 245, 249)   # #F1F5F9
C_BORDER    = (226, 232, 240)   # #E2E8F0
C_WHITE     = (255, 255, 255)

# Hex equivalents for matplotlib
HEX_PRIMARY = "#1E40AF"
HEX_TEAL    = "#0D9488"
HEX_AMBER   = "#D97706"
HEX_GREEN   = "#059669"
HEX_RED     = "#DC2626"
HEX_PURPLE  = "#7C3AED"
HEX_BG      = "#F1F5F9"
HEX_BORDER  = "#E2E8F0"
HEX_MUTED   = "#64748B"
HEX_TEXT    = "#1E293B"

PLATFORM = "Athletic Performance Platform"


# ── Matplotlib helpers ─────────────────────────────────────────────────────

def apply_chart_style(ax):
    """Apply the platform style to a matplotlib Axes object."""
    ax.set_facecolor(HEX_BG)
    ax.figure.patch.set_facecolor("white")
    ax.grid(True, color=HEX_BORDER, linewidth=0.8, linestyle="-")
    ax.set_axisbelow(True)
    for spine in ax.spines.values():
        spine.set_edgecolor(HEX_BORDER)
    ax.tick_params(colors=HEX_MUTED, labelsize=8)
    ax.xaxis.label.set_color(HEX_MUTED)
    ax.yaxis.label.set_color(HEX_MUTED)
    if ax.get_title():
        ax.title.set_color(HEX_TEXT)
        ax.title.set_fontsize(10)
        ax.title.set_fontweight("bold")


def fig_to_bytes(fig) -> bytes:
    """Render a matplotlib figure to PNG bytes, then close it."""
    buf = io.BytesIO()
    fig.savefig(buf, format="png", dpi=150, bbox_inches="tight",
                facecolor=fig.get_facecolor())
    plt.close(fig)
    buf.seek(0)
    return buf.read()


def safe(text: str) -> str:
    """Encode string as Latin-1 (FPDF core fonts). Replaces unknown chars with '?'."""
    if not text:
        return ""
    return text.encode("latin-1", errors="replace").decode("latin-1")


def _trunc(text: str, max_chars: int) -> str:
    """Truncate *text* to *max_chars*, appending … if trimmed."""
    if len(text) <= max_chars:
        return text
    return text[: max_chars - 1] + "…"


# ── Base PDF class ─────────────────────────────────────────────────────────

class ReportPDF(FPDF):
    """
    Base class for all platform PDF reports.

    Provides:
    - Consistent header (platform name, blue rule, report title, user/period)
    - Consistent footer (generation date, page number)
    - section_header() — titled section with blue left bar
    - stat_row()       — horizontal row of mini stat cards
    - add_chart()      — insert a PNG chart image
    - simple_table()   — basic data table with alternating rows
    """

    def __init__(self, title: str, user_name: str = "", period: str = ""):
        super().__init__(orientation="P", unit="mm", format="A4")
        self._report_title = safe(title)
        self._user_name    = safe(user_name)
        self._period       = safe(period)
        self._generated    = datetime.now().strftime("%d %b %Y  %H:%M")
        self.set_auto_page_break(auto=True, margin=18)
        self.set_margins(15, 15, 15)

    # ── Header / footer ───────────────────────────────────────────────────

    def header(self):
        # Platform name (top-left, small muted)
        self.set_font("Helvetica", "", 7.5)
        self.set_text_color(*C_MUTED)
        self.cell(0, 5, PLATFORM, ln=True)

        # Blue horizontal rule
        self.set_fill_color(*C_PRIMARY)
        self.rect(15, 12, 180, 0.6, "F")
        self.ln(3)

        # Report title
        self.set_font("Helvetica", "B", 18)
        self.set_text_color(*C_TEXT)
        self.cell(0, 10, self._report_title, ln=True)

        # User · period
        self.set_font("Helvetica", "", 9)
        self.set_text_color(*C_MUTED)
        parts = [p for p in (self._user_name, self._period) if p]
        if parts:
            self.cell(0, 5, "  ·  ".join(parts), ln=True)
        self.ln(3)

    def footer(self):
        self.set_y(-13)
        self.set_font("Helvetica", "", 7.5)
        self.set_text_color(*C_MUTED)
        self.cell(0, 5, f"Generated {self._generated}", align="L")
        self.set_y(-13)
        self.cell(0, 5, f"Pag. {self.page_no()}", align="R")

    # ── Layout helpers ────────────────────────────────────────────────────

    def section_header(self, title: str):
        """Blue left-bar section heading."""
        y0 = self.get_y()
        self.set_fill_color(*C_PRIMARY)
        self.rect(15, y0, 2.5, 7, "F")
        self.set_xy(19, y0)
        self.set_font("Helvetica", "B", 11)
        self.set_text_color(*C_TEXT)
        self.cell(0, 7, safe(title), ln=True)
        self.ln(2)

    def stat_row(self, stats: list[tuple[str, str, str]]):
        """
        Render a row of stat cards.
        Each item is (label, value, unit).  Up to 5 per row.
        """
        n = max(1, len(stats))
        col_w = 180 / n
        card_h = 18
        y0 = self.get_y()

        for i, (label, value, unit) in enumerate(stats):
            x = 15 + i * col_w
            # Background + border
            self.set_fill_color(*C_BG)
            self.set_draw_color(*C_BORDER)
            self.rect(x, y0, col_w - 1.5, card_h, "FD")
            # Label
            self.set_xy(x + 2.5, y0 + 2)
            self.set_font("Helvetica", "", 6.5)
            self.set_text_color(*C_MUTED)
            self.cell(col_w - 4, 4, safe(label.upper()), ln=False)
            # Value
            self.set_xy(x + 2.5, y0 + 7)
            self.set_font("Helvetica", "B", 13)
            self.set_text_color(*C_TEXT)
            self.cell(col_w - 4, 6, safe(str(value)), ln=False)
            # Unit
            self.set_xy(x + 2.5, y0 + 13.5)
            self.set_font("Helvetica", "", 6.5)
            self.set_text_color(*C_MUTED)
            self.cell(col_w - 4, 3.5, safe(str(unit)), ln=False)

        self.set_xy(15, y0 + card_h + 4)

    def add_chart(self, img_bytes: bytes, w: float = 172, h: float | None = None):
        """Insert a PNG chart image centred on the page.

        If *h* is not supplied, the natural PNG dimensions are used to derive
        the correct height from the display width, preserving aspect ratio.
        """
        if h is None:
            import struct
            # PNG: image width at bytes 16-19, height at bytes 20-23 (big-endian uint32)
            header = img_bytes[16:24]
            img_w_px = struct.unpack(">I", header[:4])[0]
            img_h_px = struct.unpack(">I", header[4:8])[0]
            h = round(w * img_h_px / img_w_px, 1)
        x = (210 - w) / 2
        self.image(io.BytesIO(img_bytes), x=x, y=self.get_y(), w=w, h=h)
        self.set_y(self.get_y() + h + 4)

    def simple_table(
        self,
        headers: list[str],
        rows: list[list[str]],
        col_widths: list[float] | None = None,
        alignments: list[str] | None = None,
    ):
        """Basic data table with a blue header row and alternating body rows."""
        if col_widths is None:
            w = 180 / max(1, len(headers))
            col_widths = [w] * len(headers)
        if alignments is None:
            alignments = ["C"] * len(headers)

        row_h = 6

        # Header
        self.set_fill_color(*C_PRIMARY)
        self.set_text_color(*C_WHITE)
        self.set_font("Helvetica", "B", 7.5)
        x0 = 15
        for i, hdr in enumerate(headers):
            self.set_xy(x0, self.get_y())
            self.cell(col_widths[i], row_h, safe(hdr), border=0, fill=True,
                      align=alignments[i])
            x0 += col_widths[i]
        self.ln(row_h)

        # Rows
        self.set_font("Helvetica", "", 7)
        for ri, row_data in enumerate(rows):
            if self.get_y() > 266:
                self.add_page()
                # Re-draw header on new page
                self.set_fill_color(*C_PRIMARY)
                self.set_text_color(*C_WHITE)
                self.set_font("Helvetica", "B", 7.5)
                x0 = 15
                for i, hdr in enumerate(headers):
                    self.set_xy(x0, self.get_y())
                    self.cell(col_widths[i], row_h, safe(hdr), border=0,
                              fill=True, align=alignments[i])
                    x0 += col_widths[i]
                self.ln(row_h)
                self.set_font("Helvetica", "", 7)

            fill = ri % 2 == 0
            self.set_fill_color(*(C_BG if fill else C_WHITE))
            self.set_text_color(*C_TEXT)
            x0 = 15
            for ci, cell_val in enumerate(row_data):
                self.set_xy(x0, self.get_y())
                max_c = max(4, int(col_widths[ci] / 2))
                self.cell(col_widths[ci], row_h,
                          safe(_trunc(str(cell_val), max_c)),
                          border=0, fill=fill, align=alignments[ci])
                x0 += col_widths[ci]
            self.ln(row_h)

        self.ln(3)

    def note_box(self, text: str):
        """Lightly styled callout box for notes/interpretations."""
        self.set_fill_color(*C_BG)
        self.set_draw_color(*C_BORDER)
        self.set_font("Helvetica", "", 8)
        self.set_text_color(*C_TEXT)
        self.multi_cell(180, 5, safe(text), border=1, fill=True, align="L")
        self.ln(3)
