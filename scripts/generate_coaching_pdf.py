#!/usr/bin/env python3
"""
generate_coaching_pdf.py
Informe de entrenador completo: análisis, debilidades y plan de mejora
Juan Panero — Junio–Septiembre 2026
Objetivo A: 20 septiembre 2026 · 5h / 150km / 2500m desnivel / +3000kJ
"""

import os, csv, datetime
from collections import defaultdict
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
import numpy as np
from reportlab.lib.pagesizes import A4
from reportlab.lib import colors
from reportlab.lib.units import cm
from reportlab.platypus import (SimpleDocTemplate, Paragraph, Spacer, Table,
                                 TableStyle, Image, HRFlowable, PageBreak)
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.enums import TA_CENTER, TA_JUSTIFY, TA_LEFT

# ─── CONFIG ──────────────────────────────────────────────────────────────────
ATHLETE        = "Juan Panero"
AGE            = 56
WEIGHT_KG      = 73
FTP_REG        = 210
FTP_EST        = 220
FC_MAX         = 164
FC_REST_BASE   = 52
HRV_BASELINE   = 65
REPORT_DATE    = datetime.date.today()

BASE_DIR    = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # new WEB/
ENTRENOS    = os.path.join(BASE_DIR, 'cycling-data', '@entrenos')
WKO4_CSV    = os.path.join(BASE_DIR, 'docs', 'wko4_activities.csv')
OUT_DIR     = os.path.join(BASE_DIR, 'cycling-data', '@informes')
TMP_DIR     = os.path.join(BASE_DIR, 'cycling-data', '_tmp_coach')
os.makedirs(OUT_DIR, exist_ok=True)
os.makedirs(TMP_DIR, exist_ok=True)

# ─── COLORS ──────────────────────────────────────────────────────────────────
BG     = '#0d1117'
FG     = '#e6edf3'
C1     = '#58a6ff'   # blue
C2     = '#f97316'   # orange
C3     = '#3fb950'   # green
C4     = '#d29922'   # yellow
C5     = '#a371f7'   # purple
CRED   = '#f85149'   # red
CGRID  = '#30363d'

plt.rcParams.update({
    'figure.facecolor': BG, 'axes.facecolor': BG, 'axes.edgecolor': CGRID,
    'axes.labelcolor': FG, 'axes.titlecolor': FG, 'xtick.color': FG,
    'ytick.color': FG, 'text.color': FG, 'grid.color': CGRID,
    'grid.linewidth': 0.5, 'legend.facecolor': '#161b22',
    'legend.edgecolor': CGRID, 'font.size': 9,
})

def zone_from_if(v):
    if v is None: return 'Z?'
    if v < 0.56: return 'Z1'
    if v < 0.76: return 'Z2'
    if v < 0.88: return 'Z3'
    if v < 1.00: return 'Z4'
    if v < 1.12: return 'Z5'
    return 'Z6+'

ZCOLS = {'Z1': C1, 'Z2': C3, 'Z3': C4, 'Z4': C2, 'Z5': C5, 'Z6+': CRED, 'Z?': CGRID}

# ─── DATA LOADERS ────────────────────────────────────────────────────────────
def load_wko4():
    rows = []
    with open(WKO4_CSV, newline='', encoding='utf-8', errors='replace') as f:
        for r in csv.DictReader(f):
            try:
                y = int(r['year'])
                d = float(r['duration_min']) if r['duration_min'] else 0
                rows.append({'year': y, 'dur': d})
            except: pass
    return rows

def load_acts():
    rows = []
    path = os.path.join(ENTRENOS, 'intervals_activities.csv')
    with open(path, newline='', encoding='utf-8', errors='replace') as f:
        for r in csv.DictReader(f):
            try:
                d     = datetime.date.fromisoformat(r['date'])
                ifv   = float(r['intensity_factor'])   if r.get('intensity_factor')   else None
                efv   = float(r['efficiency_factor'])  if r.get('efficiency_factor')  else None
                kj    = float(r['icu_joules']) / 1000  if r.get('icu_joules')         else None
                tss   = float(r['icu_training_load'])  if r.get('icu_training_load')  else None
                secs  = float(r['moving_time'])        if r.get('moving_time')        else None
                npw   = float(r['icu_weighted_avg_watts']) if r.get('icu_weighted_avg_watts') else None
                hr    = float(r['average_heartrate'])  if r.get('average_heartrate')  else None
                rows.append({'date': d, 'name': r.get('name',''), 'if': ifv, 'ef': efv,
                             'kj': kj, 'tss': tss, 'secs': secs, 'np': npw, 'hr': hr})
            except: pass
    return sorted(rows, key=lambda x: x['date'])

def load_pmc():
    rows = []
    path = os.path.join(ENTRENOS, 'intervals_pmc.csv')
    with open(path, newline='', encoding='utf-8', errors='replace') as f:
        for r in csv.DictReader(f):
            try:
                d   = datetime.date.fromisoformat(r['date'])
                ctl = float(r['ctl'])   if r.get('ctl')        else None
                atl = float(r['atl'])   if r.get('atl')        else None
                tsb = float(r['tsb'])   if r.get('tsb')        else None
                hrv = float(r['hrv'])   if r.get('hrv') and r['hrv'] else None
                rhr = float(r['restingHR']) if r.get('restingHR') and r['restingHR'] else None
                rows.append({'date': d, 'ctl': ctl, 'atl': atl, 'tsb': tsb, 'hrv': hrv, 'rhr': rhr})
            except: pass
    return sorted(rows, key=lambda x: x['date'])

def load_weekly():
    rows = []
    path = os.path.join(ENTRENOS, 'intervals_weekly.csv')
    with open(path, newline='', encoding='utf-8', errors='replace') as f:
        for r in csv.DictReader(f):
            try:
                d   = datetime.date.fromisoformat(r['week'])
                tss = float(r['tss'])   if r.get('tss')   else 0
                hrs = float(r['hours']) if r.get('hours') else 0
                kj  = float(r['kilojoules']) if r.get('kilojoules') else 0
                rows.append({'week': d, 'tss': tss, 'hrs': hrs, 'kj': kj})
            except: pass
    return sorted(rows, key=lambda x: x['week'])

# ─── CHARTS ──────────────────────────────────────────────────────────────────
def save(fig, name):
    p = os.path.join(TMP_DIR, name)
    fig.savefig(p, dpi=150, bbox_inches='tight', facecolor=BG)
    plt.close(fig)
    return p

def chart_annual_volume(wko4):
    yh = defaultdict(float); yc = defaultdict(int)
    for r in wko4:
        if r['dur'] > 0:
            yh[r['year']] += r['dur'] / 60
            yc[r['year']] += 1
    years = sorted(yh); hrs = [yh[y] for y in years]; cnts = [yc[y] for y in years]
    fig, ax = plt.subplots(figsize=(12, 4.5), facecolor=BG)
    ax2 = ax.twinx()
    bar_colors = [C2 if y == max(yh, key=lambda k: yh[k]) else C3 if y == 2026 else C1 for y in years]
    ax.bar(years, hrs, color=bar_colors, alpha=0.75, width=0.7)
    ax2.plot(years, cnts, color=C2, lw=2, marker='o', ms=4, label='Actividades')
    peak_y = max(yh, key=lambda k: yh[k])
    ax.annotate(f'Pico {peak_y}\n{yh[peak_y]:.0f}h',
                xy=(peak_y, yh[peak_y]), xytext=(peak_y-2, yh[peak_y]+60),
                color=C2, fontsize=8, fontweight='bold',
                arrowprops=dict(arrowstyle='->', color=C2))
    ax.set_ylabel('Horas/año', color=FG); ax2.set_ylabel('Nº actividades', color=C2)
    ax.set_title(f'Historial Volumen 2011-2026  |  {sum(cnts)} actividades  ·  {sum(hrs):.0f}h totales',
                 color=FG, fontweight='bold')
    ax.set_facecolor(BG); ax.grid(True, axis='y', alpha=0.3)
    ax.tick_params(axis='x', rotation=45)
    ax2.legend(loc='upper right', fontsize=8)
    return save(fig, 'annual_vol.png')

