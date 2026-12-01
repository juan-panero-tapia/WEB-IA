#!/usr/bin/env python3
"""
Genera PDF profesional de análisis de entrenamiento + comparación 8 sesiones 2026
Juan Panero - Cycling Platform
"""

import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
import matplotlib.patches as mpatches
from matplotlib.gridspec import GridSpec
from matplotlib.colors import LinearSegmentedColormap
import numpy as np
from reportlab.lib.pagesizes import A4
from reportlab.lib import colors
from reportlab.lib.units import cm, mm
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, Image, HRFlowable, KeepTogether
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.enums import TA_CENTER, TA_LEFT, TA_RIGHT
from reportlab.pdfgen import canvas
from reportlab.platypus import BaseDocTemplate, PageTemplate, Frame
import io
import os
from datetime import datetime

# ─── DATOS ─────────────────────────────────────────────────────────────────────

RIDES = [
    {"id": 10276, "date": "14 Jul 2026", "label": "14-Jul HOY", "hoy": True,
     "dur_s": 16410, "km": 97.5,  "avg_w": 150, "np": 152, "if_": 0.724,
     "hr": 143, "ef": 1.0629, "kj": 1978, "tss": 239, "cad": 77.3, "temp": 29.3, "elev": 1539},
    {"id": 9,     "date": "19 May 2026", "label": "19-May", "hoy": False,
     "dur_s": 16062, "km": 93.1,  "avg_w": None, "np": 160, "if_": 0.762,
     "hr": 149, "ef": 1.0738, "kj": 2143, "tss": 259, "cad": 74.9, "temp": 20.2, "elev": 2012},
    {"id": 17,    "date": "10 May 2026", "label": "10-May", "hoy": False,
     "dur_s": 15653, "km": 101.7, "avg_w": None, "np": 152, "if_": 0.724,
     "hr": 151, "ef": 1.0066, "kj": 1959, "tss": 228, "cad": 78.8, "temp": 23.5, "elev": 1326},
    {"id": 29,    "date": "25 Abr 2026", "label": "25-Abr", "hoy": False,
     "dur_s": 15461, "km": 96.4,  "avg_w": None, "np": 163, "if_": 0.787,
     "hr": 146, "ef": 1.1164, "kj": 2111, "tss": 266, "cad": 79.1, "temp": 19.2, "elev": 1644},
    {"id": 39,    "date": "11 Abr 2026", "label": "11-Abr", "hoy": False,
     "dur_s": 12275, "km": 84.8,  "avg_w": None, "np": 179, "if_": 0.852,
     "hr": 149, "ef": 1.2013, "kj": 1820, "tss": 248, "cad": 80.4, "temp": 19.0, "elev": 1134},
    {"id": 46,    "date": "04 Abr 2026", "label": "04-Abr", "hoy": False,
     "dur_s": 10872, "km": 77.6,  "avg_w": None, "np": 183, "if_": 0.915,
     "hr": 147, "ef": 1.2449, "kj": 1724, "tss": 253, "cad": 80.2, "temp": 18.7, "elev": 1013},
    {"id": 48,    "date": "03 Abr 2026", "label": "03-Abr", "hoy": False,
     "dur_s": 12255, "km": 83.7,  "avg_w": None, "np": 186, "if_": 0.930,
     "hr": 150, "ef": 1.2400, "kj": 1946, "tss": 294, "cad": 82.5, "temp": 16.7, "elev": 1273},
    {"id": 53,    "date": "28 Mar 2026", "label": "28-Mar", "hoy": False,
     "dur_s": 12653, "km": 90.0,  "avg_w": None, "np": 185, "if_": 0.925,
     "hr": 152, "ef": 1.2171, "kj": 1975, "tss": 301, "cad": 82.4, "temp": 16.9, "elev": 1207},
]

FTP = 210
ATHLETE = "Juan Panero"
OUTPUT_DIR = r"C:\Users\jpanerot\OneDrive - azureford\@juan\opencode\web_ia\cycling-data\@informes"
os.makedirs(OUTPUT_DIR, exist_ok=True)
OUTPUT_PDF = os.path.join(OUTPUT_DIR, "analisis-comparacion-1700kj-2026-07-14.pdf")

# ─── COLORES ────────────────────────────────────────────────────────────────────
C_PRIMARY   = "#1a1a2e"   # azul noche
C_ACCENT    = "#e94560"   # rojo coral
C_ACCENT2   = "#0f3460"   # azul medio
C_GOLD      = "#f5a623"   # dorado/naranja
C_GREEN     = "#27ae60"
C_LIGHT_BG  = "#f8f9fa"
C_DARK_BG   = "#16213e"
C_GREY      = "#6c757d"
C_WHITE     = "#ffffff"

def fmt_time(seconds):
    h = seconds // 3600
    m = (seconds % 3600) // 60
    return f"{h}h {m:02d}'"

