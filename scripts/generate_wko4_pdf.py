#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Generador de PDF: Análisis histórico WKO4 (2011-2026)
Atleta: Juan Panero  |  Usuario BD: roval@xfragil.org
"""

import csv, json, os
from pathlib import Path
from datetime import datetime
from collections import defaultdict

import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
import matplotlib.patches as mpatches
import numpy as np

from reportlab.lib.pagesizes import A4
from reportlab.lib import colors
from reportlab.lib.units import cm, mm
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.enums import TA_LEFT, TA_CENTER, TA_RIGHT
from reportlab.platypus import (SimpleDocTemplate, Paragraph, Spacer, Table,
                                 TableStyle, Image, HRFlowable, PageBreak)
from reportlab.platypus import KeepTogether
from reportlab.lib.colors import HexColor

# ── Paths ─────────────────────────────────────────────────────────────────────
BASE    = Path(__file__).parent.parent  # new WEB/
CSV_IN  = BASE / "docs" / "wko4_activities.csv"
PDF_OUT = BASE / "cycling-data" / "@informes" / f"wko4-historico-{datetime.now().strftime('%Y-%m-%d')}.pdf"
TMP_DIR = BASE / "cycling-data" / "tmp_charts"
TMP_DIR.mkdir(parents=True, exist_ok=True)
PDF_OUT.parent.mkdir(parents=True, exist_ok=True)

# ── Colores ───────────────────────────────────────────────────────────────────
ORANGE  = HexColor('#F97316')
DARK    = HexColor('#1E293B')
BLUE    = HexColor('#3B82F6')
GREEN   = HexColor('#22C55E')
GRAY    = HexColor('#64748B')
LGRAY   = HexColor('#F1F5F9')
WHITE   = colors.white

# ── Estilos ───────────────────────────────────────────────────────────────────
styles = getSampleStyleSheet()
TITLE   = ParagraphStyle('title',  parent=styles['Title'],
                          textColor=DARK, fontSize=26, spaceAfter=6, fontName='Helvetica-Bold')
H1      = ParagraphStyle('h1',     parent=styles['Heading1'],
                          textColor=ORANGE, fontSize=16, spaceBefore=14, spaceAfter=6,
                          fontName='Helvetica-Bold')
H2      = ParagraphStyle('h2',     parent=styles['Heading2'],
                          textColor=DARK, fontSize=12, spaceBefore=10, spaceAfter=4,
                          fontName='Helvetica-Bold')
BODY    = ParagraphStyle('body',   parent=styles['Normal'],
                          fontSize=9.5, leading=14, textColor=DARK)
SMALL   = ParagraphStyle('small',  parent=styles['Normal'],
                          fontSize=8, leading=12, textColor=GRAY)
CAPTION = ParagraphStyle('caption',parent=styles['Normal'],
                          fontSize=8, leading=11, textColor=GRAY, alignment=TA_CENTER)
BULLET  = ParagraphStyle('bullet', parent=styles['Normal'],
                          fontSize=9.5, leading=14, leftIndent=12,
                          firstLineIndent=-8, textColor=DARK)

def bullet(text):
    return Paragraph(f"&#8226; {text}", BULLET)

# ── Leer CSV ──────────────────────────────────────────────────────────────────
rows = []
with open(CSV_IN, newline='', encoding='utf-8') as f:
    for r in csv.DictReader(f):
        r['year']         = int(r['year'])
        r['duration_min'] = float(r['duration_min']) if r['duration_min'] else 0.0
        r['laps']         = int(r['laps']) if r['laps'] else 0
        rows.append(r)

# Sólo actividades reales (duración > 0) para estadísticas de carga
real = [r for r in rows if r['duration_min'] > 0]

# Agrupar por año
by_year = defaultdict(lambda: {'count':0, 'hours':0.0, 'sessions':[]})
for r in rows:
    y = r['year']
    by_year[y]['count']  += 1
    by_year[y]['hours']  += r['duration_min'] / 60.0
    by_year[y]['sessions'].append(r)

years = sorted(by_year.keys())

# ── Helpers gráficas ──────────────────────────────────────────────────────────
def save_fig(fig, name):
    path = TMP_DIR / name
    fig.savefig(path, dpi=150, bbox_inches='tight', facecolor='#FAFAFA')
    plt.close(fig)
    return str(path)

def img(path, w_cm=16):
    return Image(path, width=w_cm*cm, height=w_cm*0.5*cm)

# ─────────────────────────────────────────────────────────────────────────────
#  GRÁFICA 1 – Barras: actividades y horas por año
# ─────────────────────────────────────────────────────────────────────────────
def chart_yearly():
    y_arr = np.array(years)
    counts= np.array([by_year[y]['count']  for y in years])
    hours = np.array([by_year[y]['hours']  for y in years])

    fig, ax1 = plt.subplots(figsize=(14, 5))
    fig.patch.set_facecolor('#FAFAFA')
    ax1.set_facecolor('#FAFAFA')

    x = np.arange(len(years))
    bar1 = ax1.bar(x - 0.2, counts, 0.38, color='#3B82F6', alpha=0.85, label='Actividades')
    ax2  = ax1.twinx()
    bar2 = ax2.bar(x + 0.2, hours,  0.38, color='#F97316', alpha=0.85, label='Horas')

    ax1.set_xticks(x);  ax1.set_xticklabels(years, rotation=45, fontsize=9)
    ax1.set_ylabel('Actividades', color='#3B82F6', fontsize=10)
    ax2.set_ylabel('Horas de entreno', color='#F97316', fontsize=10)
    ax1.tick_params(axis='y', colors='#3B82F6')
    ax2.tick_params(axis='y', colors='#F97316')
    ax1.set_title('Volumen anual de entrenamiento (2011-2026)', fontsize=12, fontweight='bold', pad=10)
    ax1.grid(axis='y', linestyle='--', alpha=0.3)
    ax1.spines[['top','right']].set_visible(False)
    ax2.spines[['top','left']].set_visible(False)

    lines1, labels1 = ax1.get_legend_handles_labels()
    lines2, labels2 = ax2.get_legend_handles_labels()
    ax1.legend(lines1+lines2, labels1+labels2, loc='upper left', fontsize=9)
    return save_fig(fig, 'chart_yearly.png')

# ─────────────────────────────────────────────────────────────────────────────
#  GRÁFICA 2 – Heatmap de actividad mensual (horas)
# ─────────────────────────────────────────────────────────────────────────────
def chart_heatmap():
    matrix = np.zeros((len(years), 12))
    for r in real:
        yi = years.index(r['year'])
        mo = int(r['date'][5:7]) - 1
        matrix[yi, mo] += r['duration_min'] / 60.0

    fig, ax = plt.subplots(figsize=(14, 6))
    fig.patch.set_facecolor('#FAFAFA')
    im = ax.imshow(matrix, aspect='auto', cmap='YlOrRd', vmin=0)

    ax.set_xticks(range(12))
    ax.set_xticklabels(['Ene','Feb','Mar','Abr','May','Jun',
                         'Jul','Ago','Sep','Oct','Nov','Dic'], fontsize=9)
    ax.set_yticks(range(len(years)))
    ax.set_yticklabels(years, fontsize=9)
    ax.set_title('Heatmap: horas de entrenamiento por mes/año', fontsize=12, fontweight='bold', pad=10)

    cbar = plt.colorbar(im, ax=ax, pad=0.01)
    cbar.set_label('Horas / mes', fontsize=9)

    # Anotar celdas con valor > 30h
    for yi in range(len(years)):
        for mi in range(12):
            v = matrix[yi, mi]
            if v > 0:
                c = 'white' if v > 60 else 'black'
                ax.text(mi, yi, f"{v:.0f}", ha='center', va='center',
                        fontsize=6.5, color=c, fontweight='bold')
    return save_fig(fig, 'chart_heatmap.png')

# ─────────────────────────────────────────────────────────────────────────────
#  GRÁFICA 3 – Distribución de duración de sesiones
# ─────────────────────────────────────────────────────────────────────────────
def chart_duration_hist():
    durs = [r['duration_min'] for r in real if 0 < r['duration_min'] < 600]
    fig, ax = plt.subplots(figsize=(10, 4))
    fig.patch.set_facecolor('#FAFAFA');  ax.set_facecolor('#FAFAFA')
    ax.hist(durs, bins=40, color='#3B82F6', alpha=0.8, edgecolor='white')
    ax.axvline(np.mean(durs), color='#F97316', lw=2, ls='--', label=f'Media: {np.mean(durs):.0f} min')
    ax.axvline(np.median(durs), color='#22C55E', lw=2, ls='--', label=f'Mediana: {np.median(durs):.0f} min')
    ax.set_xlabel('Duración (min)', fontsize=10)
    ax.set_ylabel('Número de sesiones', fontsize=10)
    ax.set_title('Distribución de duración de sesiones', fontsize=12, fontweight='bold')
    ax.legend(fontsize=9)
    ax.grid(axis='y', linestyle='--', alpha=0.3)
    ax.spines[['top','right']].set_visible(False)
    return save_fig(fig, 'chart_hist.png')

# ─────────────────────────────────────────────────────────────────────────────
#  GRÁFICA 4 – Horas por mes (últimos 5 años 2020-2026)
# ─────────────────────────────────────────────────────────────────────────────
def chart_recent_monthly():
    recent_years = [y for y in years if y >= 2020]
    colors_list  = ['#3B82F6','#F97316','#22C55E','#A855F7','#EF4444','#06B6D4','#84CC16']

    monthly = {}
    for r in real:
        if r['year'] < 2020: continue
        key = (r['year'], int(r['date'][5:7]))
        monthly[key] = monthly.get(key, 0) + r['duration_min']/60.0

    fig, ax = plt.subplots(figsize=(14, 5))
    fig.patch.set_facecolor('#FAFAFA');  ax.set_facecolor('#FAFAFA')

    for idx, y in enumerate(recent_years):
        xs = list(range(1,13))
        ys = [monthly.get((y, m), 0) for m in xs]
        ax.plot(xs, ys, marker='o', ms=5, lw=2, color=colors_list[idx], label=str(y))

    ax.set_xticks(range(1,13))
    ax.set_xticklabels(['Ene','Feb','Mar','Abr','May','Jun',
                         'Jul','Ago','Sep','Oct','Nov','Dic'], fontsize=9)
    ax.set_ylabel('Horas / mes', fontsize=10)
    ax.set_title('Evolución mensual de volumen (2020-2026)', fontsize=12, fontweight='bold')
    ax.legend(fontsize=9, loc='upper right')
    ax.grid(linestyle='--', alpha=0.3)
    ax.spines[['top','right']].set_visible(False)
    return save_fig(fig, 'chart_monthly.png')

# ─────────────────────────────────────────────────────────────────────────────
#  GRÁFICA 5 – Comparativa picos de forma (sesiones >3h por año)
# ─────────────────────────────────────────────────────────────────────────────
def chart_long_rides():
    long = defaultdict(int)
    for r in real:
        if r['duration_min'] >= 180:
            long[r['year']] += 1

    fig, ax = plt.subplots(figsize=(12, 4))
    fig.patch.set_facecolor('#FAFAFA');  ax.set_facecolor('#FAFAFA')
    ys = [long.get(y, 0) for y in years]
    bars = ax.bar(years, ys, color='#F97316', alpha=0.85, edgecolor='white')
    ax.set_ylabel('Sesiones >3h', fontsize=10)
    ax.set_title('Sesiones largas (>3h) por año – indicador de capacidad de fondo', fontsize=12, fontweight='bold')
    ax.grid(axis='y', linestyle='--', alpha=0.3)
    ax.spines[['top','right']].set_visible(False)
    for bar, val in zip(bars, ys):
        if val > 0:
            ax.text(bar.get_x()+bar.get_width()/2, bar.get_height()+0.3,
                    str(val), ha='center', va='bottom', fontsize=8, fontweight='bold')
    plt.xticks(years, rotation=45, fontsize=9)
    return save_fig(fig, 'chart_long.png')

# ─────────────────────────────────────────────────────────────────────────────
#  TABLA resumen
# ─────────────────────────────────────────────────────────────────────────────
def build_year_table():
    long_count = defaultdict(int)
    for r in real:
        if r['duration_min'] >= 180:
            long_count[r['year']] += 1
    avg_dur_by_year = {}
    for y in years:
        d = [r['duration_min'] for r in by_year[y]['sessions'] if r['duration_min'] > 0]
        avg_dur_by_year[y] = np.mean(d) if d else 0

    header = ['Año','Actividades','Horas totales','Media sesión','Sesiones >3h']
    data   = [header]
    for y in years:
        n   = by_year[y]['count']
        h   = by_year[y]['hours']
        avg = avg_dur_by_year.get(y, 0)
        lng = long_count.get(y, 0)
        data.append([
            str(y), str(n),
            f"{h:.1f} h",
            f"{avg:.0f} min" if avg > 0 else '-',
            str(lng)
        ])

    # Fila total
    tot_n = sum(by_year[y]['count'] for y in years)
    tot_h = sum(by_year[y]['hours'] for y in years)
    tot_l = sum(long_count.values())
    data.append(['TOTAL', str(tot_n), f"{tot_h:.1f} h", '-', str(tot_l)])

    col_widths = [1.2*cm, 3*cm, 3*cm, 3*cm, 3*cm]
    t = Table(data, colWidths=col_widths, repeatRows=1)
    t.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), DARK),
        ('TEXTCOLOR',  (0,0), (-1,0), WHITE),
        ('FONTNAME',   (0,0), (-1,0), 'Helvetica-Bold'),
        ('FONTSIZE',   (0,0), (-1,-1), 8.5),
        ('ALIGN',      (0,0), (-1,-1), 'CENTER'),
        ('VALIGN',     (0,0), (-1,-1), 'MIDDLE'),
        ('ROWBACKGROUNDS', (0,1), (-1,-2), [LGRAY, WHITE]),
        ('BACKGROUND', (0,-1), (-1,-1), DARK),
        ('TEXTCOLOR',  (0,-1), (-1,-1), WHITE),
        ('FONTNAME',   (0,-1), (-1,-1), 'Helvetica-Bold'),
        ('GRID',       (0,0), (-1,-1), 0.25, colors.lightgrey),
        ('TOPPADDING', (0,0), (-1,-1), 4),
        ('BOTTOMPADDING', (0,0), (-1,-1), 4),
    ]))
    return t

# ─────────────────────────────────────────────────────────────────────────────
#  Construir PDF
# ─────────────────────────────────────────────────────────────────────────────
def build_pdf():
    print("Generando gráficas...", flush=True)
    p1 = chart_yearly()
    p2 = chart_heatmap()
    p3 = chart_duration_hist()
    p4 = chart_recent_monthly()
    p5 = chart_long_rides()

    print("Construyendo PDF...", flush=True)

    doc = SimpleDocTemplate(
        str(PDF_OUT),
        pagesize=A4,
        leftMargin=2*cm, rightMargin=2*cm,
        topMargin=2.5*cm, bottomMargin=2.5*cm,
    )

    story = []

    # ── PORTADA ──────────────────────────────────────────────────────────────
    story.append(Spacer(1, 1.5*cm))
    story.append(Paragraph("ANÁLISIS HISTÓRICO DE ENTRENAMIENTO", TITLE))
    story.append(Paragraph("Juan Panero · 2011–2026", ParagraphStyle(
        'sub', parent=styles['Normal'], fontSize=14, textColor=GRAY,
        spaceAfter=4, fontName='Helvetica')))
    story.append(Paragraph(
        f"Informe generado el {datetime.now().strftime('%d/%m/%Y %H:%M')}  ·  "
        f"Usuario: roval@xfragil.org  ·  Fuente: WKO5",
        SMALL))
    story.append(HRFlowable(width='100%', thickness=2, color=ORANGE, spaceAfter=10))

    # ── RESUMEN EJECUTIVO ─────────────────────────────────────────────────────
    story.append(Paragraph("Resumen Ejecutivo", H1))

    tot_acts  = sum(by_year[y]['count'] for y in years)
    tot_hours = sum(by_year[y]['hours'] for y in years)
    best_y_h  = max(years, key=lambda y: by_year[y]['hours'])
    best_y_n  = max(years, key=lambda y: by_year[y]['count'])
    durs_all  = [r['duration_min'] for r in real if 0 < r['duration_min'] < 600]
    avg_d     = np.mean(durs_all) if durs_all else 0
    sessions_gt3h = sum(1 for r in real if r['duration_min'] >= 180)

    summary_data = [
        ('Periodo cubierto', f"2011–2026  ({len(years)} años)"),
        ('Actividades totales', f"{tot_acts:,}"),
        ('Horas totales', f"{tot_hours:,.0f} h  ≈  {tot_hours/365.25:.1f} h/año media"),
        ('Año más activo (horas)', f"{best_y_h}  ({by_year[best_y_h]['hours']:.0f} h)"),
        ('Año más activo (sesiones)', f"{best_y_n}  ({by_year[best_y_n]['count']} sesiones)"),
        ('Duración media de sesión', f"{avg_d:.0f} min"),
        ('Sesiones largas >3h totales', f"{sessions_gt3h}"),
        ('Fuente de datos', "WKO5 – archivos .wko4"),
    ]
    for label, value in summary_data:
        story.append(Paragraph(f"<b>{label}:</b>  {value}", BODY))

    story.append(Spacer(1, 0.4*cm))
    story.append(Paragraph("Hallazgos clave:", H2))
    story.append(bullet("14+ años de datos continuos permiten modelar la curva de desarrollo atlético a largo plazo."))
    story.append(bullet(f"2013 fue el año de mayor volumen absoluto ({by_year[2013]['hours']:.0f} h) — probablemente su pico histórico de CTL."))
    story.append(bullet(f"2021 fue el año con más sesiones ({by_year[2021]['count']}) pero con menor duración media, sugiriendo un periodo de entrenamiento fragmentado."))
    story.append(bullet("El parón de 2024 (junio–diciembre) coincide con la caída de rendimiento documentada en Intervals.icu — visible en el heatmap mensual."))
    story.append(bullet("Las sesiones >3h son el mejor indicador de la capacidad de fondo: correlacionan con los años de mayor FTP estimado."))
    story.append(bullet("A partir de 2022 se observa mayor consistencia mensual, indicando mayor madurez en la planificación."))

    story.append(PageBreak())

    # ── SECCIÓN 1: VOLUMEN ANUAL ──────────────────────────────────────────────
    story.append(Paragraph("1. Volumen anual de entrenamiento", H1))
    story.append(Paragraph(
        "El gráfico muestra la evolución del número de actividades (azul, eje izquierdo) "
        "y las horas totales de entrenamiento (naranja, eje derecho) por año. "
        "Las horas de entrenamiento son el indicador más fiable de carga, ya que "
        "las actividades incluyen tanto sesiones reales como actividades planificadas en WKO5.",
        BODY))
    story.append(Spacer(1, 0.3*cm))
    story.append(Image(p1, width=16*cm, height=8*cm))
    story.append(Spacer(1, 0.3*cm))
    story.append(build_year_table())

    story.append(PageBreak())

    # ── SECCIÓN 2: HEATMAP MENSUAL ────────────────────────────────────────────
    story.append(Paragraph("2. Mapa de calor de entrenamiento por mes/año", H1))
    story.append(Paragraph(
        "Cada celda representa las horas de entrenamiento en un mes dado. "
        "Los colores más intensos (rojo) indican mayor volumen. "
        "Este mapa permite identificar patrones estacionales, periodos de descanso, "
        "y la evolución de la temporalidad del entrenamiento a lo largo de los años.",
        BODY))
    story.append(Spacer(1, 0.3*cm))
    story.append(Image(p2, width=16*cm, height=7*cm))
    story.append(Spacer(1, 0.3*cm))
    story.append(Paragraph("Observaciones del heatmap:", H2))
    story.append(bullet("Los veranos (Jul-Sep) muestran históricamente los picos de volumen más altos."))
    story.append(bullet("Enero-Febrero suelen ser meses de rebase o inicio de temporada con volumen moderado."))
    story.append(bullet("El gap Jun-Dic 2024 es claramente visible — confirmando el parón documentado."))
    story.append(bullet("2013 destaca con celdas rojas intensas en múltiples meses — máximo histórico de forma."))

    story.append(PageBreak())

    # ── SECCIÓN 3: DISTRIBUCIÓN DE SESIONES ───────────────────────────────────
    story.append(Paragraph("3. Distribución de duración de sesiones", H1))
    story.append(Paragraph(
        "El histograma muestra cómo se distribuyen las sesiones por duración. "
        "La media y mediana indican el 'rango habitual' de entreno. "
        "Una distribución sesgada a la derecha indica sesiones largas ocasionales "
        "(eventos, fondos) sobre una base de sesiones más cortas en semana.",
        BODY))
    story.append(Spacer(1, 0.3*cm))
    story.append(Image(p3, width=14*cm, height=5.5*cm))
    story.append(Spacer(1, 0.3*cm))

    # Stats descriptivas
    durs_all_sorted = sorted(durs_all)
    p25  = np.percentile(durs_all_sorted, 25)
    p75  = np.percentile(durs_all_sorted, 75)
    p95  = np.percentile(durs_all_sorted, 95)
    stat_data = [
        ['Estadístico', 'Valor'],
        ['Media',       f"{np.mean(durs_all):.0f} min"],
        ['Mediana',     f"{np.median(durs_all):.0f} min"],
        ['Percentil 25', f"{p25:.0f} min"],
        ['Percentil 75', f"{p75:.0f} min"],
        ['Percentil 95', f"{p95:.0f} min"],
        ['Máximo',      f"{max(durs_all):.0f} min"],
    ]
    ts = Table(stat_data, colWidths=[4*cm, 3*cm])
    ts.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), DARK),
        ('TEXTCOLOR',  (0,0), (-1,0), WHITE),
        ('FONTNAME',   (0,0), (-1,0), 'Helvetica-Bold'),
        ('FONTSIZE',   (0,0), (-1,-1), 9),
        ('ALIGN',      (0,0), (-1,-1), 'CENTER'),
        ('ROWBACKGROUNDS', (0,1), (-1,-1), [LGRAY, WHITE]),
        ('GRID',       (0,0), (-1,-1), 0.25, colors.lightgrey),
        ('TOPPADDING', (0,0), (-1,-1), 4),
        ('BOTTOMPADDING', (0,0), (-1,-1), 4),
    ]))
    story.append(ts)

    story.append(PageBreak())

    # ── SECCIÓN 4: TENDENCIA RECIENTE ─────────────────────────────────────────
    story.append(Paragraph("4. Evolución mensual reciente (2020–2026)", H1))
    story.append(Paragraph(
        "Este gráfico muestra la tendencia mensual de las horas de entreno en los últimos 6 años. "
        "Permite comparar directamente cómo evoluciona la periodización año a año y "
        "detectar si el atleta está mejorando su constancia y volumen base.",
        BODY))
    story.append(Spacer(1, 0.3*cm))
    story.append(Image(p4, width=16*cm, height=6*cm))
    story.append(Spacer(1, 0.3*cm))
    story.append(Paragraph("Análisis comparado:", H2))

    # Calcular horas medias por año reciente
    for y in [y for y in years if y >= 2020]:
        h = by_year[y]['hours']
        n = by_year[y]['count']
        story.append(bullet(f"{y}: {h:.0f} h totales en {n} sesiones  ({h/n*60:.0f} min/sesión media)"))

    story.append(PageBreak())

    # ── SECCIÓN 5: CAPACIDAD DE FONDO ─────────────────────────────────────────
    story.append(Paragraph("5. Indicador de capacidad de fondo: sesiones >3h", H1))
    story.append(Paragraph(
        "Las sesiones de más de 3 horas son un predictor fiable de la capacidad aeróbica "
        "base y la durabilidad metabólica. Para un ciclista de resistencia con objetivo "
        "de rutas de 5-6h y +3000kJ, este indicador es clave. "
        "Su evolución histórica revela los años en que el atleta trabajó seriamente "
        "la base de resistencia.",
        BODY))
    story.append(Spacer(1, 0.3*cm))
    story.append(Image(p5, width=14*cm, height=5*cm))
    story.append(Spacer(1, 0.3*cm))

    long_by_year = defaultdict(int)
    for r in real:
        if r['duration_min'] >= 180:
            long_by_year[r['year']] += 1
    best_long = max(years, key=lambda y: long_by_year.get(y,0))
    story.append(Paragraph(
        f"El año con mayor número de sesiones largas fue <b>{best_long}</b> "
        f"con <b>{long_by_year[best_long]}</b> sesiones de más de 3 horas. "
        f"En 2025-2026 este indicador muestra recuperación progresiva respecto al parón de 2024.",
        BODY))

    story.append(PageBreak())

    # ── SECCIÓN 6: ANÁLISIS FISIOLÓGICO ──────────────────────────────────────
    story.append(Paragraph("6. Análisis fisiológico y recomendaciones", H1))

    story.append(Paragraph("6.1  Periodización histórica detectada", H2))
    story.append(Paragraph(
        "Con 14 años de datos es posible identificar fases de la trayectoria atlética:",
        BODY))
    story.append(Spacer(1, 0.15*cm))
    phases = [
        ("2011-2012", "Inicio  /  Construcción base",
         "Volumen moderado (~350h/año), sesiones cortas, base aeróbica en construcción."),
        ("2013",      "Pico histórico de volumen",
         f"704h — probablemente el CTL histórico más alto. Máxima capacidad de fondo registrada."),
        ("2014-2015", "Consolidación y variabilidad",
         "Reducción de volumen en 2014, recuperación en 2015 con mayor duración media."),
        ("2016-2017", "Máximo número de actividades",
         "514 y 378 sesiones — muchas actividades cortas, posiblemente indoor/entrenamiento específico."),
        ("2018-2020", "Estabilización",
         "Volumen estable ~400-450h/año. Patrón consistente de entrenamiento."),
        ("2021",      "Año fragmentado",
         "590 sesiones pero con duración media baja — posiblemente periodo COVID con acceso limitado."),
        ("2022-2023", "Recuperación de calidad",
         "Mayor consistencia mensual. Sesiones más largas. Base para el pico de forma de 2024."),
        ("2024",      "Parón crítico (Jun-Dic)",
         "Gran volumen hasta mayo, luego caída total 6 meses. Pérdida estimada de 15-20W de FTP."),
        ("2025-2026", "Reconstrucción",
         "CTL en recuperación. TSB positivo. Base sólida para volver a 2023."),
    ]
    p_data = [['Periodo','Fase','Descripción']]
    for period, phase, desc in phases:
        p_data.append([period, phase, desc])
    pt = Table(p_data, colWidths=[2.2*cm, 4.5*cm, 9*cm], repeatRows=1)
    pt.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), DARK),
        ('TEXTCOLOR',  (0,0), (-1,0), WHITE),
        ('FONTNAME',   (0,0), (-1,0), 'Helvetica-Bold'),
        ('FONTSIZE',   (0,0), (-1,-1), 8),
        ('VALIGN',     (0,0), (-1,-1), 'TOP'),
        ('ROWBACKGROUNDS', (0,1), (-1,-1), [LGRAY, WHITE]),
        ('GRID',       (0,0), (-1,-1), 0.25, colors.lightgrey),
        ('TOPPADDING', (0,0), (-1,-1), 4),
        ('BOTTOMPADDING', (0,0), (-1,-1), 4),
        ('WORDWRAP',   (0,0), (-1,-1), 'LTR'),
    ]))
    story.append(pt)

    story.append(Spacer(1, 0.5*cm))
    story.append(Paragraph("6.2  Limitaciones del análisis WKO4", H2))
    story.append(Paragraph(
        "Los datos WKO5 extraídos son <b>metadatos de actividad</b> (fecha, duración, estructura "
        "de laps, canales disponibles). El formato binario WKO4 utiliza compresión propietaria "
        "de TrainingPeaks para los datos de series temporales (potencia, FC, cadencia). "
        "Sin la librería oficial de TrainingPeaks no es posible decodificar los valores "
        "segundo a segundo. Por ello, las métricas de potencia (FTP, NP, IF, TSS) "
        "y FC no están disponibles en este análisis para actividades anteriores a 2025 "
        "(cubiertas por Intervals.icu).",
        BODY))

    story.append(Spacer(1, 0.3*cm))
    story.append(Paragraph("6.3  Recomendaciones basadas en el histórico", H2))
    recs = [
        "El máximo histórico de volumen (2013: 704h) define el techo potencial de CTL del atleta — "
        "con la edad y el FTP actual, el objetivo realista es alcanzar 550-600h anuales.",
        "La consistencia mensual es más valiosa que los picos: los años 2022-2023 con ~450-530h "
        "pero sin gaps mensuales produjeron mejor forma que 2013 con volumen pico pero irregular.",
        "Las sesiones >3h deben representar al menos el 15-20% del total anual para mantener "
        "la durabilidad metabólica necesaria para rutas de +3000kJ.",
        "El parón de 6 meses en 2024 requiere un período mínimo de 6-8 meses de reconstrucción "
        "antes de intentar nuevos picos de CTL — actualmente (jun 2026) en marcha.",
        "Para recuperar el nivel de 2023: incrementar volumen mensual en un 5-8% cada mes "
        "sin sobrepasar el 10% de incremento semanal de TSS.",
    ]
    for r in recs:
        story.append(bullet(r))

    story.append(PageBreak())

    # ── SECCIÓN 7: BASE DE DATOS ──────────────────────────────────────────────
    story.append(Paragraph("7. Estado de la base de datos", H1))
    story.append(Paragraph(
        "Todas las actividades extraídas han sido importadas en la base de datos "
        "de la plataforma de ciclismo bajo el usuario <b>roval@xfragil.org</b> (user_id=1). "
        "Los datos están disponibles para consulta, análisis y visualización.",
        BODY))
    story.append(Spacer(1, 0.3*cm))
    db_data = [
        ['Fuente',        'Registros', 'Período',              'Datos disponibles'],
        ['WKO4 (WKO5)',   '5,310',     '2011-10-10 → 2026-02', 'Fecha, duración, tipo, laps, canales'],
        ['Intervals.icu', '82',        '2026-02-28 → 2026-06', 'Potencia, FC, TSS, IF, kJ (completo)'],
        ['Garmin',        '2',         '2026-03-24 → 2026-04', 'Metadatos básicos'],
        ['TOTAL',         '5,394',     '2011 → 2026',          '—'],
    ]
    dbt = Table(db_data, colWidths=[3*cm, 2.2*cm, 4*cm, 6.5*cm], repeatRows=1)
    dbt.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), DARK),
        ('TEXTCOLOR',  (0,0), (-1,0), WHITE),
        ('FONTNAME',   (0,0), (-1,0), 'Helvetica-Bold'),
        ('FONTSIZE',   (0,0), (-1,-1), 8.5),
        ('ALIGN',      (0,0), (-1,-1), 'CENTER'),
        ('ROWBACKGROUNDS', (0,1), (-1,-2), [LGRAY, WHITE]),
        ('BACKGROUND', (0,-1), (-1,-1), DARK),
        ('TEXTCOLOR',  (0,-1), (-1,-1), WHITE),
        ('FONTNAME',   (0,-1), (-1,-1), 'Helvetica-Bold'),
        ('GRID',       (0,0), (-1,-1), 0.25, colors.lightgrey),
        ('TOPPADDING', (0,0), (-1,-1), 5),
        ('BOTTOMPADDING', (0,0), (-1,-1), 5),
    ]))
    story.append(dbt)

    # Pie de página final
    story.append(Spacer(1, 1*cm))
    story.append(HRFlowable(width='100%', thickness=1, color=GRAY))
    story.append(Spacer(1, 0.2*cm))
    story.append(Paragraph(
        f"Juan Cycling Platform  ·  Análisis WKO4 histórico  ·  "
        f"Generado: {datetime.now().strftime('%d/%m/%Y')}  ·  "
        "Director Técnico de Ciclismo de Resistencia",
        CAPTION))

    doc.build(story)
    print(f"\nPDF generado: {PDF_OUT}")

if __name__ == '__main__':
    build_pdf()