def chart_pmc(pmc):
    data = [r for r in pmc if r['date'] >= datetime.date(2026, 1, 1)]
    dates = [r['date'] for r in data]
    ctl = [r['ctl'] for r in data]; atl = [r['atl'] for r in data]; tsb = [r['tsb'] for r in data]
    fig, (ax1, ax2) = plt.subplots(2, 1, figsize=(12, 6), sharex=True, facecolor=BG)
    fig.subplots_adjust(hspace=0.06)
    ax1.plot(dates, ctl, color=C1, lw=2, label='CTL (Fitness)')
    ax1.plot(dates, atl, color=CRED, lw=1.5, alpha=0.8, label='ATL (Fatiga)')
    ax1.fill_between(dates, ctl, atl,
                     where=[c > a for c, a in zip(ctl, atl)], alpha=0.12, color=C1)
    ax1.fill_between(dates, ctl, atl,
                     where=[c <= a for c, a in zip(ctl, atl)], alpha=0.12, color=CRED)
    ax1.axhline(86.3, color=C1, ls='--', lw=1, alpha=0.45)
    ax1.annotate('Pico CTL 86.3 (11 abr)',
                 xy=(datetime.date(2026,4,11), 86.3),
                 xytext=(datetime.date(2026,3,5), 92),
                 color=C1, fontsize=7.5,
                 arrowprops=dict(arrowstyle='->', color=C1, lw=1))
    ax1.set_ylabel('CTL / ATL', color=FG); ax1.legend(loc='upper left', fontsize=8)
    ax1.grid(True, alpha=0.3); ax1.set_ylim(0, 110); ax1.set_facecolor(BG)
    cols_tsb = [C3 if t and t > 0 else CRED for t in tsb]
    ax2.bar(dates, tsb, color=cols_tsb, alpha=0.7, width=1)
    ax2.axhline(0, color=FG, lw=0.5, alpha=0.4)
    ax2.axhline(-30, color=CRED, ls='--', lw=1, alpha=0.5)
    ax2.axhline(15, color=C3, ls='--', lw=1, alpha=0.5)
    ax2.annotate('Límite fatiga', xy=(datetime.date(2026,1,12),-30), fontsize=7, color=CRED, va='top')
    ax2.annotate('Forma óptima', xy=(datetime.date(2026,1,12),15), fontsize=7, color=C3)
    ax2.set_ylabel('TSB (Forma)', color=FG); ax2.grid(True, alpha=0.3); ax2.set_facecolor(BG)
    for ax in (ax1, ax2):
        ax.axvline(datetime.date(2026,6,6), color=C4, lw=1.5, alpha=0.7)
        ax.axvline(datetime.date(2026,9,20), color=C2, lw=2, alpha=0.9)
    ax1.annotate('6-Jun\n(ruta B)', xy=(datetime.date(2026,6,6), 76), fontsize=7, color=C4)
    ax1.annotate('★ 20-Sep\nEVENTO A', xy=(datetime.date(2026,9,20), 85), fontsize=8,
                 color=C2, fontweight='bold')
    fig.suptitle('Performance Management Chart — 2026', color=FG, fontsize=12, fontweight='bold')
    return save(fig, 'pmc.png')

def chart_weekly_tss(weekly):
    data = [r for r in weekly if r['week'] >= datetime.date(2025, 10, 1)]
    weeks = [r['week'] for r in data]; tss = [r['tss'] for r in data]
    fig, ax = plt.subplots(figsize=(12, 4), facecolor=BG)
    bar_cols = [CRED if t > 700 else C2 if t > 500 else C1 for t in tss]
    ax.bar(weeks, tss, width=6, color=bar_cols, alpha=0.8)
    ax.axhspan(350, 550, alpha=0.08, color=C3, label='Zona óptima 350-550')
    ax.axhspan(550, 700, alpha=0.06, color=C4, label='Carga alta 550-700')
    ax.axhline(700, color=CRED, ls='--', lw=1.5, alpha=0.6, label='Límite recomendado 700')
    for w, t in zip(weeks, tss):
        if t > 700:
            ax.text(w, t+12, f'{int(t)}', ha='center', fontsize=7, color=CRED, fontweight='bold')
    ax.set_ylabel('TSS/semana', color=FG)
    ax.set_title('Carga Semanal — Oct 2025 / Jun 2026', color=FG, fontweight='bold')
    ax.legend(fontsize=8); ax.grid(True, axis='y', alpha=0.3); ax.set_facecolor(BG)
    return save(fig, 'weekly_tss.png')

def chart_intensity(acts):
    data = [a for a in acts if a['date'] >= datetime.date(2026,1,1) and a['if'] is not None]
    ztime = defaultdict(float); zcnt = defaultdict(int)
    for a in data:
        z = zone_from_if(a['if']); h = (a['secs'] or 0) / 3600
        ztime[z] += h; zcnt[z] += 1
    zones = ['Z1','Z2','Z3','Z4','Z5','Z6+']; times = [ztime.get(z,0) for z in zones]
    zcl = [ZCOLS[z] for z in zones]
    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(11, 4.5), facecolor=BG)
    nonzero = [(z, t, c) for z, t, c in zip(zones, times, zcl) if t > 0]
    if nonzero:
        ww, tt, cc = zip(*nonzero)
        wedges, texts, ats = ax1.pie(tt, labels=[f'{z}\n{t:.1f}h' for z, t in zip(ww, tt)],
                                      autopct=lambda p: f'{p:.0f}%' if p > 2 else '',
                                      colors=cc, startangle=90,
                                      textprops={'color': FG, 'fontsize': 8})
        for at in ats: at.set_color(BG); at.set_fontsize(8); at.set_fontweight('bold')
    ax1.set_title('Distribución por Tiempo', color=FG, fontweight='bold')
    ax2.bar(range(len(zones)), times, color=zcl, alpha=0.85)
    ax2.set_xticks(range(len(zones))); ax2.set_xticklabels(zones)
    ax2.set_ylabel('Horas', color=FG)
    ax2.set_title('Horas por Zona — 2026', color=FG, fontweight='bold')
    ax2.set_facecolor(BG); ax2.grid(True, axis='y', alpha=0.3)
    if times[2] > 0:
        ax2.patches[2].set_edgecolor(C4); ax2.patches[2].set_linewidth(2.5)
        ax2.annotate('ZONA GRIS\n(excesiva)', xy=(2, times[2]),
                     xytext=(3.8, times[2]*0.85), color=C4, fontsize=8, fontweight='bold',
                     arrowprops=dict(arrowstyle='->', color=C4))
    for i, (h, c) in enumerate(zip(times, [zcnt.get(z,0) for z in zones])):
        if h > 0:
            ax2.text(i, h+0.2, f'{c}s', ha='center', fontsize=7, color=FG, alpha=0.75)
    fig.suptitle('Distribución de Intensidad — Ene-Jun 2026', color=FG, fontsize=12, fontweight='bold')
    return save(fig, 'intensity.png')