def make_radar_chart(ride):
    """Radar chart para la sesión de hoy vs promedios"""
    categories = ['NP\n(W)', 'IF', 'EF', 'Cadencia\n(rpm)', 'HR\n(bpm)', 'kJ\n(/100)']
    
    # Valores normalizados 0-1 respecto a rangos observados
    others = [r for r in RIDES if not r['hoy']]
    
    def norm(val, minv, maxv):
        return (val - minv) / (maxv - minv) if maxv > minv else 0.5
    
    today = RIDES[0]
    avg_others = {
        'np': np.mean([r['np'] for r in others]),
        'if_': np.mean([r['if_'] for r in others]),
        'ef': np.mean([r['ef'] for r in others]),
        'cad': np.mean([r['cad'] for r in others]),
        'hr': np.mean([r['hr'] for r in others]),
        'kj': np.mean([r['kj'] for r in others]) / 100,
    }
    
    vals_hoy = [today['np'], today['if_']*200, today['ef']*100, today['cad'], today['hr'], today['kj']/100]
    vals_avg = [avg_others['np'], avg_others['if_']*200, avg_others['ef']*100, avg_others['cad'], avg_others['hr'], avg_others['kj']/100]
    
    # Normalizar entre 0 y 1 usando min/max del conjunto
    all_vals = list(zip(vals_hoy, vals_avg))
    minv = [min(a,b)*0.9 for a,b in all_vals]
    maxv = [max(a,b)*1.05 for a,b in all_vals]
    
    vals_hoy_n = [norm(v, minv[i], maxv[i]) for i,v in enumerate(vals_hoy)]
    vals_avg_n = [norm(v, minv[i], maxv[i]) for i,v in enumerate(vals_avg)]
    
    N = len(categories)
    angles = [n / float(N) * 2 * np.pi for n in range(N)]
    angles += angles[:1]
    vals_hoy_n += vals_hoy_n[:1]
    vals_avg_n += vals_avg_n[:1]
    
    fig, ax = plt.subplots(1, 1, figsize=(5, 5), subplot_kw=dict(polar=True))
    ax.set_facecolor('#1a1a2e')
    fig.patch.set_facecolor('#1a1a2e')
    
    ax.plot(angles, vals_hoy_n, 'o-', linewidth=2.5, color=C_ACCENT, label='Hoy (14-Jul)')
    ax.fill(angles, vals_hoy_n, alpha=0.25, color=C_ACCENT)
    ax.plot(angles, vals_avg_n, 's--', linewidth=1.8, color=C_GOLD, label='Media 7 sesiones')
    ax.fill(angles, vals_avg_n, alpha=0.15, color=C_GOLD)
    
    ax.set_xticks(angles[:-1])
    ax.set_xticklabels(categories, size=9, color='white')
    ax.set_yticks([0.25, 0.5, 0.75, 1.0])
    ax.set_yticklabels(['25%','50%','75%','100%'], size=7, color='#aaaaaa')
    ax.grid(color='#333355', linewidth=0.8)
    ax.spines['polar'].set_color('#333355')
    
    legend = ax.legend(loc='upper right', bbox_to_anchor=(1.35, 1.15), 
                       fontsize=9, framealpha=0.3, labelcolor='white')
    legend.get_frame().set_facecolor('#1a1a2e')
    
    plt.tight_layout()
    buf = io.BytesIO()
    plt.savefig(buf, format='png', dpi=160, bbox_inches='tight', facecolor='#1a1a2e')
    buf.seek(0)
    plt.close()
    return buf

