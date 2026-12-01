"""
Generador de informes PDF programables y personalizables.

Incluye:
- Análisis de temperatura vs rendimiento
- Resumen semanal (TSS, horas, kJ)
- Progresión de FTP
"""

from __future__ import annotations

import datetime as dt
from pathlib import Path
from typing import Optional

import matplotlib
matplotlib.use('Agg')  # Backend sin GUI
import matplotlib.pyplot as plt
import pandas as pd
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT, TA_RIGHT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import cm
from reportlab.platypus import (
    Image,
    PageBreak,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)


class ComprehensiveReportGenerator:
    """Generador de informes PDF comprensivos y personalizables."""
    
    def __init__(self, cycling_data_dir: Path):
        self.cycling_data_dir = cycling_data_dir
        self.entrenos_dir = cycling_data_dir / "@entrenos"
        self.informes_dir = cycling_data_dir / "@informes"
        self.informes_dir.mkdir(parents=True, exist_ok=True)
        
        # Estilos
        self.styles = getSampleStyleSheet()
        self._setup_custom_styles()
    
    def _setup_custom_styles(self):
        """Configura estilos personalizados para el PDF."""
        # Título principal
        self.styles.add(ParagraphStyle(
            name='CustomTitle',
            parent=self.styles['Title'],
            fontSize=24,
            textColor=colors.HexColor('#1e40af'),
            spaceAfter=30,
            alignment=TA_CENTER,
        ))
        
        # Subtítulo
        self.styles.add(ParagraphStyle(
            name='CustomHeading1',
            parent=self.styles['Heading1'],
            fontSize=16,
            textColor=colors.HexColor('#1e40af'),
            spaceAfter=12,
            spaceBefore=20,
        ))
        
        # Heading 2
        self.styles.add(ParagraphStyle(
            name='CustomHeading2',
            parent=self.styles['Heading2'],
            fontSize=13,
            textColor=colors.HexColor('#3b82f6'),
            spaceAfter=10,
            spaceBefore=15,
        ))
        
        # Texto normal
        self.styles.add(ParagraphStyle(
            name='CustomBody',
            parent=self.styles['BodyText'],
            fontSize=10,
            leading=14,
            spaceAfter=10,
        ))
        
        # Fecha/metadata
        self.styles.add(ParagraphStyle(
            name='Metadata',
            parent=self.styles['Normal'],
            fontSize=9,
            textColor=colors.gray,
            alignment=TA_RIGHT,
        ))
    
    def generate(
        self,
        start_date: Optional[dt.date] = None,
        end_date: Optional[dt.date] = None,
        include_temperature: bool = True,
        include_weekly_summary: bool = True,
        include_ftp_progression: bool = True,
    ) -> Path:
        """
        Genera un informe PDF comprensivo.
        
        Args:
            start_date: Fecha de inicio del análisis (None = últimos 90 días)
            end_date: Fecha final del análisis (None = hoy)
            include_temperature: Incluir análisis de temperatura
            include_weekly_summary: Incluir resumen semanal
            include_ftp_progression: Incluir progresión de FTP
        
        Returns:
            Path del PDF generado
        """
        # Fechas por defecto
        if end_date is None:
            end_date = dt.date.today()
        if start_date is None:
            start_date = end_date - dt.timedelta(days=90)
        
        # Nombre del archivo
        filename = f"informe-comprensivo-{start_date.isoformat()}_to_{end_date.isoformat()}.pdf"
        output_path = self.informes_dir / filename
        
        # Crear documento
        doc = SimpleDocTemplate(
            str(output_path),
            pagesize=A4,
            rightMargin=2*cm,
            leftMargin=2*cm,
            topMargin=2*cm,
            bottomMargin=2*cm,
        )
        
        # Contenido
        story = []
        
        # Portada
        story.extend(self._build_cover(start_date, end_date))
        
        # Resumen ejecutivo
        story.extend(self._build_executive_summary(start_date, end_date))
        
        # Análisis de temperatura
        if include_temperature:
            story.append(PageBreak())
            story.extend(self._build_temperature_section())
        
        # Resumen semanal
        if include_weekly_summary:
            story.append(PageBreak())
            story.extend(self._build_weekly_summary_section(start_date, end_date))
        
        # Progresión de FTP
        if include_ftp_progression:
            story.append(PageBreak())
            story.extend(self._build_ftp_progression_section(start_date, end_date))
        
        # Footer
        story.extend(self._build_footer())
        
        # Construir PDF
        doc.build(story)
        
        return output_path
    
    def _build_cover(self, start_date: dt.date, end_date: dt.date) -> list:
        """Construye la portada del informe."""
        elements = []
        
        # Título
        elements.append(Spacer(1, 3*cm))
        elements.append(Paragraph(
            "Informe de Entrenamiento<br/>Ciclismo de Ruta",
            self.styles['CustomTitle']
        ))
        
        # Período
        elements.append(Spacer(1, 1*cm))
        period_text = f"Período: <b>{start_date.strftime('%d/%m/%Y')}</b> - <b>{end_date.strftime('%d/%m/%Y')}</b>"
        elements.append(Paragraph(period_text, self.styles['CustomBody']))
        
        # Fecha de generación
        elements.append(Spacer(1, 0.5*cm))
        gen_date = f"Generado: {dt.date.today().strftime('%d/%m/%Y')}"
        elements.append(Paragraph(gen_date, self.styles['Metadata']))
        
        return elements
    
    def _build_executive_summary(self, start_date: dt.date, end_date: dt.date) -> list:
        """Construye el resumen ejecutivo."""
        elements = []
        
        elements.append(PageBreak())
        elements.append(Paragraph("Resumen Ejecutivo", self.styles['CustomHeading1']))
        
        # Cargar datos
        activities_csv = self.entrenos_dir / "intervals_activities.csv"
        if not activities_csv.exists():
            elements.append(Paragraph(
                "⚠️ No se encontraron datos de actividades. "
                "Ejecuta el script de descarga de Intervals.icu primero.",
                self.styles['CustomBody']
            ))
            return elements
        
        df = pd.read_csv(activities_csv, encoding='utf-8-sig', decimal=',', thousands='.')
        
        # Adaptar nombres de columnas de Intervals.icu
        column_mapping = {
            'date': 'start_date',
            'icu_training_load': 'training_load',
        }
        df = df.rename(columns=column_mapping)
        
        df['start_date'] = pd.to_datetime(df['start_date'])
        
        # Filtrar por rango de fechas
        mask = (df['start_date'].dt.date >= start_date) & (df['start_date'].dt.date <= end_date)
        df_period = df[mask]
        
        if len(df_period) == 0:
            elements.append(Paragraph(
                f"No se encontraron actividades en el período {start_date} - {end_date}",
                self.styles['CustomBody']
            ))
            return elements
        
        # Calcular métricas
        num_activities = len(df_period)
        total_hours = df_period['moving_time'].sum() / 3600  # segundos a horas
        total_distance = df_period['distance'].sum() / 1000  # metros a km
        total_tss = df_period['training_load'].sum()
        
        # Tabla de resumen
        summary_data = [
            ['Métrica', 'Valor'],
            ['Total Actividades', f"{num_activities}"],
            ['Horas Totales', f"{total_hours:.1f}h"],
            ['Distancia Total', f"{total_distance:.0f} km"],
            ['TSS Acumulado', f"{total_tss:.0f}"],
            ['TSS/semana promedio', f"{total_tss / ((end_date - start_date).days / 7):.0f}"],
        ]
        
        table = Table(summary_data, colWidths=[8*cm, 5*cm])
        table.setStyle(TableStyle([
            ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#1e40af')),
            ('TEXTCOLOR', (0, 0), (-1, 0), colors.whitesmoke),
            ('ALIGN', (0, 0), (-1, -1), 'LEFT'),
            ('ALIGN', (1, 0), (1, -1), 'RIGHT'),
            ('FONTNAME', (0, 0), (-1, 0), 'Helvetica-Bold'),
            ('FONTSIZE', (0, 0), (-1, 0), 11),
            ('BOTTOMPADDING', (0, 0), (-1, 0), 12),
            ('BACKGROUND', (0, 1), (-1, -1), colors.beige),
            ('GRID', (0, 0), (-1, -1), 1, colors.grey),
        ]))
        
        elements.append(Spacer(1, 0.5*cm))
        elements.append(table)
        
        return elements
    
    def _build_temperature_section(self) -> list:
        """Construye la sección de análisis de temperatura."""
        elements = []
        
        elements.append(Paragraph("Análisis de Temperatura", self.styles['CustomHeading1']))
        elements.append(Paragraph(
            "Impacto de la temperatura ambiente en el rendimiento de entrenamiento",
            self.styles['CustomBody']
        ))
        
        # Verificar si existe el análisis de temperatura
        temp_image = self.cycling_data_dir / "temp_analysis.png"
        temp_report = self.cycling_data_dir / "informe-temperatura-rendimiento.md"
        
        if not temp_image.exists() or not temp_report.exists():
            elements.append(Spacer(1, 0.5*cm))
            elements.append(Paragraph(
                "⚠️ Análisis de temperatura no disponible. "
                "Ejecuta: <b>python backend/scripts/temp_analysis.py</b>",
                self.styles['CustomBody']
            ))
            return elements
        
        # Leer resumen del markdown
        content = temp_report.read_text(encoding='utf-8')
        lines = content.splitlines()
        
        # Extraer hallazgos clave
        summary = []
        in_hallazgos = False
        for line in lines:
            stripped = line.strip()
            if "hallazgos clave" in stripped.lower():
                in_hallazgos = True
                continue
            if in_hallazgos and stripped.startswith("##"):
                break
            if in_hallazgos and stripped.startswith(("1.", "2.", "3.", "4.", "5.")):
                text = stripped.split(".", 1)[1].strip()
                # Limpiar markdown bold y emojis
                text = text.replace("**", "").replace("📉", "").replace("🔥", "").replace("⚠️", "")
                summary.append(text)
        
        # Mostrar hallazgos
        if summary:
            elements.append(Spacer(1, 0.5*cm))
            elements.append(Paragraph("Hallazgos Principales:", self.styles['CustomHeading2']))
            for i, finding in enumerate(summary[:5], 1):
                elements.append(Paragraph(f"{i}. {finding}", self.styles['CustomBody']))
        
        # Incluir imagen
        elements.append(Spacer(1, 1*cm))
        elements.append(Paragraph("Visualizaciones:", self.styles['CustomHeading2']))
        elements.append(Spacer(1, 0.3*cm))
        
        # Ajustar tamaño de imagen al ancho de página
        img = Image(str(temp_image), width=16*cm, height=12*cm)
        elements.append(img)
        
        elements.append(Spacer(1, 0.5*cm))
        elements.append(Paragraph(
            "<i>Gráficas: Dispersión Temperatura-Potencia/FC, Distribución por rango, Serie temporal</i>",
            self.styles['Metadata']
        ))
        
        return elements
    
    def _build_weekly_summary_section(self, start_date: dt.date, end_date: dt.date) -> list:
        """Construye la sección de resumen semanal."""
        elements = []
        
        elements.append(Paragraph("Resumen Semanal", self.styles['CustomHeading1']))
        elements.append(Paragraph(
            "Distribución de carga de entrenamiento por semana",
            self.styles['CustomBody']
        ))
        
        # Cargar datos
        activities_csv = self.entrenos_dir / "intervals_activities.csv"
        if not activities_csv.exists():
            elements.append(Spacer(1, 0.5*cm))
            elements.append(Paragraph(
                "⚠️ Datos no disponibles",
                self.styles['CustomBody']
            ))
            return elements
        
        df = pd.read_csv(activities_csv, encoding='utf-8-sig', decimal=',', thousands='.')
        
        # Adaptar nombres de columnas de Intervals.icu
        column_mapping = {
            'date': 'start_date',
            'icu_training_load': 'training_load',
        }
        df = df.rename(columns=column_mapping)
        
        df['start_date'] = pd.to_datetime(df['start_date'])
        
        # Filtrar por rango
        mask = (df['start_date'].dt.date >= start_date) & (df['start_date'].dt.date <= end_date)
        df_period = df[mask].copy()
        
        if len(df_period) == 0:
            elements.append(Paragraph("No hay datos en este período", self.styles['CustomBody']))
            return elements
        
        # Agrupar por semana
        df_period['week'] = df_period['start_date'].dt.to_period('W').apply(lambda r: r.start_time)
        weekly = df_period.groupby('week').agg({
            'name': 'count',  # número de actividades (usando 'name' en lugar de 'id')
            'moving_time': 'sum',  # tiempo total
            'training_load': 'sum',  # TSS total
            'distance': 'sum',  # distancia total
        }).reset_index()
        
        weekly['num_activities'] = weekly['name']  # renombrar para claridad
        weekly['hours'] = weekly['moving_time'] / 3600
        weekly['km'] = weekly['distance'] / 1000
        weekly['week_label'] = weekly['week'].dt.strftime('%d/%m')
        
        # Crear gráfica
        fig, axes = plt.subplots(2, 2, figsize=(12, 8))
        fig.suptitle('Resumen Semanal de Entrenamiento', fontsize=16, fontweight='bold')
        
        # TSS semanal
        axes[0, 0].bar(weekly['week_label'], weekly['training_load'], color='#3b82f6')
        axes[0, 0].set_title('TSS Semanal')
        axes[0, 0].set_ylabel('TSS')
        axes[0, 0].tick_params(axis='x', rotation=45)
        axes[0, 0].grid(axis='y', alpha=0.3)
        
        # Horas semanales
        axes[0, 1].bar(weekly['week_label'], weekly['hours'], color='#10b981')
        axes[0, 1].set_title('Horas Semanales')
        axes[0, 1].set_ylabel('Horas')
        axes[0, 1].tick_params(axis='x', rotation=45)
        axes[0, 1].grid(axis='y', alpha=0.3)
        
        # Distancia semanal
        axes[1, 0].bar(weekly['week_label'], weekly['km'], color='#f59e0b')
        axes[1, 0].set_title('Distancia Semanal')
        axes[1, 0].set_ylabel('Kilómetros')
        axes[1, 0].tick_params(axis='x', rotation=45)
        axes[1, 0].grid(axis='y', alpha=0.3)
        
        # Número de entrenamientos
        axes[1, 1].bar(weekly['week_label'], weekly['num_activities'], color='#8b5cf6')
        axes[1, 1].set_title('Entrenamientos por Semana')
        axes[1, 1].set_ylabel('Cantidad')
        axes[1, 1].tick_params(axis='x', rotation=45)
        axes[1, 1].grid(axis='y', alpha=0.3)
        
        plt.tight_layout()
        
        # Guardar gráfica temporal
        temp_chart = self.cycling_data_dir / "temp_weekly_summary.png"
        plt.savefig(temp_chart, dpi=150, bbox_inches='tight')
        plt.close()
        
        # Agregar gráfica al PDF
        elements.append(Spacer(1, 0.5*cm))
        img = Image(str(temp_chart), width=16*cm, height=10.7*cm)
        elements.append(img)
        
        # Tabla de resumen numérico
        elements.append(Spacer(1, 1*cm))
        elements.append(Paragraph("Detalle Semanal:", self.styles['CustomHeading2']))
        
        table_data = [['Semana', 'Entrenos', 'Horas', 'TSS', 'km']]
        for _, row in weekly.iterrows():
            table_data.append([
                row['week_label'],
                f"{int(row['num_activities'])}",
                f"{row['hours']:.1f}h",
                f"{row['training_load']:.0f}",
                f"{row['km']:.0f}",
            ])
        
        table = Table(table_data, colWidths=[3*cm, 3*cm, 3*cm, 3*cm, 3*cm])
        table.setStyle(TableStyle([
            ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#1e40af')),
            ('TEXTCOLOR', (0, 0), (-1, 0), colors.whitesmoke),
            ('ALIGN', (0, 0), (-1, -1), 'CENTER'),
            ('FONTNAME', (0, 0), (-1, 0), 'Helvetica-Bold'),
            ('FONTSIZE', (0, 0), (-1, 0), 10),
            ('BOTTOMPADDING', (0, 0), (-1, 0), 12),
            ('BACKGROUND', (0, 1), (-1, -1), colors.beige),
            ('GRID', (0, 0), (-1, -1), 1, colors.grey),
        ]))
        
        elements.append(Spacer(1, 0.3*cm))
        elements.append(table)
        
        return elements
    
    def _build_ftp_progression_section(self, start_date: dt.date, end_date: dt.date) -> list:
        """Construye la sección de progresión de FTP."""
        elements = []
        
        elements.append(Paragraph("Progresión de FTP", self.styles['CustomHeading1']))
        elements.append(Paragraph(
            "Evolución del FTP estimado y potencia crítica en el tiempo",
            self.styles['CustomBody']
        ))
        
        # Cargar datos de actividades
        activities_csv = self.entrenos_dir / "intervals_activities.csv"
        if not activities_csv.exists():
            elements.append(Spacer(1, 0.5*cm))
            elements.append(Paragraph(
                "⚠️ Datos no disponibles",
                self.styles['CustomBody']
            ))
            return elements
        
        df = pd.read_csv(activities_csv, encoding='utf-8-sig', decimal=',', thousands='.')
        
        # Adaptar nombres de columnas de Intervals.icu
        column_mapping = {
            'date': 'start_date',
            'icu_training_load': 'training_load',
        }
        df = df.rename(columns=column_mapping)
        
        df['start_date'] = pd.to_datetime(df['start_date'])
        
        # Filtrar por rango
        mask = (df['start_date'].dt.date >= start_date) & (df['start_date'].dt.date <= end_date)
        df_period = df[mask].copy()
        
        if len(df_period) == 0:
            elements.append(Paragraph("No hay datos en este período", self.styles['CustomBody']))
            return elements
        
        # Buscar columna de FTP estimado
        ftp_col = None
        for col in ['estimated_ftp', 'icu_ftp', 'ftp']:
            if col in df_period.columns:
                ftp_col = col
                break
        
        if ftp_col is None or df_period[ftp_col].isna().all():
            elements.append(Spacer(1, 0.5*cm))
            elements.append(Paragraph(
                "⚠️ No se encontraron datos de FTP estimado en las actividades",
                self.styles['CustomBody']
            ))
            return elements
        
        # Filtrar valores válidos
        ftp_data = df_period[['start_date', ftp_col]].dropna()
        ftp_data = ftp_data[ftp_data[ftp_col] > 0]
        
        if len(ftp_data) < 2:
            elements.append(Paragraph(
                "⚠️ Insuficientes datos de FTP para mostrar progresión",
                self.styles['CustomBody']
            ))
            return elements
        
        # Crear gráfica
        fig, ax = plt.subplots(figsize=(12, 6))
        
        ax.plot(ftp_data['start_date'], ftp_data[ftp_col], 
                marker='o', linewidth=2, markersize=6, color='#3b82f6', label='FTP Estimado')
        
        # Línea de tendencia
        from scipy.stats import linregress
        x_numeric = (ftp_data['start_date'] - ftp_data['start_date'].min()).dt.days
        slope, intercept, r_value, _, _ = linregress(x_numeric, ftp_data[ftp_col])
        
        trend_line = slope * x_numeric + intercept
        ax.plot(ftp_data['start_date'], trend_line, 
                linestyle='--', linewidth=2, color='#f59e0b', alpha=0.7, label='Tendencia')
        
        ax.set_title('Evolución del FTP Estimado', fontsize=14, fontweight='bold')
        ax.set_xlabel('Fecha')
        ax.set_ylabel('FTP (watts)')
        ax.legend()
        ax.grid(True, alpha=0.3)
        
        # Rotar etiquetas de fecha
        plt.xticks(rotation=45, ha='right')
        plt.tight_layout()
        
        # Guardar gráfica
        temp_chart = self.cycling_data_dir / "temp_ftp_progression.png"
        plt.savefig(temp_chart, dpi=150, bbox_inches='tight')
        plt.close()
        
        # Agregar al PDF
        elements.append(Spacer(1, 0.5*cm))
        img = Image(str(temp_chart), width=16*cm, height=8*cm)
        elements.append(img)
        
        # Análisis de tendencia
        elements.append(Spacer(1, 0.5*cm))
        elements.append(Paragraph("Análisis de Tendencia:", self.styles['CustomHeading2']))
        
        ftp_inicial = ftp_data[ftp_col].iloc[0]
        ftp_final = ftp_data[ftp_col].iloc[-1]
        cambio_absoluto = ftp_final - ftp_inicial
        cambio_porcentual = (cambio_absoluto / ftp_inicial) * 100
        
        if cambio_absoluto > 0:
            trend_icon = "📈"
            trend_text = f"Mejora de <b>{cambio_absoluto:.0f}W</b> ({cambio_porcentual:+.1f}%)"
        elif cambio_absoluto < 0:
            trend_icon = "📉"
            trend_text = f"Disminución de <b>{abs(cambio_absoluto):.0f}W</b> ({cambio_porcentual:.1f}%)"
        else:
            trend_icon = "➡️"
            trend_text = "Sin cambios significativos"
        
        elements.append(Paragraph(
            f"{trend_icon} <b>FTP Inicial:</b> {ftp_inicial:.0f}W → <b>FTP Final:</b> {ftp_final:.0f}W",
            self.styles['CustomBody']
        ))
        elements.append(Paragraph(trend_text, self.styles['CustomBody']))
        
        return elements
    
    def _build_footer(self) -> list:
        """Construye el pie del informe."""
        elements = []
        
        elements.append(Spacer(1, 2*cm))
        elements.append(Paragraph(
            "<i>Informe generado automáticamente por Cycling Performance Platform</i>",
            self.styles['Metadata']
        ))
        
        return elements