def chart_ef(acts):
    data = sorted([(a['date'], a['ef']) for a in acts
                   if a['ef'] and 0.7 < a['ef'] < 1.6
                   and a['date'] >= datetime.date(2026,1,1)],
                  key=lambda x: x[0])
    if not data: return None
    dates = [d[0] for d in data]
    efs   = [d[1] for d in data]
    win = 7; ma = []
    for i in range(len(efs)):
        s = max(0, i-win//2); e = min(len(efs), i+win//2+1)
        ma.append(sum(efs[s:e])/(e-s))
    fig, ax = plt.subplots(figsize=(11, 4), facecolor=BG)
    ax.scatter(dates, efs, color=C1, alpha=0.45, s=18, label='EF sesión')
    ax.plot(dates, ma, color=C2, lw=2.2, label=f'Media móvil {win} sesiones')
    ax.axhline(1.10, color=C4, ls='--', lw=1, alpha=0.7, label='Umbral buena EF (1.10)')
    ax.set_ylabel('EF (NP/FC)', color=FG)
    ax.set_title('Factor de Eficiencia Aeróbica — 2026', color=FG, fontweight='bold')
    ax.legend(fontsize=8); ax.grid(True, alpha=0.3); ax.set_facecolor(BG)
    first3 = sum(efs[:3])/3 if len(efs)>=3 else efs[0]
    last3  = sum(efs[-3:])/3 if len(efs)>=3 else efs[-1]
    delta  = (last3/first3 - 1)*100
    col = C3 if delta > 0 else CRED
    ax.text(0.98, 0.05, f'Tendencia: {delta:+.1f}%', transform=ax.transAxes,
            ha='right', fontsize=9, color=col, fontweight='bold',
            bbox=dict(boxstyle='round,pad=0.3', facecolor=BG, edgecolor=col))
    return save(fig, 'ef.png')

def chart_kj_long(acts):
    data = sorted([(a['date'], a['kj'], a['secs']/3600 if a['secs'] else 0)
                   for a in acts
                   if a['kj'] and a['kj'] > 400 and a['secs'] and a['secs'] > 3600
                   and a['date'] >= datetime.date(2026,1,1)],
                  key=lambda x: x[0])
    fig, ax = plt.subplots(figsize=(11, 4.5), facecolor=BG)
    if data:
        dates, kjs, hrs = zip(*data)
        sc = ax.scatter(dates, kjs, c=hrs, cmap='YlOrRd', s=60, alpha=0.85, vmin=1, vmax=5)
        max_kj = max(kjs); max_i = list(kjs).index(max_kj)
        ax.annotate(f'Máx. histórico\n{max_kj:.0f}kJ', xy=(dates[max_i], max_kj),
                    xytext=(dates[max(0,max_i-4)], max_kj+110),
                    color=C2, fontsize=8, fontweight='bold',
                    arrowprops=dict(arrowstyle='->', color=C2))
        plt.colorbar(sc, ax=ax, label='Duración (h)', shrink=0.8)
    ax.axhline(3000, color=CRED, ls='--', lw=2, alpha=0.8, label='Objetivo 3000kJ')
    ax.axhline(2000, color=C4, ls='--', lw=1.5, alpha=0.6, label='Nivel alto (2000kJ)')
    ax.set_ylabel('kilojoules', color=FG)
    ax.set_title('Progresión kJ en Sesiones Largas (>1h) — 2026', color=FG, fontweight='bold')
    ax.legend(fontsize=8); ax.grid(True, alpha=0.3); ax.set_facecolor(BG)
    return save(fig, 'kj_long.png')

def chart_plan():
    plan = [
        ('Rec.1\n10-16\njun', 270, '#484f58', 'Z1-Z2\nsin int.'),
        ('Rec.2\n17-21\njun', 380, '#484f58', 'SS suave\n2x10min'),
        ('S1\n30 jun', 420, C1, 'Test FTP\n+Z2 3h'),
        ('S2\n7 jul', 520, C1, '2xSS\n20min+3h30'),
        ('S3\n14 jul', 610, C1, '3xSS\n20min+4h'),
        ('S4\n21 jul', 280, C3, 'Rec.\nZ2 suave'),
        ('S5\n28 jul', 570, C2, '4x10min\nZ4+4h15'),
        ('S6\n4 ago', 640, C2, '4x12min\nZ4+4h30'),
        ('S7\n11 ago', 660, C2, '★5h/3kJ\nZ4+4h45'),
        ('S8\n18 ago', 300, C3, 'Rec.\n+Retest FTP'),
        ('S9\n25 ago', 540, C2, 'Build final\n5h confirm.'),
        ('S10\n1 sep', 500, C2, 'Vol. mant.\n4h30'),
        ('Tap.1\n8 sep', 320, '#484f58', 'Taper -40%\n3h Z2'),
        ('Tap.2\n15-19\nsep', 180, C3, 'Taper\nfinal'),
    ]
    labels  = [p[0] for p in plan]
    tss     = [p[1] for p in plan]
    bar_col = [p[2] for p in plan]
    desc    = [p[3] for p in plan]
    fig, ax = plt.subplots(figsize=(14, 5), facecolor=BG)
    ax.bar(range(len(plan)), tss, color=bar_col, alpha=0.85, width=0.7,
           edgecolor=CGRID, linewidth=0.8)
    ax.axvspan(12.35, 13.65, alpha=0.08, color=C3, label='Taper')
    ax.axhspan(350, 550, alpha=0.07, color=C3, label='Zona óptima carga')
    ax.axhline(700, color=CRED, ls='--', lw=1, alpha=0.5, label='Límite máx.')
    # Mark event
    ax.annotate('★ EVENTO A\n20 Sep\n5h·150km·2500m',
                xy=(13, 180), xytext=(10.5, 600),
                fontsize=8, color=C2, fontweight='bold',
                arrowprops=dict(arrowstyle='->', color=C2, lw=1.5))
    for i, (t, d) in enumerate(zip(tss, desc)):
        ax.text(i, t/2, d, ha='center', va='center', fontsize=6.8,
                color='white', fontweight='bold')
        ax.text(i, t+10, str(t), ha='center', va='bottom', fontsize=7.5, color=FG)
    ax.set_xticks(range(len(plan))); ax.set_xticklabels(labels, fontsize=7)
    ax.set_ylabel('TSS planificado', color=FG)
    ax.set_title('Plan Jun–Sep 2026  ·  Ciclos 3:1  ·  Objetivo A: 20 Septiembre  ·  TSS/semana',
                 color=FG, fontweight='bold')
    ax.legend(fontsize=8, loc='upper right'); ax.set_facecolor(BG)
    ax.grid(True, axis='y', alpha=0.3); ax.set_ylim(0, 800)
    return save(fig, 'plan.png')

# ─── PDF HELPERS ─────────────────────────────────────────────────────────────
def mk_styles():
    title  = ParagraphStyle('title',  fontName='Helvetica-Bold', fontSize=22,
                             textColor=colors.HexColor(C1), spaceAfter=6, alignment=TA_CENTER)
    sub    = ParagraphStyle('sub',    fontName='Helvetica', fontSize=10.5,
                             textColor=colors.HexColor('#8b949e'), spaceAfter=4, alignment=TA_CENTER)
    hdr    = ParagraphStyle('hdr',    fontName='Helvetica-Bold', fontSize=13,
                             textColor=colors.HexColor(C2), spaceBefore=14, spaceAfter=5)
    hdr2   = ParagraphStyle('hdr2',   fontName='Helvetica-Bold', fontSize=10,
                             textColor=colors.HexColor(C1), spaceBefore=9, spaceAfter=3)
    body   = ParagraphStyle('body',   fontName='Helvetica', fontSize=8.5,
                             textColor=colors.HexColor('#c9d1d9'), spaceAfter=4,
                             leading=13, alignment=TA_JUSTIFY)
    bul    = ParagraphStyle('bul',    fontName='Helvetica', fontSize=8.5,
                             textColor=colors.HexColor('#c9d1d9'), spaceAfter=2,
                             leftIndent=12, leading=12)
    warn   = ParagraphStyle('warn',   fontName='Helvetica-Bold', fontSize=9,
                             textColor=colors.HexColor(CRED), spaceBefore=7, spaceAfter=2)
    action = ParagraphStyle('action', fontName='Helvetica-Oblique', fontSize=8,
                             textColor=colors.HexColor(C1), leftIndent=8, spaceAfter=5)
    ok     = ParagraphStyle('ok',     fontName='Helvetica-Bold', fontSize=8.5,
                             textColor=colors.HexColor(C3), spaceAfter=2, leftIndent=12, leading=12)
    strong_ok = ParagraphStyle('strongok', fontName='Helvetica-Bold', fontSize=9,
                                textColor=colors.HexColor(C3), spaceBefore=7, spaceAfter=2)
    return dict(title=title, sub=sub, hdr=hdr, hdr2=hdr2, body=body, bul=bul,
                warn=warn, action=action, ok=ok, strong_ok=strong_ok)

def mk_table(headers, rows, widths=None):
    t = Table([headers] + rows, colWidths=widths)
    t.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), colors.HexColor('#21262d')),
        ('TEXTCOLOR',  (0,0), (-1,0), colors.HexColor(C1)),
        ('FONTNAME',   (0,0), (-1,0), 'Helvetica-Bold'),
        ('FONTSIZE',   (0,0), (-1,-1), 8),
        ('FONTNAME',   (0,1), (-1,-1), 'Helvetica'),
        ('TEXTCOLOR',  (0,1), (-1,-1), colors.HexColor('#c9d1d9')),
        ('ROWBACKGROUNDS', (0,1), (-1,-1),
         [colors.HexColor('#0d1117'), colors.HexColor('#161b22')]),
        ('GRID',    (0,0), (-1,-1), 0.3, colors.HexColor(CGRID)),
        ('ALIGN',   (0,0), (-1,-1), 'CENTER'),
        ('ALIGN',   (0,0), (0,-1),  'LEFT'),
        ('PADDING', (0,0), (-1,-1), 4),
    ]))
    return t