def make_comparison_bars():
    """Barras de comparación 8 métricas clave para los 8 rides"""
    labels = [r['label'] for r in RIDES]
    colors_bar = [C_ACCENT if r['hoy'] else C_ACCENT2 for r in RIDES]
    
    metrics = [
        ('NP (W)',    [r['np']   for r in RIDES],  'W',   None),
        ('IF',        [r['if_']  for r in RIDES],  '',    None),
        ('HR (bpm)',  [r['hr']   for r in RIDES],  'bpm', None),
        ('EF',        [r['ef']   for r in RIDES],  '',    None),
        ('Cadencia',  [r['cad']  for r in RIDES],  'rpm', None),
        ('kJ',        [r['kj']   for r in RIDES],  'kJ',  None),
        ('TSS',       [r['tss']  for r in RIDES],  '',    None),
        ('Temp (°C)', [r['temp'] for r in RIDES],  '°C',  None),
    ]
    
    fig, axes = plt.subplots(2, 4, figsize=(16, 7))
    fig.patch.set_facecolor(C_PRIMARY)
    plt.suptitle('Comparación 8 Sesiones Oliva S — 2026', 
                 fontsize=14, color='white', fontweight='bold', y=1.01)
    
    for idx, (title, vals, unit, _) in enumerate(metrics):
        ax = axes[idx // 4][idx % 4]
        ax.set_facecolor(C_DARK_BG)
        
        bar_colors = [C_ACCENT if r['hoy'] else '#2d4a8a' for r in RIDES]
        bars = ax.bar(range(len(labels)), vals, color=bar_colors, edgecolor='none', width=0.7)
        
        # Media línea
        media = np.mean(vals)
        ax.axhline(media, color=C_GOLD, linewidth=1.2, linestyle='--', alpha=0.8, label=f'Media: {media:.1f}')
        
        # Valor encima de cada barra
        for i, (bar, val) in enumerate(zip(bars, vals)):
            ax.text(bar.get_x() + bar.get_width()/2, bar.get_height() + (max(vals)-min(vals))*0.02,
                    f'{val:.1f}' if isinstance(val, float) else str(val),
                    ha='center', va='bottom', fontsize=7, color='white', fontweight='bold' if RIDES[i]['hoy'] else 'normal')
        
        ax.set_title(title, color='white', fontsize=10, fontweight='bold', pad=6)
        ax.set_xticks(range(len(labels)))
        ax.set_xticklabels([r['label'].replace(' ★HOY','') for r in RIDES], 
                           rotation=35, ha='right', fontsize=7, color='#aaaaaa')
        ax.tick_params(axis='y', labelcolor='#aaaaaa', labelsize=7)
        ax.spines['bottom'].set_color('#333355')
        ax.spines['left'].set_color('#333355')
        ax.spines['top'].set_visible(False)
        ax.spines['right'].set_visible(False)
        ax.set_ylim(min(vals)*0.92, max(vals)*1.12)
        
        # Mini leyenda media
        ax.legend(loc='upper left', fontsize=6, framealpha=0.2, labelcolor=C_GOLD).get_frame().set_facecolor(C_PRIMARY)
    
    plt.tight_layout(pad=1.5)
    buf = io.BytesIO()
    plt.savefig(buf, format='png', dpi=160, bbox_inches='tight', facecolor=C_PRIMARY)
    buf.seek(0)
    plt.close()
    return buf

def make_trend_chart():
    """Gráfica de tendencia temporal para NP, IF y EF"""
    fig, (ax1, ax2) = plt.subplots(2, 1, figsize=(14, 5), sharex=True)
    fig.patch.set_facecolor(C_PRIMARY)
    
    dates_rev = list(reversed(RIDES))
    x = range(len(dates_rev))
    x_labels = [r['label'] for r in dates_rev]
    
    # Panel 1: NP y HR
    ax1.set_facecolor(C_DARK_BG)
    ax1.plot(x, [r['np'] for r in dates_rev], 'o-', color=C_ACCENT, linewidth=2, markersize=7, label='NP (W)')
    ax1.plot(x, [r['hr'] for r in dates_rev], 's--', color=C_GOLD, linewidth=1.8, markersize=6, label='HR (bpm)')
    
    # Destacar hoy
    hoy_idx = next(i for i,r in enumerate(dates_rev) if r['hoy'])
    ax1.scatter([hoy_idx], [dates_rev[hoy_idx]['np']], s=120, color=C_ACCENT, zorder=5)
    ax1.scatter([hoy_idx], [dates_rev[hoy_idx]['hr']], s=120, color=C_GOLD, zorder=5)
    ax1.axvline(hoy_idx, color='white', linewidth=0.8, linestyle=':', alpha=0.5)
    
    ax1.set_ylabel('Potencia / FC', color='white', fontsize=9)
    ax1.tick_params(axis='y', labelcolor='#aaaaaa')
    ax1.spines['bottom'].set_color('#333355')
    ax1.spines['left'].set_color('#333355')
    ax1.spines['top'].set_visible(False)
    ax1.spines['right'].set_visible(False)
    ax1.grid(axis='y', color='#2a2a4a', linewidth=0.6)
    ax1.legend(loc='upper left', fontsize=8, framealpha=0.2, labelcolor='white').get_frame().set_facecolor(C_PRIMARY)
    ax1.set_title('Evolución sesiones Oliva S — Mayo-Julio 2026', color='white', fontsize=11, fontweight='bold')
    
    # Panel 2: IF y EF
    ax2.set_facecolor(C_DARK_BG)
    ax2_ef = ax2.twinx()
    
    ax2.plot(x, [r['if_'] for r in dates_rev], 'o-', color='#5b9bd5', linewidth=2, markersize=7, label='IF')
    ax2.axvline(hoy_idx, color='white', linewidth=0.8, linestyle=':', alpha=0.5)
    ax2_ef.plot(x, [r['ef'] for r in dates_rev], 's--', color='#70e0a0', linewidth=1.8, markersize=6, label='EF')
    
    ax2.set_ylabel('IF', color='#5b9bd5', fontsize=9)
    ax2_ef.set_ylabel('EF', color='#70e0a0', fontsize=9)
    ax2.tick_params(axis='y', labelcolor='#aaaaaa')
    ax2_ef.tick_params(axis='y', labelcolor='#aaaaaa')
    ax2.set_xticks(list(x))
    ax2.set_xticklabels(x_labels, rotation=20, ha='right', fontsize=8, color='#aaaaaa')
    ax2.spines['bottom'].set_color('#333355')
    ax2.spines['left'].set_color('#333355')
    ax2.spines['top'].set_visible(False)
    ax2.spines['right'].set_color('#333355')
    ax2_ef.spines['top'].set_visible(False)
    ax2.grid(axis='y', color='#2a2a4a', linewidth=0.6)
    
    lines1, labels1 = ax2.get_legend_handles_labels()
    lines2, labels2 = ax2_ef.get_legend_handles_labels()
    ax2.legend(lines1+lines2, labels1+labels2, loc='upper left', fontsize=8, 
               framealpha=0.2, labelcolor='white').get_frame().set_facecolor(C_PRIMARY)
    
    plt.tight_layout(pad=1.2)
    buf = io.BytesIO()
    plt.savefig(buf, format='png', dpi=160, bbox_inches='tight', facecolor=C_PRIMARY)
    buf.seek(0)
    plt.close()
    return buf

# ─── GENERACIÓN PDF ─────────────────────────────────────────────────────────────

def add_page_bg_and_header(canvas_obj, doc):
    """Background y header en cada página"""
    w, h = A4
    canvas_obj.saveState()
    # Fondo oscuro superior
    canvas_obj.setFillColor(colors.HexColor(C_PRIMARY))
    canvas_obj.rect(0, h - 2.2*cm, w, 2.2*cm, fill=True, stroke=False)
    # Línea acento
    canvas_obj.setFillColor(colors.HexColor(C_ACCENT))
    canvas_obj.rect(0, h - 2.25*cm, w, 0.12*cm, fill=True, stroke=False)
    # Texto header
    canvas_obj.setFillColor(colors.white)
    canvas_obj.setFont("Helvetica-Bold", 11)
    canvas_obj.drawString(1.5*cm, h - 1.4*cm, "JUAN PANERO — ANÁLISIS ENTRENAMIENTO")
    canvas_obj.setFont("Helvetica", 9)
    canvas_obj.setFillColor(colors.HexColor("#aaaaaa"))
    canvas_obj.drawRightString(w - 1.5*cm, h - 1.4*cm, f"Generado: {datetime.now().strftime('%d/%m/%Y %H:%M')}")
    # Footer
    canvas_obj.setFillColor(colors.HexColor(C_DARK_BG))
    canvas_obj.rect(0, 0, w, 1.0*cm, fill=True, stroke=False)
    canvas_obj.setFillColor(colors.HexColor("#666688"))
    canvas_obj.setFont("Helvetica", 7)
    canvas_obj.drawCentredString(w/2, 0.35*cm, f"Cycling Platform — Oliva S | Pág. {canvas_obj.getPageNumber()}")
    canvas_obj.restoreState()


def gen_pdf():
    styles = getSampleStyleSheet()
    
    # Estilos personalizados
    style_title = ParagraphStyle('CustomTitle',
        parent=styles['Title'], fontSize=22, textColor=colors.white,
        backColor=colors.HexColor(C_PRIMARY), alignment=TA_CENTER,
        spaceAfter=6, spaceBefore=4, fontName='Helvetica-Bold')
    
    style_subtitle = ParagraphStyle('Subtitle',
        fontSize=11, textColor=colors.HexColor(C_ACCENT),
        alignment=TA_CENTER, spaceAfter=12, fontName='Helvetica-Bold')
    
    style_h2 = ParagraphStyle('H2',
        fontSize=13, textColor=colors.HexColor(C_ACCENT),
        spaceBefore=14, spaceAfter=6, fontName='Helvetica-Bold',
        borderPad=4)
    
    style_h3 = ParagraphStyle('H3',
        fontSize=10, textColor=colors.HexColor(C_GOLD),
        spaceBefore=8, spaceAfter=4, fontName='Helvetica-Bold')
    
    style_body = ParagraphStyle('Body',
        fontSize=9, textColor=colors.HexColor(C_PRIMARY),
        spaceAfter=5, leading=13)
    
    style_body_white = ParagraphStyle('BodyW',
        fontSize=9, textColor=colors.white,
        spaceAfter=5, leading=13,
        backColor=colors.HexColor(C_PRIMARY))
    
    style_bullet = ParagraphStyle('Bullet',
        fontSize=9, textColor=colors.HexColor(C_PRIMARY),
        leftIndent=15, spaceAfter=3, leading=13, bulletIndent=5)
    
    style_note = ParagraphStyle('Note',
        fontSize=8, textColor=colors.HexColor(C_GREY),
        spaceAfter=4, leading=11, fontName='Helvetica-Oblique')
    
    doc = SimpleDocTemplate(
        OUTPUT_PDF,
        pagesize=A4,
        rightMargin=1.5*cm, leftMargin=1.5*cm,
        topMargin=2.8*cm, bottomMargin=1.5*cm,
        title="Análisis Entrenamiento - Juan Panero",
        author="Cycling Platform"
    )
    
    story = []
    today = RIDES[0]
    others = RIDES[1:]
    
    # ── PORTADA / CABECERA ─────────────────────────────────────────────────────
    # Bloque de título con fondo oscuro
    title_data = [
        [Paragraph('<font color="white" size="20"><b>ANÁLISIS DE ENTRENAMIENTO</b></font>', styles['Normal'])],
        [Paragraph('<font color="#e94560" size="13">RUTA OLIVA S — 14 de Julio 2026</font>', styles['Normal'])],
        [Paragraph('<font color="#aaaaaa" size="9">Comparación con 7 sesiones similares · Temporada 2026</font>', styles['Normal'])],
    ]
    title_table = Table(title_data, colWidths=[17*cm])
    title_table.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,-1), colors.HexColor(C_PRIMARY)),
        ('TOPPADDING', (0,0), (-1,0), 18),
        ('BOTTOMPADDING', (0,-1), (-1,-1), 18),
        ('LEFTPADDING', (0,0), (-1,-1), 20),
        ('RIGHTPADDING', (0,0), (-1,-1), 20),
        ('ALIGN', (0,0), (-1,-1), 'CENTER'),
        ('LINEBELOW', (0,-1), (-1,-1), 3, colors.HexColor(C_ACCENT)),
    ]))
    story.append(title_table)
    story.append(Spacer(1, 0.4*cm))
    
    # ── RESUMEN EJECUTIVO ──────────────────────────────────────────────────────
    story.append(Paragraph("📋 RESUMEN EJECUTIVO", style_h2))
    
    # Calcular comparaciones
    avg_np = np.mean([r['np'] for r in others])
    avg_hr = np.mean([r['hr'] for r in others])
    avg_ef = np.mean([r['ef'] for r in others])
    avg_if = np.mean([r['if_'] for r in others])
    avg_kj = np.mean([r['kj'] for r in others])
    
    delta_np = today['np'] - avg_np
    delta_hr = today['hr'] - avg_hr
    delta_ef = today['ef'] - avg_ef
    
    # Clasificación sesión
    if today['kj'] > 1800:
        sesion_tipo = "LARGA (>1800 kJ)"
        sesion_color = C_ACCENT
    elif today['kj'] > 1200:
        sesion_tipo = "MEDIA-LARGA (1200-1800 kJ)"
        sesion_color = C_GOLD
    else:
        sesion_tipo = "MEDIA (<1200 kJ)"
        sesion_color = C_GREEN

    exec_data = [
        ["🚴 Sesión", f"Ruta Oliva S · {fmt_time(today['dur_s'])} · {today['km']} km · {today['elev']}m D+"],
        ["⚡ Carga", f"TSS {today['tss']} · {today['kj']} kJ · IF {today['if_']:.3f} — Clasificación: {sesion_tipo}"],
        ["🎯 Hallazgo clave", f"EF {today['ef']:.4f} ({delta_ef:+.4f} vs media) · NP {today['np']}W ({delta_np:+.0f}W vs media)"],
        ["⚠️ Riesgo/Limitación", f"FC media {today['hr']} bpm ({delta_hr:+.0f} vs media) · Cadencia baja {today['cad']} rpm — calor {today['temp']}°C"],
        ["✅ Acción inmediata", "24-48h recuperación activa Z1 · Hidratación post · Control cadencia próxima sesión"],
        ["📊 Contexto", f"2ª sesión larga en 5 días (TSS acumulado alto) · Temporada en bloque productivo"],
    ]
    
    exec_table = Table(exec_data, colWidths=[3.8*cm, 13.2*cm])
    exec_table.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (0,-1), colors.HexColor(C_DARK_BG)),
        ('BACKGROUND', (1,0), (1,-1), colors.HexColor(C_LIGHT_BG)),
        ('BACKGROUND', (0,0), (-1,0), colors.HexColor(C_ACCENT2)),
        ('BACKGROUND', (0,2), (-1,2), colors.HexColor("#e8f4e8")),
        ('BACKGROUND', (0,3), (-1,3), colors.HexColor("#fff3cd")),
        ('TEXTCOLOR', (0,0), (0,-1), colors.white),
        ('TEXTCOLOR', (0,0), (-1,0), colors.white),
        ('FONTNAME', (0,0), (-1,-1), 'Helvetica'),
        ('FONTNAME', (0,0), (0,-1), 'Helvetica-Bold'),
        ('FONTSIZE', (0,0), (-1,-1), 9),
        ('PADDING', (0,0), (-1,-1), 7),
        ('ROWBACKGROUNDS', (1,1), (1,-1), [colors.white, colors.HexColor(C_LIGHT_BG)]),
        ('GRID', (0,0), (-1,-1), 0.5, colors.HexColor("#cccccc")),
        ('VALIGN', (0,0), (-1,-1), 'MIDDLE'),
    ]))
    story.append(exec_table)
    story.append(Spacer(1, 0.4*cm))
    
    # ── MÉTRICAS HOY ──────────────────────────────────────────────────────────
    story.append(Paragraph("⚡ MÉTRICAS SESIÓN HOY", style_h2))
    
    # Tarjetas de métricas en una tabla 4x2
    def metric_cell(label, val, unit="", delta=None, delta_good="higher"):
        txt = f'<b>{val}</b> <font size="8">{unit}</font>'
        delta_txt = ""
        if delta is not None:
            sign = "▲" if delta > 0 else "▼"
            col = C_GREEN if (delta > 0 and delta_good == "higher") or (delta < 0 and delta_good == "lower") else C_ACCENT
            delta_txt = f'<br/><font size="7" color="{col}">{sign} {abs(delta):.1f} vs media</font>'
        return Paragraph(f'<font size="8" color="#666666">{label}</font><br/><font size="14" color="{C_PRIMARY}"><b>{val}</b></font> <font size="9" color="#444">{unit}</font>{delta_txt}', styles['Normal'])
    
    metrics_data = [
        [metric_cell("Potencia Media", f"{today['avg_w']}", "W"),
         metric_cell("NP (Potencia Normalizada)", f"{today['np']}", "W", delta_np, "higher"),
         metric_cell("Factor de Intensidad", f"{today['if_']:.3f}", "", today['if_'] - avg_if, "higher"),
         metric_cell("TSS", f"{today['tss']}", "", today['tss'] - np.mean([r['tss'] for r in others]), "higher")],
        [metric_cell("FC Media", f"{today['hr']}", "bpm", delta_hr, "lower"),
         metric_cell("Factor de Eficiencia", f"{today['ef']:.4f}", "", delta_ef, "higher"),
         metric_cell("Cadencia Media", f"{today['cad']}", "rpm"),
         metric_cell("Temperatura", f"{today['temp']}", "°C")],
        [metric_cell("Energía Total", f"{today['kj']}", "kJ", today['kj'] - avg_kj, "higher"),
         metric_cell("Distancia", f"{today['km']}", "km"),
         metric_cell("Desnivel +", f"{today['elev']}", "m"),
         metric_cell("Duración", fmt_time(today['dur_s']), "")],
    ]
    
    metrics_table = Table(metrics_data, colWidths=[4.25*cm]*4)
    metrics_table.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,-1), colors.HexColor(C_LIGHT_BG)),
        ('GRID', (0,0), (-1,-1), 1, colors.white),
        ('PADDING', (0,0), (-1,-1), 10),
        ('VALIGN', (0,0), (-1,-1), 'MIDDLE'),
        ('ALIGN', (0,0), (-1,-1), 'CENTER'),
        ('ROWBACKGROUNDS', (0,0), (-1,-1), [colors.HexColor("#f0f4ff"), colors.HexColor("#fff8f0"), colors.HexColor("#f0fff4")]),
    ]))
    story.append(metrics_table)
    story.append(Spacer(1, 0.4*cm))
    
    # ── RADAR CHART ──────────────────────────────────────────────────────────
    story.append(Paragraph("🕸 PERFIL DE RENDIMIENTO — HOY vs MEDIA TEMPORADA", style_h2))
    
    radar_buf = make_radar_chart(today)
    radar_img = Image(radar_buf, width=9*cm, height=9*cm)
    
    # Análisis textual junto al radar
    analysis_lines = [
        ("NP (W)", today['np'], avg_np, "W", "Potencia normalizada"),
        ("IF", today['if_'], avg_if, "", "Intensidad relativa al FTP"),
        ("EF", today['ef'], avg_ef, "", "Eficiencia aeróbica (NP/HR)"),
        ("Cadencia", today['cad'], np.mean([r['cad'] for r in others]), "rpm", "Frecuencia de pedaleo"),
        ("HR", today['hr'], avg_hr, "bpm", "Frecuencia cardíaca media"),
        ("kJ", today['kj'], avg_kj, "kJ", "Energía total"),
    ]
    
    anal_rows = [["Métrica", "Hoy", "Media", "Δ", "Tendencia"]]
    for metric, val_h, val_m, unit, desc in analysis_lines:
        delta = val_h - val_m
        pct = (delta/val_m)*100 if val_m else 0
        if abs(pct) < 2:
            tend = "→ Similar"
            tend_col = C_GREY
        elif pct > 0:
            tend = f"▲ +{pct:.1f}%"
            tend_col = C_GREEN
        else:
            tend = f"▼ {pct:.1f}%"
            tend_col = C_ACCENT
        
        anal_rows.append([
            desc,
            f"{val_h:.1f} {unit}",
            f"{val_m:.1f} {unit}",
            f"{delta:+.1f}",
            Paragraph(f'<font color="{tend_col}"><b>{tend}</b></font>', styles['Normal'])
        ])
    
    anal_table = Table(anal_rows, colWidths=[3.8*cm, 1.8*cm, 1.8*cm, 1.4*cm, 2.3*cm])
    anal_table.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), colors.HexColor(C_ACCENT2)),
        ('TEXTCOLOR', (0,0), (-1,0), colors.white),
        ('FONTNAME', (0,0), (-1,0), 'Helvetica-Bold'),
        ('FONTSIZE', (0,0), (-1,-1), 8),
        ('PADDING', (0,0), (-1,-1), 5),
        ('GRID', (0,0), (-1,-1), 0.5, colors.HexColor("#cccccc")),
        ('ROWBACKGROUNDS', (0,1), (-1,-1), [colors.white, colors.HexColor(C_LIGHT_BG)]),
        ('ALIGN', (1,0), (-1,-1), 'CENTER'),
        ('VALIGN', (0,0), (-1,-1), 'MIDDLE'),
        ('BACKGROUND', (0,1), (-1,1), colors.HexColor("#e8f0ff")),
    ]))
    
    radar_analysis = Table([[radar_img, anal_table]], colWidths=[9.5*cm, 7.5*cm])
    radar_analysis.setStyle(TableStyle([
        ('VALIGN', (0,0), (-1,-1), 'MIDDLE'),
        ('PADDING', (0,0), (-1,-1), 5),
    ]))
    story.append(radar_analysis)
    story.append(Spacer(1, 0.4*cm))
    
    # ── TABLA COMPARACIÓN COMPLETA ────────────────────────────────────────────
    story.append(Paragraph("📊 TABLA COMPARACIÓN — 8 SESIONES OLIVA S 2026", style_h2))
    
    comp_header = ["Fecha", "Dur.", "Km", "NP\n(W)", "IF", "HR\n(bpm)", "EF", "Cad.\n(rpm)", "kJ", "TSS", "Temp\n(°C)", "D+\n(m)"]
    comp_rows = [comp_header]
    
    for r in RIDES:
        dur = fmt_time(r['dur_s'])
        row = [
            Paragraph(f'<b>{r["label"]}</b>' if r['hoy'] else r['label'], styles['Normal']),
            dur, str(r['km']),
            str(r['np']), f"{r['if_']:.3f}",
            str(r['hr']), f"{r['ef']:.4f}",
            str(r['cad']), str(r['kj']),
            str(r['tss']), str(r['temp']), str(r['elev'])
        ]
        comp_rows.append(row)
    
    # Fila de promedios
    avg_row = [
        Paragraph('<font color="#f5a623"><b>MEDIA</b></font>', styles['Normal']),
        fmt_time(int(np.mean([r['dur_s'] for r in RIDES]))),
        f"{np.mean([r['km'] for r in RIDES]):.1f}",
        f"{np.mean([r['np'] for r in RIDES]):.0f}",
        f"{np.mean([r['if_'] for r in RIDES]):.3f}",
        f"{np.mean([r['hr'] for r in RIDES]):.0f}",
        f"{np.mean([r['ef'] for r in RIDES]):.4f}",
        f"{np.mean([r['cad'] for r in RIDES]):.1f}",
        f"{np.mean([r['kj'] for r in RIDES]):.0f}",
        f"{np.mean([r['tss'] for r in RIDES]):.0f}",
        f"{np.mean([r['temp'] for r in RIDES]):.1f}",
        f"{np.mean([r['elev'] for r in RIDES]):.0f}",
    ]
    comp_rows.append(avg_row)
    
    col_w = [2.5*cm, 1.4*cm, 1.2*cm, 1.2*cm, 1.1*cm, 1.2*cm, 1.4*cm, 1.2*cm, 1.1*cm, 1.1*cm, 1.2*cm, 1.2*cm]
    comp_table = Table(comp_rows, colWidths=col_w)
    
    comp_style = [
        ('BACKGROUND', (0,0), (-1,0), colors.HexColor(C_PRIMARY)),
        ('TEXTCOLOR', (0,0), (-1,0), colors.white),
        ('FONTNAME', (0,0), (-1,0), 'Helvetica-Bold'),
        ('FONTSIZE', (0,0), (-1,-1), 8),
        ('PADDING', (0,0), (-1,-1), 5),
        ('GRID', (0,0), (-1,-1), 0.5, colors.HexColor("#cccccc")),
        ('ROWBACKGROUNDS', (0,1), (-1,-2), [colors.white, colors.HexColor(C_LIGHT_BG)]),
        ('ALIGN', (1,0), (-1,-1), 'CENTER'),
        ('VALIGN', (0,0), (-1,-1), 'MIDDLE'),
        # Fila HOY
        ('BACKGROUND', (0,1), (-1,1), colors.HexColor("#fff0f3")),
        ('FONTNAME', (0,1), (-1,1), 'Helvetica-Bold'),
        ('TEXTCOLOR', (0,1), (-1,1), colors.HexColor(C_ACCENT)),
        # Fila media
        ('BACKGROUND', (0,-1), (-1,-1), colors.HexColor(C_DARK_BG)),
        ('TEXTCOLOR', (0,-1), (-1,-1), colors.HexColor(C_GOLD)),
        ('FONTNAME', (0,-1), (-1,-1), 'Helvetica-Bold'),
    ]
    comp_table.setStyle(TableStyle(comp_style))
    story.append(comp_table)
    story.append(Spacer(1, 0.3*cm))
    story.append(Paragraph("★ HOY = sesión analizada del 14 de julio 2026 | MEDIA incluye las 8 sesiones", style_note))
    story.append(Spacer(1, 0.4*cm))
    
    # ── GRÁFICAS DE BARRAS ────────────────────────────────────────────────────
    story.append(Paragraph("📈 COMPARACIÓN VISUAL — 8 MÉTRICAS CLAVE", style_h2))
    bars_buf = make_comparison_bars()
    bars_img = Image(bars_buf, width=17*cm, height=7.5*cm)
    story.append(bars_img)
    story.append(Spacer(1, 0.4*cm))
    
    # ── TENDENCIA TEMPORAL ────────────────────────────────────────────────────
    story.append(Paragraph("📉 EVOLUCIÓN TEMPORAL — NP · IF · EF · FC", style_h2))
    trend_buf = make_trend_chart()
    trend_img = Image(trend_buf, width=17*cm, height=5.5*cm)
    story.append(trend_img)
    story.append(Spacer(1, 0.4*cm))
    
    # ── ANÁLISIS CUALITATIVO ──────────────────────────────────────────────────
    story.append(Paragraph("🔬 ANÁLISIS TÉCNICO DETALLADO", style_h2))
    
    analysis_sections = [
        ("POTENCIA Y CARGA", [
            f"NP de {today['np']}W representa un IF {today['if_']:.3f} sobre FTP estimado {FTP}W — sesión de carácter Z2-Z3 sostenido.",
            f"TSS {today['tss']} en {fmt_time(today['dur_s'])} posiciona esta sesión como ALTA carga individual.",
            f"Comparado con la media de {avg_np:.0f}W NP del grupo de referencia, HOY es {delta_np:+.0f}W — sesión {('más suave' if delta_np < 0 else 'más intensa')} de lo habitual.",
            f"Total energético {today['kj']} kJ. Para rutas objetivo +3000 kJ se necesita ~{(3000/today['kj']*100):.0f}% más de energía.",
        ]),
        ("FACTOR DE EFICIENCIA AERÓBICA (EF)", [
            f"EF = NP/FC = {today['np']}/{today['hr']} = {today['ef']:.4f}",
            f"Media histórica EF: {avg_ef:.4f} | HOY: {today['ef']:.4f} ({delta_ef:+.4f})",
            f"EF {'por encima' if delta_ef > 0 else 'por debajo'} de la media indica {'mejor' if delta_ef > 0 else 'menor'} eficiencia cardíaca en esta sesión.",
            "EF >1.10 es señal de buena forma aeróbica. EF <1.00 puede indicar fatiga, calor excesivo o esfuerzo inadecuado.",
            f"Con temperatura {today['temp']}°C hay penalización térmica estimada en FC (+3-8 bpm), lo que puede subestimar la EF real.",
        ]),
        ("FRECUENCIA CARDÍACA", [
            f"FC media {today['hr']} bpm vs media {avg_hr:.0f} bpm del grupo — {delta_hr:+.0f} bpm.",
            f"Con calor de {today['temp']}°C la FC tiende a ser {'+3-8' if today['temp'] > 27 else '±0-3'} bpm superior a condiciones neutras (20°C).",
            "Cardio drift: en sesiones largas >3h la FC sube progresivamente aunque la potencia sea constante — efecto normal.",
            f"FC {today['hr']} bpm en contexto de {fmt_time(today['dur_s'])} de esfuerzo sugiere {'buena gestión de intensidad' if today['hr'] < 150 else 'esfuerzo elevado sostenido'}.",
        ]),
        ("CADENCIA", [
            f"Cadencia media {today['cad']} rpm — rango óptimo recomendado 80-90 rpm para resistencia.",
            f"{'⚠️ Cadencia baja respecto al óptimo — puede indicar fatiga muscular o terreno con desnivel' if today['cad'] < 78 else '✓ Cadencia en rango aceptable para este tipo de ruta.'}",
            f"Comparando con la sesión del 11-Jul ({RIDES[1]['cad']} rpm) hay diferencia de {today['cad']-RIDES[1]['cad']:.1f} rpm — la ruta con más desnivel ({today['elev']}m vs {RIDES[1]['elev']}m) explica cadencia más baja.",
            "Para rutas largas con objetivo de eficiencia metabólica: mantener ≥80 rpm reduce el coste energético muscular.",
        ]),
    ]
    
    for section_title, points in analysis_sections:
        story.append(Paragraph(section_title, style_h3))
        for point in points:
            story.append(Paragraph(f"• {point}", style_bullet))
        story.append(Spacer(1, 0.2*cm))
    
    # ── ZONAS DE POTENCIA ─────────────────────────────────────────────────────
    story.append(Paragraph("🎯 CONTEXTO EN ZONAS DE POTENCIA (FTP ~210W)", style_h2))
    
    zones_data = [
        ["Zona", "Nombre", "%FTP", "Vatios", "NP Hoy", "Clasificación"],
        ["Z1", "Recuperación", "<55%", "<116W", "", ""],
        ["Z2", "Resistencia", "56-75%", "118-158W", f"✓ NP {today['np']}W", "← RANGO SESIÓN"],
        ["Z3", "Tempo", "76-90%", "160-189W", "", ""],
        ["Z4", "Umbral", "91-105%", "191-221W", "", ""],
        ["SS", "Sweet Spot", "88-93%", "185-195W", "", ""],
    ]
    
    zones_table = Table(zones_data, colWidths=[1.2*cm, 3*cm, 2*cm, 2.5*cm, 3.5*cm, 4.8*cm])
    zones_table.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), colors.HexColor(C_PRIMARY)),
        ('TEXTCOLOR', (0,0), (-1,0), colors.white),
        ('FONTNAME', (0,0), (-1,0), 'Helvetica-Bold'),
        ('FONTSIZE', (0,0), (-1,-1), 8),
        ('PADDING', (0,0), (-1,-1), 5),
        ('GRID', (0,0), (-1,-1), 0.5, colors.HexColor("#cccccc")),
        ('BACKGROUND', (0,2), (-1,2), colors.HexColor("#e8f4e8")),
        ('FONTNAME', (0,2), (-1,2), 'Helvetica-Bold'),
        ('TEXTCOLOR', (0,2), (0,2), colors.HexColor(C_GREEN)),
        ('ROWBACKGROUNDS', (0,1), (-1,-1), [colors.white, colors.HexColor(C_LIGHT_BG)]),
        ('ALIGN', (2,0), (-1,-1), 'CENTER'),
        ('VALIGN', (0,0), (-1,-1), 'MIDDLE'),
    ]))
    story.append(zones_table)
    story.append(Spacer(1, 0.3*cm))
    
    # ── RECOMENDACIONES ───────────────────────────────────────────────────────
    story.append(Paragraph("✅ RECOMENDACIONES POST-SESIÓN", style_h2))
    
    recs = [
        ("RECUPERACIÓN INMEDIATA (0-2h)", [
            "Ingesta 1-1.2g/kg carbohidratos en los primeros 30 min post-sesión.",
            f"Rehidratación: estimar ~{today['dur_s']//3600 * 0.7:.1f}L de pérdida hídrica (ref: ~0.5-1L/h en calor).",
            "Proteína 0.3-0.4g/kg para síntesis muscular.",
        ]),
        ("PRÓXIMAS 24-48 HORAS", [
            f"Con TSS {today['tss']} se recomienda día de descanso activo Z1 (<60 min, <116W) mañana.",
            "No realizar sesiones de calidad (intervalos, Tempo, SS) hasta recuperación completa.",
            "Monitorizar FC reposo al despertar — si >5 bpm sobre normal, extender recuperación.",
        ]),
        ("PRÓXIMA SESIÓN OLIVA S (MEJORA)", [
            f"Objetivo: mantener NP >{today['np']+5}W con FC ≤{today['hr']-3} bpm → mejora EF >{today['ef']+0.03:.4f}.",
            "Gestionar cadencia ≥80 rpm en sectores llanos para mejorar eficiencia.",
            f"Si temperatura <25°C deberías ver EF ≥1.10 de forma natural.",
            "Para escalar a 3000 kJ: aumentar duración 20-25% en condiciones similares.",
        ]),
    ]
    
    for rec_title, rec_points in recs:
        story.append(Paragraph(rec_title, style_h3))
        for rp in rec_points:
            story.append(Paragraph(f"→ {rp}", style_bullet))
        story.append(Spacer(1, 0.15*cm))
    
    story.append(Spacer(1, 0.5*cm))
    story.append(HRFlowable(width="100%", thickness=1, color=colors.HexColor(C_ACCENT)))
    story.append(Spacer(1, 0.2*cm))
    story.append(Paragraph(
        f'<font size="8" color="#999999">Generado por Cycling Platform · Juan Panero · {datetime.now().strftime("%d/%m/%Y %H:%M")} · FTP referencia {FTP}W</font>',
        ParagraphStyle('Footer', alignment=TA_CENTER, fontSize=8, textColor=colors.HexColor(C_GREY))
    ))
    
    # BUILD
    doc.build(story, onFirstPage=add_page_bg_and_header, onLaterPages=add_page_bg_and_header)
    print(f"PDF generado: {OUTPUT_PDF}")
    return OUTPUT_PDF


if __name__ == "__main__":
    output = gen_pdf()
    print(f"✓ PDF creado correctamente: {output}")
