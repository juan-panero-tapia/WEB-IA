# Widget de Curva de Potencia - Instrucciones de Despliegue

## 📋 Resumen de Cambios

Se ha convertido el gráfico de **Curva de Potencia** en un widget reutilizable:

### ✅ Cambios Realizados
- ❌ **Eliminado** de la página `/reports` (era un widget fijo)
- ✅ **Disponible** como widget reutilizable en:
  - Dashboard (`/dashboard`)
  - Entrenamiento (`/training`)

### 📝 Archivos Modificados
- `frontend/src/modules/reports/pages/ReportsPage.tsx`
  - Removido import de `PowerCurveWidget`
  - Eliminada sección "Informes visuales" (líneas 983-991)

---

## 🚀 Cómo Desplegar los Cambios

### Opción 1: Script Automático (Recomendado)

#### Windows PowerShell:
```powershell
cd "C:\Users\JPANEROT\OneDrive - azureford\@juan\opencode\web_ia"
.\rebuild-frontend.ps1
```

#### Windows CMD:
```cmd
cd "C:\Users\JPANEROT\OneDrive - azureford\@juan\opencode\web_ia"
rebuild-frontend.bat
```

### Opción 2: Comandos Manuales

```bash
# 1. Construir nueva imagen
docker build -t cycling-platform-frontend:latest -f Dockerfile.frontend .

# 2. Detener contenedor anterior
docker stop cycling-platform-frontend

# 3. Eliminar contenedor anterior
docker rm cycling-platform-frontend

# 4. Crear nuevo contenedor
docker run -d \
  --name cycling-platform-frontend \
  --network cycling-platform-network \
  -p 3001:3001 \
  cycling-platform-frontend:latest

# 5. Reiniciar nginx
docker restart nginx
```

---

## 🎯 Cómo Usar el Widget

### En el Dashboard (http://localhost/dashboard):
1. Haz clic en **"Personalizar"** (botón superior derecha)
2. Desplázate hasta la sección **"Añadir widgets"**
3. Busca en la categoría **"Forma"**
4. Encuentra **"Curva de potencia"**
5. Haz clic en **"Añadir"**
6. El widget aparecerá al final del dashboard
7. Usa los controles para moverlo, redimensionarlo o eliminarlo

### En Entrenamiento (http://localhost/training):
1. Haz clic en **"Personalizar widgets"** (botón superior derecha)
2. Sigue los mismos pasos que en Dashboard

---

## 📊 Características del Widget

- **Gráfico interactivo** con líneas y barras
- **Selector de período**: 7d, 30d, 90d, 365d, Todo
- **3 modos de comparación**:
  - Sin comparar
  - Periodo anterior (configurable)
  - Actividad específica
- **Tabla de valores** por duración (5s, 1min, 5min, 20min, etc.)
- **Deltas visuales** entre período actual y comparación
- **Fechas de récords** para cada duración
- **Tooltips informativos** con detalles completos

---

## ✅ Verificación

Después del despliegue, verifica:

1. **Dashboard**: http://localhost/dashboard
   - El widget NO debe aparecer por defecto
   - Debe estar disponible en modo edición bajo "Forma"

2. **Entrenamiento**: http://localhost/training
   - El widget NO debe aparecer por defecto
   - Debe estar disponible en modo edición bajo "Forma"

3. **Informes**: http://localhost/reports
   - La sección "Informes visuales" debe haber desaparecido
   - Solo deben aparecer las tarjetas de reportes PDF

---

## 🔧 Solución de Problemas

### El widget no aparece en modo edición
- Verifica que el contenedor se haya reconstruido correctamente
- Limpia la caché del navegador (Ctrl + Shift + R)
- Revisa los logs del contenedor: `docker logs cycling-platform-frontend`

### Error al construir la imagen
- Verifica que Docker Desktop esté en ejecución
- Asegúrate de estar en el directorio correcto
- Revisa que los archivos fuente estén presentes

### El widget aparece vacío
- Verifica que tengas datos de potencia sincronizados
- Los datos provienen de Intervals.icu (streams)
- Sincroniza actividades primero

---

## 📌 Notas Adicionales

- El widget ya estaba registrado en `widgetRegistry.tsx` (líneas 67-74)
- No se modificó la configuración por defecto (el usuario debe agregarlo manualmente)
- El widget es compartido entre Dashboard y Entrenamiento
- Los usuarios existentes mantendrán su configuración actual

---

## 🆘 Soporte

Si encuentras algún problema:
1. Revisa los logs del contenedor frontend
2. Verifica que nginx esté redirigiendo correctamente
3. Comprueba la consola del navegador para errores JavaScript
