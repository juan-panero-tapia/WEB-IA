#!/usr/bin/env python3
"""
Análisis de influencia de temperatura en sesiones de ~2 horas
"""
import asyncio
import sys
import os
from pathlib import Path
from datetime import date, timedelta

# Set working directory
os.chdir('/app')
sys.path.insert(0, '/app')

from sqlalchemy import select
from app.core.database import get_db
from app.modules.integrations.models import ActivityRecord
import matplotlib.pyplot as plt
import matplotlib
matplotlib.use('Agg')
import pandas as pd
import numpy as np
from scipy import stats

async def analyze_temp_impact():
    """Analizar impacto de temperatura en rendimiento de sesiones de ~2h"""
    
    async for db in get_db():
        # Obtener actividades del último año con duración 1.5h - 2.5h
        one_year_ago = date.today() - timedelta(days=365)
        stmt = select(ActivityRecord).where(
            ActivityRecord.date >= one_year_ago,
            ActivityRecord.moving_time_seconds >= 5400,  # 1.5h
            ActivityRecord.moving_time_seconds <= 9000,   # 2.5h
            ActivityRecord.normalized_power_watts.isnot(None),
        ).order_by(ActivityRecord.date)
        
        result = await db.execute(stmt)
        activities = result.scalars().all()
        
        print(f"📊 Actividades de ~2h en el último año: {len(activities)}")
        
        # Extraer datos
        data = []
        for a in activities:
            raw = a.raw_data or {}
            temp = raw.get('avg_temp') or raw.get('icu_avg_temp') or raw.get('average_temp')
            
            if temp is not None and a.normalized_power_watts:
                data.append({
                    'date': str(a.date),
                    'temp': float(temp),
                    'np': float(a.normalized_power_watts),
                    'avg_power': float(a.avg_power_watts) if a.avg_power_watts else None,
                    'tss': float(a.training_load) if a.training_load else None,
                    'if': float(a.intensity_factor) if a.intensity_factor else None,
                    'avg_hr': float(a.avg_heart_rate) if a.avg_heart_rate else None,
                    'duration_h': a.moving_time_seconds / 3600,
                    'kj': float(a.kilojoules) if a.kilojoules else None,
                })
        
        if not data:
            print("❌ No hay datos de temperatura disponibles")
            return
        
        df = pd.DataFrame(data)
        print(f"\n✅ Sesiones con datos de temperatura: {len(df)}")
        print(f"📈 Rango de temperatura: {df['temp'].min():.1f}°C - {df['temp'].max():.1f}°C")
        print(f"⚡ Potencia normalizada media: {df['np'].mean():.0f}W")
        
        # Calcular correlaciones
        if len(df) >= 10:
            corr_np_temp, p_np = stats.pearsonr(df['temp'], df['np'])
            print(f"\n📊 Correlación Temperatura vs NP: {corr_np_temp:.3f} (p={p_np:.4f})")
            
            if 'avg_hr' in df and df['avg_hr'].notna().sum() >= 10:
                df_hr = df[df['avg_hr'].notna()]
                corr_hr_temp, p_hr = stats.pearsonr(df_hr['temp'], df_hr['avg_hr'])
                print(f"💓 Correlación Temperatura vs FC: {corr_hr_temp:.3f} (p={p_hr:.4f})")
            
            if 'if' in df and df['if'].notna().sum() >= 10:
                df_if = df[df['if'].notna()]
                corr_if_temp, p_if = stats.pearsonr(df_if['temp'], df_if['if'])
                print(f"🎯 Correlación Temperatura vs IF: {corr_if_temp:.3f} (p={p_if:.4f})")
        
        # Generar gráficas
        print("\n🎨 Generando gráficas...")
        
        fig, axes = plt.subplots(2, 2, figsize=(14, 10))
        fig.suptitle('Impacto de la Temperatura en Sesiones de ~2 Horas\nÚltimos 12 meses', 
                     fontsize=16, fontweight='bold')
        
        # 1. Scatter: Temperatura vs Potencia Normalizada
        ax1 = axes[0, 0]
        ax1.scatter(df['temp'], df['np'], alpha=0.6, s=100, c=df['temp'], cmap='RdYlBu_r')
        z = np.polyfit(df['temp'], df['np'], 1)
        p = np.poly1d(z)
        ax1.plot(df['temp'], p(df['temp']), "r--", alpha=0.8, linewidth=2)
        ax1.set_xlabel('Temperatura (°C)', fontsize=11)
        ax1.set_ylabel('Potencia Normalizada (W)', fontsize=11)
        ax1.set_title('Temperatura vs Potencia Normalizada', fontweight='bold')
        ax1.grid(True, alpha=0.3)
        if len(df) >= 10:
            ax1.text(0.05, 0.95, f'Correlación: {corr_np_temp:.3f}', 
                    transform=ax1.transAxes, fontsize=10, verticalalignment='top',
                    bbox=dict(boxstyle='round', facecolor='wheat', alpha=0.5))
        
        # 2. Boxplot: Potencia por rangos de temperatura
        ax2 = axes[0, 1]
        temp_bins = pd.cut(df['temp'], bins=[0, 10, 15, 20, 25, 40], 
                          labels=['<10°C', '10-15°C', '15-20°C', '20-25°C', '>25°C'])
        df['temp_range'] = temp_bins
        df.boxplot(column='np', by='temp_range', ax=ax2)
        ax2.set_xlabel('Rango de Temperatura', fontsize=11)
        ax2.set_ylabel('Potencia Normalizada (W)', fontsize=11)
        ax2.set_title('Distribución de Potencia por Temperatura', fontweight='bold')
        plt.sca(ax2)
        plt.xticks(rotation=45)
        
        # 3. Temperatura vs FC (si disponible)
        ax3 = axes[1, 0]
        df_hr = df[df['avg_hr'].notna()]
        if len(df_hr) >= 5:
            ax3.scatter(df_hr['temp'], df_hr['avg_hr'], alpha=0.6, s=100, 
                       c=df_hr['temp'], cmap='coolwarm')
            z_hr = np.polyfit(df_hr['temp'], df_hr['avg_hr'], 1)
            p_hr = np.poly1d(z_hr)
            ax3.plot(df_hr['temp'], p_hr(df_hr['temp']), "r--", alpha=0.8, linewidth=2)
            ax3.set_xlabel('Temperatura (°C)', fontsize=11)
            ax3.set_ylabel('Frecuencia Cardíaca Media (ppm)', fontsize=11)
            ax3.set_title('Temperatura vs Frecuencia Cardíaca', fontweight='bold')
            ax3.grid(True, alpha=0.3)
            if len(df_hr) >= 10:
                corr_hr_temp, _ = stats.pearsonr(df_hr['temp'], df_hr['avg_hr'])
                ax3.text(0.05, 0.95, f'Correlación: {corr_hr_temp:.3f}', 
                        transform=ax3.transAxes, fontsize=10, verticalalignment='top',
                        bbox=dict(boxstyle='round', facecolor='wheat', alpha=0.5))
        else:
            ax3.text(0.5, 0.5, 'Datos de FC insuficientes', 
                    ha='center', va='center', fontsize=12)
            ax3.set_title('Temperatura vs Frecuencia Cardíaca', fontweight='bold')
        
        # 4. Serie temporal: Temperatura y NP a lo largo del año
        ax4 = axes[1, 1]
        df['date_parsed'] = pd.to_datetime(df['date'])
        ax4_twin = ax4.twinx()
        ax4.plot(df['date_parsed'], df['temp'], 'o-', color='orange', 
                label='Temperatura', alpha=0.7, linewidth=2)
        ax4_twin.plot(df['date_parsed'], df['np'], 's-', color='blue', 
                     label='Potencia NP', alpha=0.7, linewidth=2)
        ax4.set_xlabel('Fecha', fontsize=11)
        ax4.set_ylabel('Temperatura (°C)', fontsize=11, color='orange')
        ax4_twin.set_ylabel('Potencia Normalizada (W)', fontsize=11, color='blue')
        ax4.set_title('Evolución Temporal: Temperatura y Potencia', fontweight='bold')
        ax4.tick_params(axis='y', labelcolor='orange')
        ax4_twin.tick_params(axis='y', labelcolor='blue')
        ax4.grid(True, alpha=0.3)
        ax4.legend(loc='upper left')
        ax4_twin.legend(loc='upper right')
        plt.setp(ax4.xaxis.get_majorticklabels(), rotation=45, ha='right')
        
        plt.tight_layout()
        
        output_path = Path(__file__).parent.parent.parent / 'cycling-data' / 'temp_analysis.png'
        output_path.parent.mkdir(exist_ok=True)
        plt.savefig(output_path, dpi=150, bbox_inches='tight')
        print(f"✅ Gráfica guardada: {output_path}")
        
        # Generar resumen estadístico
        print("\n" + "="*60)
        print("📊 RESUMEN ESTADÍSTICO POR RANGO DE TEMPERATURA")
        print("="*60)
        
        summary = df.groupby('temp_range', observed=True).agg({
            'np': ['mean', 'std', 'count'],
            'avg_hr': 'mean',
            'if': 'mean',
            'tss': 'mean'
        }).round(2)
        
        print(summary.to_string())
        
        # Análisis de rendimiento óptimo
        print("\n" + "="*60)
        print("🎯 ZONA DE TEMPERATURA ÓPTIMA")
        print("="*60)
        
        mean_np_by_temp = df.groupby('temp_range', observed=True)['np'].mean().sort_values(ascending=False)
        best_temp_range = mean_np_by_temp.index[0]
        best_np = mean_np_by_temp.values[0]
        
        print(f"✅ Mejor rendimiento: {best_temp_range} con {best_np:.0f}W de media")
        print(f"📉 Peor rendimiento: {mean_np_by_temp.index[-1]} con {mean_np_by_temp.values[-1]:.0f}W")
        print(f"📊 Diferencia: {best_np - mean_np_by_temp.values[-1]:.0f}W ({(best_np/mean_np_by_temp.values[-1]-1)*100:.1f}%)")
        
        break

if __name__ == '__main__':
    asyncio.run(analyze_temp_impact())