def HR():
    return HRFlowable(width='100%', thickness=0.4,
                      color=colors.HexColor(CGRID), spaceBefore=3, spaceAfter=6)

def IMG(path, w=16.0, h=6.0):
    return Image(path, width=w*cm, height=h*cm)

# ─── BUILD PDF ───────────────────────────────────────────────────────────────
def build(charts, wko4, acts, weekly, pmc):
    out = os.path.join(OUT_DIR, f'informe-entrenador-{REPORT_DATE}.pdf')
    doc = SimpleDocTemplate(out, pagesize=A4,
                            leftMargin=2*cm, rightMargin=2*cm,
                            topMargin=2.2*cm, bottomMargin=2*cm)
    S  = mk_styles()
    st = []
    H  = lambda t: Paragraph(t, S['hdr'])
    H2 = lambda t: Paragraph(t, S['hdr2'])
    P  = lambda t: Paragraph(t, S['body'])
    B  = lambda t: Paragraph(f'• {t}', S['bul'])
    W  = lambda t: Paragraph(t, S['warn'])
    A  = lambda t: Paragraph(f'→ {t}', S['action'])
    OK = lambda t: Paragraph(f'✓ {t}', S['ok'])
    OKH= lambda t: Paragraph(t, S['strong_ok'])

    # ── PORTADA ──────────────────────────────────────────────────────────────
    st += [
        Spacer(1, 1.5*cm),
        Paragraph('INFORME DE ENTRENADOR', S['title']),
        Paragraph('Análisis completo · Debilidades · Plan de mejora', S['sub']),
        Spacer(1, 0.3*cm),
        Paragraph(f'{ATHLETE}  ·  {AGE} años  ·  {WEIGHT_KG}kg  ·  FTP {FTP_REG}W (estimado real {FTP_EST}W)', S['sub']),
        Paragraph(f'Fecha: {REPORT_DATE.strftime("%d %B %Y")}  ·  <b>Objetivo A: 20 septiembre 2026 — 5h / 150km / 2500m desnivel / +3000kJ</b>', S['sub']),
        HR(),
        H('RESUMEN EJECUTIVO'),
    ]
    exec_rows = [
        ['CTL actual', '74.4', '-12 pts desde pico abril (86.3)', '🟡 Recuperar'],
        ['TSB', '+6.1', 'Ligera frescura post-evento 6-Jun', '🟢 Óptimo'],
        ['FTP (registrado)', '210W', 'Sin test formal — estimado 215-225W', '🔴 Test urgente'],
        ['Duración máxima', '4h28m', 'Nunca completadas 5h continuas', '🔴 Gap crítico'],
        ['kJ máximo histórico', '2.143kJ', '3.000kJ objetivo jamás alcanzados', '🔴 Gap crítico'],
        ['Zona gris (Z3)', '~35%', 'Distribución de intensidad no polarizada', '🔴 Corregir'],
        ['EF aeróbica', '+10.8%', 'Mejora real y consolidada (0.99→1.17)', '🟢 Fortaleza'],
        ['Base histórica', '5.310 ses.', '5.522h — 14 años de historial documentado', '🟢 Sólida'],
    ]
    st += [mk_table(['Métrica','Valor','Observación','Acción'], exec_rows,
                    [3.2*cm, 2.0*cm, 8.2*cm, 3.0*cm]),
           Spacer(1, 0.4*cm),
           P('Juan Panero es un ciclista de resistencia de 56 años con una base excepcional de 14 años '
              'y 5.522 horas de entrenamiento documentadas. El ciclo 2026 demostró una mejora aeróbica '
              'real (+10.8% EF) y alcanzó un CTL pico de 86.3 (nivel élite amateur). El evento del '
              '6 de junio (ruta B) confirmó el aprendizaje de pacing (IF 0.76, FC controlada) pero '
              'fue más corto de lo planificado: 3h08m / 78km / 1.480kJ. '
              '<b>El nuevo OBJETIVO A es el 20 de septiembre de 2026: 5 horas / 150km / 2.500m desnivel / '
              '+3.000kJ.</b> Quedan 102 días y 14 semanas de preparación disponibles. '
              'Este informe define el plan jun-sep para cerrar las 3 brechas críticas identificadas: '
              '(1) nunca completadas 5h continuas, (2) kJ máximo 2.143 vs objetivo 3.000+, '
              '(3) distribución de intensidad dominada por zona gris.'),
           PageBreak(),
    ]

    # ── PÁGINA 2: HISTORIAL HISTÓRICO ────────────────────────────────────────
    st += [H('1. ANÁLISIS HISTÓRICO 14 AÑOS  (WKO4, 2011–2026)')]
    if charts.get('annual_vol'):
        st += [IMG(charts['annual_vol'], 16, 5.5), Spacer(1, 0.3*cm)]

    yh = defaultdict(float); yc = defaultdict(int)
    for r in wko4:
        if r['dur'] > 0: yh[r['year']] += r['dur']/60; yc[r['year']] += 1
    hist_rows = [[str(y), str(yc[y]), f'{yh[y]:.0f}h',
                  f'{yh[y]/yc[y]*60:.0f} min',
                  '★ PICO' if y==2013 else ('→ actual' if y==2026 else '—')]
                 for y in sorted(yh)]
    st += [mk_table(['Año','Actividades','Horas totales','Duración media','Nota'],
                    hist_rows, [2*cm, 3*cm, 3*cm, 3*cm, 5.4*cm]),
           Spacer(1, 0.3*cm),
           H2('Conclusiones del historial'),
           B('<b>2013 — Pico histórico:</b> 704h/año construyó la base aeróbica que Juan mantiene hoy. '
             'Indica tolerancia genética a carga sostenida muy alta para la edad.'),
           B('<b>2016-2018 — Introducción del potenciómetro:</b> cambio metodológico clave. '
             'El atleta pasa de FC/sensaciones a vatios como referencia central del entrenamiento.'),
           B('<b>2021-2023 — Segundo ciclo de volumen alto:</b> 590-650 actividades/año. '
             'Motivación renovada y probable CTL sostenido >70 durante estos años.'),
           B('<b>2024 — Brecha verano-otoño:</b> pausa larga visible. Patrón de interrupciones '
             'recurrentes que hay que monitorizar y mitigar con planificación anual.'),
           B('<b>Duración media histórica: ~90-110 min/sesión.</b> El gap de duración (nunca 5h) '
             'no es accidental — es estructural. Nunca ha habido un programa sistemático de '
             'progresión de salidas largas.'),
           PageBreak(),
    ]

    # ── PÁGINA 3: PMC 2026 + SESIONES LARGAS ─────────────────────────────────
    st += [H('2. ANÁLISIS DEL CICLO 2026')]
    if charts.get('pmc'):
        st += [IMG(charts['pmc'], 16, 6.5), Spacer(1, 0.3*cm)]

    st += [H2('2.1 Progresión CTL')]
    pmc_rows = [
        ['22 ene','54.5','—','Inicio ciclo. Nivel bajo de partida.'],
        ['16 feb','67.8','+13.3','Bloque 833 TSS — aceleración excesiva. TSB -41.'],
        ['11 abr','86.3','+18.5','PICO HISTÓRICO. Élite amateur. Nivel excelente.'],
        ['6 may', '79.6','-6.7', 'Post-bloque. Descenso normal. TSB funcional.'],
        ['6 jun', '76.0','-3.6', 'Evento (3h08m). CTL mantenida.'],
        ['10 jun','74.4','-1.6', 'ACTUAL. -12 pts vs pico. Recuperación en curso.'],
    ]
    st += [mk_table(['Fecha','CTL','Variación','Contexto'], pmc_rows,
                    [2.2*cm, 2*cm, 2.5*cm, 9.7*cm]),
           Spacer(1, 0.3*cm),
           H2('2.2 Sesiones largas registradas')]
    long_rows = [
        ['28 mar','3h31m','185W','0.925','301','2.341kJ','IF excesivo para largo — sobreritmo'],
        ['4 abr', '3h01m','183W','0.915','253','1.990kJ','IF excesivo'],
        ['11 abr','3h24m','179W','0.852','248','2.197kJ','Mejor control. Still alto.'],
        ['25 abr','4h18m','163W','0.787','266','2.111kJ','Gran mejora ritmo'],
        ['10 may','4h21m','152W','0.724','228','1.959kJ','IF correcto — potencia baja (agotado)'],
        ['19 may','4h28m','160W','0.762','259','2.143kJ','★ MÁX. HISTÓRICO kJ'],
        ['6 jun', '3h08m','160W','0.762','182','1.480kJ','EVENTO (ruta más corta de lo previsto)'],
    ]
    st += [mk_table(['Fecha','Duración','NP','IF','TSS','kJ','Observación'], long_rows,
                    [1.8*cm,2.2*cm,1.8*cm,1.5*cm,1.4*cm,2.0*cm,5.7*cm]),
           Spacer(1,0.3*cm),
           P('Tendencia positiva: el IF en largas cayó de 0.92–0.93 (ene-mar) a 0.76 (evento). '
             'Sin embargo, la duración se estancó en ~4h30m y los kJ no superaron 2.143. '
             'El atleta aprendió a controlar el ritmo pero no pudo acumular suficiente trabajo total.'),
           PageBreak(),
    ]

    # ── PÁGINA 4: INTENSIDAD + TSS SEMANAL ──────────────────────────────────
    st += [H('3. DISTRIBUCIÓN DE INTENSIDAD Y CARGA')]
    if charts.get('intensity'):
        st += [IMG(charts['intensity'], 16, 6), Spacer(1, 0.3*cm)]
    if charts.get('weekly_tss'):
        st += [IMG(charts['weekly_tss'], 16, 4.5), Spacer(1, 0.3*cm)]

    data2026 = [a for a in acts if a['date'] >= datetime.date(2026,1,1) and a['if'] is not None]
    zt = defaultdict(float)
    for a in data2026:
        zt[zone_from_if(a['if'])] += (a['secs'] or 0)/3600
    th = sum(zt.values()) or 1

    st += [
        H2('Análisis de la distribución de intensidad (2026)'),
        P('El análisis de las sesiones registradas revela un patrón subóptimo para un ciclista '
          'de fondo. El modelo polarizado óptimo para este perfil es 80% Z1-Z2 / 20% Z4-Z5:'),
        B(f'<b>Z1 Recuperación (IF <0.56): {zt.get("Z1",0)/th*100:.0f}%</b> — '
          'Idealmente 20-25% del tiempo total.'),
        B(f'<b>Z2 Endurance (IF 0.56-0.75): {zt.get("Z2",0)/th*100:.0f}%</b> — '
          'Objetivo: 55-60% en modelo polarizado. Base de adaptaciones aeróbicas.'),
        B(f'<b>Z3 Tempo / ZONA GRIS (IF 0.76-0.88): {zt.get("Z3",0)/th*100:.0f}%</b> — '
          'EXCESIVO. Genera fatiga sin las adaptaciones máximas de Z4-Z5. Limitar al 10%.'),
        B(f'<b>Z4 Umbral (IF 0.88-1.00): {zt.get("Z4",0)/th*100:.0f}%</b> — '
          'Objetivo: 12-15%. Principal palanca para mejorar FTP.'),
        B(f'<b>Z5+ VO2max (IF >1.00): {zt.get("Z5",0)/th*100:.0f}%</b> — '
          'Muy bajo. Necesita trabajo específico para frenar el declive de VO2max por edad.'),
        PageBreak(),
    ]

    # ── PÁGINA 5: DEBILIDADES ────────────────────────────────────────────────
    st += [H('4. DEBILIDADES IDENTIFICADAS — ANÁLISIS DETALLADO')]
    if charts.get('kj_long'):
        st += [IMG(charts['kj_long'], 16, 5.5), Spacer(1, 0.3*cm)]

    weaknesses = [
        ('🔴 CRÍTICO — Brecha de duración: nunca completadas 5 horas continuas',
         'El máximo histórico es 4h28m (19 mayo 2026). Para un evento A de 5h, el protocolo de '
         'preparación requiere hacer al menos 3/4 de la duración (3h45m) varias veces y una '
         'repetición completa (5h) al menos una vez en los 30 días previos al evento. Esta brecha '
         'explica el evento del 6 de junio: la ruta fue más corta de lo planificado, pero el atleta '
         '<b>tampoco tenía base de duración suficiente para haber completado una de 5h.</b>',
         'Progresión sistemática de salidas largas: 3h30 → 4h → 4h30 → 5h en 8-12 semanas. '
         'Objetivo: completar la ruta de 5h al menos 2 veces antes del siguiente evento A.'),

        ('🔴 CRÍTICO — Gap de kilojoules: máximo 2.143kJ vs objetivo 3.000+',
         '3.000kJ nunca han sido alcanzados en toda la historia documentada (WKO4 + Intervals.icu). '
         'Para generar 3.000kJ a IF 0.76, Juan Panero necesita sostener ~160-170W durante 5 horas. '
         'Con la duración actual máxima (4h28m a 160W) solo alcanza ~2.140kJ. '
         '<b>La solución NO es pedalear más fuerte — es aumentar la duración.</b>',
         'Sesiones específicas de 4h30-5h con IF 0.72-0.78. El objetivo de kJ se cumplirá '
         'automáticamente al resolver la brecha de duración.'),

        ('🔴 CRÍTICO — Zona gris dominante: distribución de intensidad no polarizada',
         'Una proporción alta del tiempo cae en Z3 (IF 0.76-0.88). Esta zona es metabólicamente '
         'costosa (consume glucógeno, genera lactato) sin producir las máximas adaptaciones '
         'aeróbicas (Z1-Z2) ni del umbral (Z4-Z5). Resultado: atleta con buena resistencia '
         'pero <b>FTP estancado y CTL que sube más lento de lo óptimo.</b>',
         'Redistribuir a 80% Z1-Z2 / 20% Z4-Z5. Eliminar Z3 como zona habitual. '
         'Z3 solo en ensayos de ritmo carrera específicos.'),

        ('🔴 IMPORTANTE — FTP no testeado formalmente (zonas posiblemente incorrectas)',
         'FTP registrado en Intervals.icu: 200W (last_test_date: NULL — sin test formal jamás). '
         'Los datos sugieren FTP real de 215-225W: IF 0.93 sostenido 3h11m el 28 de marzo, '
         'IF 0.95 en sesión de 2h40m el 14 de marzo. IF >0.90 en esfuerzos >2h indica con '
         '<b>alta probabilidad FTP real significativamente superior al registrado. Si el FTP está '
         'mal calibrado, todas las zonas de entrenamiento son incorrectas.</b>',
         'Test FTP formal (protocolo 20min ×0.95) en semana del 30 jun/1 jul. '
         'Condición: TSB > +5, HRV > 57ms, FC reposo ≤54 bpm.'),

        ('🟠 IMPORTANTE — Periodización irregular: espikes sin ciclos 3:1',
         'Semanas de 882, 833, 757 TSS alternando con semanas de 169, 282, 339 TSS. '
         'Esta irregularidad impide la supercompensación progresiva. TSB de -41 alcanzado '
         'dos veces (zona de riesgo: máximo recomendado -30). '
         '<b>La falta de estructura 3:1 impide la acumulación progresiva y sostenida de CTL.</b>',
         'Implementar ciclos 3:1 estrictos. Semanas de descarga ≤280 TSS sin intervalos. '
         'TSS máximo semanal: 650-700. Nunca dos semanas >600 TSS consecutivas.'),

        ('🟠 IMPORTANTE — Ausencia documentada de entrenamiento de fuerza',
         'Sin evidencia en ningún registro de sesiones de fuerza compensatoria. A los 56 años, '
         'la sarcopenia natural reduce masa muscular ~1% anual. Sin fuerza: menor eficiencia '
         'de pedaleo en largas, mayor riesgo de lesiones articulares, y peor tolerancia a '
         '<b>esfuerzos explosivos (confirmado: la serie de 600W al final del entrenamiento le '
         'costó mucho — compatible con déficit de fuerza máxima).</b>',
         '2 sesiones/semana de fuerza en casa: sentadilla, hip thrust, bulgara. '
         'Protocolo: 3×6-8 @ 60% 1RM, velocidad concéntrica máxima, descanso 2min.'),

        ('🟡 A MEJORAR — Gestión del tapering: semana de evento con carga excesiva',
         'Semana del evento (1-6 jun): 482 TSS — excesivo para tapering final (óptimo: 200-250 sin '
         'contar el evento). Aunque TSB el día del evento fue +11.6 (correcto), había margen '
         'para llegar con mejor frescura muscular y mayor reserva de glucógeno.',
         'Semana -1 evento: máximo 3-4h totales, 2-3 sesiones cortas Z1 + openers. '
         'Carga de glucógeno 2 días antes. Masaje 3-4 días antes.'),
    ]

    for title, body, action in weaknesses:
        st += [W(title), P(body), A(action), HR()]

    st.append(PageBreak())

    # ── PÁGINA 6: FORTALEZAS ─────────────────────────────────────────────────
    st += [H('5. FORTALEZAS — ACTIVOS A PRESERVAR')]
    if charts.get('ef'):
        st += [IMG(charts['ef'], 16, 5), Spacer(1, 0.3*cm)]

    strengths = [
        ('✅ CTL 74-86: fitness excepcional para amateur de 56 años',
         'Un CTL de 74-86 representa el top 10% de ciclistas amateur. A los 56 años mantener '
         'este nivel requiere consistencia, recuperación óptima y genética favorable. '
         'Con FC reposo de 52 bpm y HRV de 65ms, el perfil cardiovascular equivale al de un '
         'atleta 20 años más joven. Esta base es el mayor activo del atleta y debe protegerse.'),

        ('✅ EF aeróbica +10.8% en 3 meses: mejora metabólica real y consolidada',
         'EF subió de 0.99 (enero) a 1.17 (abril), mantenida en junio (1.08-1.12). '
         'Refleja adaptaciones reales: mayor densidad mitocondrial, mejor capilarización, '
         'mayor oxidación de grasas. No es un artefacto — es una adaptación estructural.'),

        ('✅ Control de ritmo aprendido: IF 0.76 en evento (perfectamente calibrado)',
         'En enero-marzo el atleta salía a IF 0.92-0.95 en rutas de 3h (sobreritmo crónico). '
         'En el evento del 6-Jun: IF 0.76, FC 148 bpm, TSB +11.6 previo. '
         'Este aprendizaje es de alto valor y debe consolidarse como hábito permanente.'),

        ('✅ Capacidad de absorción de carga: respuesta positiva a semanas de 700+ TSS',
         'El atleta demostró absorber semanas de 882 TSS y recuperarse en pocos días. '
         'Esta resiliencia, combinada con la base histórica de 5.500h, sugiere capacidad '
         'de adaptación superior a la media para su edad.'),

        ('✅ Base histórica de 14 años: el activo más difícil de construir ya está hecho',
         '5.310 actividades, 5.522 horas, sin interrupciones graves. Adaptaciones musculares, '
         'tendinosas y cardiovasculares que no se simulan en meses. '
         'La mayoría de ciclistas de 56 años no tiene esta historia — ventaja competitiva enorme.'),
    ]
    for title, body in strengths:
        st += [OKH(title), P(body), HR()]
    st.append(PageBreak())

    # ── PÁGINAS 7-8: PLAN ────────────────────────────────────────────────────
    st += [
        H('6. PLAN DE MEJORA — JUNIO / SEPTIEMBRE 2026'),
        P('<b>Objetivo del ciclo:</b> Preparar el EVENTO A del <b>20 de septiembre 2026 — 5h / 150km / 2.500m desnivel / +3.000kJ</b>. '
          'Para lograrlo hay que cerrar las 3 brechas críticas: (1) completar 5h continuas, '
          '(2) alcanzar ≥3.000kJ en entrenamiento, (3) redistribuir intensidad a modelo polarizado 80/20. '
          'Paralelamente: test FTP formal, fuerza compensatoria, ciclos 3:1. '
          'FTP objetivo al finalizar el ciclo: <b>215-225W</b>. '
          'Hay <b>14 semanas</b> desde hoy (10 jun) hasta el evento.'),
        H2('6.1 Fase de Recuperación (10–21 junio)'),
        mk_table(
            ['Semana','Lun','Mar','Mié','Jue','Vie','Sáb','Dom','TSS obj.'],
            [['10-16 jun','Fuerza\nligera','Z2 1h30','Fuerza\nligera','Z2 1h30','REST','Z2 3h','Z2 2h','~270'],
             ['17-21 jun','Fuerza','Z2 1h30\n+SS 2×10','Fuerza','Z2 2h','REST','Z2 3h30\n+SS 2×15','Z2 2h30','~380']],
            [2.5*cm,2*cm,2.5*cm,2*cm,2*cm,1.2*cm,3.3*cm,2.0*cm,1.4*cm]),
        Spacer(1,0.3*cm),
        P('Sin intervalos en la primera semana. Z1-Z2 exclusivo. Fuerza al 50% 1RM (reintroducción). '
          'Condición de go/no-go para test FTP: TSB > +5, HRV > 57ms, FC reposo ≤54 bpm.'),
        H2('6.2 Test FTP (30 junio / 1 julio)'),
        P('<b>Protocolo:</b> 15min calentamiento gradual + 5min máximo absoluto (drenar W\') + '
          '10min Z1 recuperación + <b>20min a tope absoluto</b>. FTP = media 20min × 0.95. '
          'FTP esperado: <b>215-225W</b> (actualmente registrado 200W, estimado real 210-220W).'),
        Spacer(1,0.2*cm),
        H2('6.3 Mesociclo Principal Jul-Ago 2026 (ciclos 3:1)'),
    ]
    if charts.get('plan'):
        st += [IMG(charts['plan'], 16, 5.5), Spacer(1, 0.3*cm)]

    plan_rows = [
        ['S1 (30 jun)','Base+Test', '380-420','9h',  '3.500','Test FTP + Z2 3h / IF 0.70-0.74'],
        ['S2 (7 jul)', 'Carga 1',   '500-530','10h', '4.500','2×20min SS + Z2 3h30 / IF 0.70-0.74'],
        ['S3 (14 jul)','Carga 2',   '590-620','11h30','5.200','3×20min SS + Z2 4h / IF 0.70-0.74'],
        ['S4 (21 jul)','Recuper.',  '270-300','7h',  '2.500','Z2 suave sin intervalos. Fuerza ligera.'],
        ['S5 (28 jul)','Carga 3',   '550-580','11h', '5.000','4×10min Z4 + Z2 4h15 / IF 0.72-0.76'],
        ['S6 (4 ago)', 'Carga 4',   '620-650','12h', '5.500','4×12min Z4 + Z2 4h30 / IF 0.72-0.76'],
        ['S7 (11 ago)','★ PEAK',    '650-680','13h', '5.900','5×10min Z4 + ★ 5h/3.000kJ (obj. training)'],
        ['S8 (18 ago)','Recuper.',  '280-310','7h30','2.700','Z2 suave + Retest FTP'],
        ['S9 (25 ago)','Build fin.','520-560','11h', '4.800','Confirmación 5h + 4×10min Z4'],
        ['S10 (1 sep)','Volumen',   '480-520','10h', '4.400','Mantener volumen. 4h30 Z2 + SS.'],
        ['Tap.1 (8 sep)','Taper -40%','300-340','7h30','2.700','Z2 + openers. Sin intervalos largos.'],
        ['Tap.2 (15 sep)','Taper fin.','150-200','4h','1.500','Z1-Z2 suave. Openers 2×. Carga glucógeno.'],
        ['20 Sep','★ EVENTO A','—','5h+','3.000+','150km / 2.500m desnivel / IF 0.76-0.80'],
    ]
    st += [mk_table(['Semana','Tipo','TSS obj.','Horas','kJ est.','Sesiones clave'], plan_rows,
                    [2.0*cm,2.2*cm,1.9*cm,1.5*cm,1.8*cm,7.0*cm]),
           Spacer(1,0.4*cm),
           H2('6.4 Progresión de salidas largas (sábados)'),
           mk_table(
               ['Fecha','Sem.','Duración','kJ obj.','IF','Vatios','Objetivo'],
               [['7 jul','S2','3h30','2.100','0.70-0.74','160-168W','Sentar base duración'],
                ['14 jul','S3','4h00','2.400','0.70-0.74','160-168W','Primera 4h estructurada'],
                ['28 jul','S5','4h15','2.550','0.72-0.76','163-172W','Consolidar 4h+'],
                ['4 ago','S6','4h30','2.700','0.72-0.76','163-172W','Acercar a 3.000kJ'],
                ['11 ago','S7','4h45-5h','3.000+','0.74-0.78','167-176W','★ OBJETIVO training 5h/3.000kJ'],
                ['25 ago','S9','5h','3.000+','0.74-0.78','167-176W','Confirmación pre-evento'],
                ['20 sep','EVENTO A','5h+','3.000+','0.76-0.80','160-170W','★★ EVENTO A 150km/2.500m']],
               [1.5*cm,1.4*cm,2.0*cm,2.2*cm,2.0*cm,2.0*cm,5.3*cm]),
           PageBreak(),
    ]

    # ── PÁGINA 9: SESIONES TIPO ───────────────────────────────────────────────
    st += [
        H('7. SESIONES TIPO DEL CICLO'),
        H2('7.1 Martes / Jueves — Intervalos (2h)'),
        mk_table(
            ['Tiempo','Bloque','Potencia/IF','Notas'],
            [['0-20min','Calentamiento Z1-Z2','<130 bpm','Cadencia 90-95rpm'],
             ['20-25min','5min Z4 activación','IF 0.92-0.98','Activar umbral'],
             ['25-35min','Rec. Z1','<125 bpm',''],
             ['35-65min','4×8min Z4 / rec 4min Z1','NP 191-221W','Cadencia 85-92rpm'],
             ['65-90min','2×10min Sweet Spot / rec 5min','NP 185-195W','IF 0.88-0.93'],
             ['90-120min','Vuelta calma Z1-Z2','<130 bpm','']],
            [2.0*cm,7.0*cm,3.5*cm,3.9*cm]),
        Spacer(1,0.4*cm),
        H2('7.2 Sábado — Salida larga (4-5h progresiva)'),
        mk_table(
            ['Tiempo','Zona','IF objetivo','Protocolo'],
            [['H0:00-0:30','Z1 — rodaje suave','IF <0.65','Primeros 30min Z1 OBLIGATORIO'],
             ['H0:30-2:00','Z2 — endurance','IF 0.68-0.74','Ritmo conversacional. Beber cada 15min.'],
             ['H2:00-3:30','Z2 alto','IF 0.70-0.76','Puede incluir subidas moderadas'],
             ['H3:30-4:30','Z2 — controlado','IF 0.70-0.74','No superar 148 bpm FC media'],
             ['H4:30-5:00','Z2 suave','IF 0.68-0.72','Últimos 30min conservar. Evaluar kJ acumulados.']],
            [2.5*cm,3.5*cm,2.5*cm,7.9*cm]),
        Spacer(1,0.3*cm),
        P('<b>Nutrición en salida larga (protocolo obligatorio a practicar en cada salida):</b> '
          'Empezar a beber a los 30min. H1: 60g CHO (gel + isotónica) + 500ml agua. '
          'H2-H3: 60-75g CHO/h + 500-600ml. H4+: 75-90g CHO/h + 500-600ml. '
          'Total: ~350g CHO, 2.5-3L agua. Ratio glucosa:fructosa 2:1. '
          '<b>El intestino necesita entrenamiento — practicar en CADA salida larga.</b>'),
        Spacer(1,0.4*cm),
        H2('7.3 Lunes / Miércoles — Fuerza compensatoria (45-60min)'),
        mk_table(
            ['Ejercicio','Prescripción','Técnica','Descanso'],
            [['Calentamiento','10min bici + 2×10 sentadilla corporal + 2×10 zancadas','',''],
             ['Sentadilla','3 series × 6-8 reps @ 60% 1RM','Concéntrica máxima velocidad','2 min'],
             ['Hip Thrust','3 series × 6-8 reps @ 60% 1RM','Concéntrica máxima velocidad','2 min'],
             ['Bulgara','3 series × 6-8 cada pierna @ 60% 1RM','Concéntrica máxima velocidad','2 min'],
             ['Core','Plancha 3×45s + lateral 3×30s + bird-dog 3×15','Activación lumbar','Final sesión']],
            [2.5*cm,7.0*cm,4.0*cm,2.9*cm]),
        Spacer(1,0.3*cm),
        P('Regla clave (Barranco 2024): <b>parar la serie cuando la velocidad de la repetición '
          'cae visiblemente</b>. No se busca llegar al fallo — se busca velocidad concéntrica alta. '
          'Mínimo 48h entre sesión de fuerza y sesión intensa de bici.'),
        PageBreak(),
    ]

    # ── PÁGINA 10: MONITORIZACIÓN ────────────────────────────────────────────
    st += [
        H('8. MONITORIZACIÓN Y CRITERIOS DE ÉXITO'),
        H2('8.1 Métricas de seguimiento semanal'),
        mk_table(
            ['Métrica','Valor óptimo','Señal de alarma','Fuente'],
            [['CTL','Crecimiento máx. +3-4 pts/semana','Si >5pts/semana: carga excesiva','Intervals.icu PMC'],
             ['TSB','−15 a −25 en semanas de carga','<−30: reducir carga inmediato','Intervals.icu PMC'],
             ['HRV','Estable o al alza (60-70ms)','<45ms más de 3 días: descanso','Garmin/dispositivo diario'],
             ['FC reposo','≤54 bpm (baseline 52)','>57 bpm: fatiga  >60: alarma','Mañana antes de levantarse'],
             ['EF sesiones Z2','Estable o creciente','Caída >5% vs media: mala adapt.','Intervals.icu'],
             ['kJ salida larga','Progresión mensual','Estancamiento >3 semanas: revisar','GPS/potenciómetro']],
            [3.0*cm,4.0*cm,4.5*cm,4.9*cm]),
        Spacer(1,0.4*cm),
        H2('8.2 Señales de alerta'),
        W('⚠ TSB < −30: reducir carga inmediatamente. Semana de descarga obligatoria.'),
        W('⚠ TSS semanal > 700: riesgo alto para atleta master. Máximo recomendado: 650.'),
        W('⚠ HRV < 45ms durante >3 días consecutivos: fatiga autonómica. Cancelar intervalos.'),
        W('⚠ FC reposo > 57 bpm: inflamación o fatiga acumulada. Revisar descanso.'),
        W('⚠ EF cayendo en sesiones similares: posible sobreentrenamiento. Revisar plan.'),
        W('⚠ Dos semanas consecutivas > 600 TSS sin descarga: riesgo lesión.'),
        Spacer(1,0.4*cm),
        H2('8.3 Criterios de éxito del ciclo'),
        OK('FTP testeado ≥215W en test formal (fin de junio).'),
        OK('Salida de 5h / 3.000kJ completada antes del 15 de agosto.'),
        OK('Confirmación 5h / 3.000kJ en semana del 25 de agosto (pre-evento).'),
        OK('kJ ≥2.800 en al menos 2 sesiones. ≥3.000kJ en la salida pico de agosto.'),
        OK('CTL ≥80 al inicio de la semana S7 (11 ago).'),
        OK('Distribución de intensidad: ≥55% Z1-Z2, ≤15% Z3, ≥12% Z4+.'),
        OK('Retest FTP semana S8 (18 ago): mejora ≥5W vs test inicial.'),
        OK('Ciclos 3:1 respetados. Sin semanas >700 TSS. Descarga cada 4 semanas.'),
        OK('EVENTO A 20 sep: completar 5h / 150km / 2.500m / +3.000kJ con IF 0.76-0.80.'),
        Spacer(1,0.4*cm),
        H2('8.4 Proyección de FTP'),
        mk_table(
            ['Fecha','FTP proyectado','Condición'],
            [['Hoy (10 jun)','210W*','No testeado formalmente. Estimado 215-225W.'],
             ['Test (30 jun)','215-225W','Tras recuperación completa. Primer dato fiable.'],
             ['Retest (18 ago)','220-228W','Tras 8 semanas ciclo polarizado + fuerza.'],
             ['Fin 2026 (dic)','225-235W','Proyección con consistencia y ciclos estructurados.'],
             ['Objetivo LT','240-250W','Factible en 12-18 meses con el protocolo correcto.']],
            [3.0*cm,3.0*cm,10.4*cm]),
        Spacer(1,0.4*cm),
        P('* FTP registrado actualmente: 200W (sin test formal). FTP estimado real basado en IF '
          'sostenidos: 210-220W. Usar 210W para calcular zonas hasta el test formal.'),
    ]

    doc.build(st)
    return out

# ─── MAIN ────────────────────────────────────────────────────────────────────
def main():
    print("Cargando datos...")
    wko4   = load_wko4()
    acts   = load_acts()
    pmc    = load_pmc()
    weekly = load_weekly()
    print(f"  WKO4: {len(wko4)} | Intervals: {len(acts)} | PMC: {len(pmc)} días | Semanal: {len(weekly)}")

    print("Generando gráficas...")
    charts = {}
    charts['annual_vol'] = chart_annual_volume(wko4)
    charts['pmc']        = chart_pmc(pmc)
    charts['weekly_tss'] = chart_weekly_tss(weekly)
    charts['intensity']  = chart_intensity(acts)
    charts['ef']         = chart_ef(acts)
    charts['kj_long']    = chart_kj_long(acts)
    charts['plan']       = chart_plan()
    print(f"  {sum(1 for v in charts.values() if v)} gráficas generadas")

    print("Construyendo PDF...")
    out = build(charts, wko4, acts, weekly, pmc)
    print(f"\nPDF generado: {out}")

if __name__ == '__main__':
    main()
