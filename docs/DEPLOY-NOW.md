# 🚀 Guía Rápida de Despliegue - Widget PowerCurve

## ⚡ Comandos para Ejecutar (Copia y Pega)

Abre **PowerShell** en la raiz del proyecto y pega estos comandos:

### 1️⃣ Navegar al directorio del proyecto
```powershell
cd "C:\Users\JPANEROT\OneDrive - azureford\@juan\opencode\web_ia"
```

### 2️⃣ Aplicar el cambio con el flujo recomendado
```powershell
.\scripts\script-maestro.ps1 -Engine podman -Action up -Source code
```
⏱️ Esto reconstruye las imagenes necesarias y reemplaza los contenedores de aplicacion.

### 3️⃣ Si ya tenias el stack levantado y quieres forzar un reinicio limpio
```powershell
.\scripts\script-maestro.ps1 -Engine podman -Action restart -Source code
```

### 4️⃣ Verificar el estado del stack
```powershell
.\scripts\script-maestro.ps1 -Engine podman -Action status
```

### 5️⃣ Si necesitas revisar logs del frontend
```powershell
podman logs cycling-platform-frontend --tail 100
```

---

## ✅ Verificación Final

Abre tu navegador y visita:

1. **http://localhost/reports**
   - ❌ NO debe aparecer la sección "Informes visuales"
   - ✅ Solo deben aparecer las tarjetas de reportes PDF

2. **http://localhost/dashboard**
   - Haz clic en "Personalizar"
   - Busca en "Forma" → "Curva de potencia"
   - Haz clic en "Añadir"
   - ✅ El widget debe aparecer

3. **http://localhost/training**
   - Haz clic en "Personalizar widgets"
   - Busca en "Forma" → "Curva de potencia"
   - Haz clic en "Añadir"
   - ✅ El widget debe aparecer

---

## 📦 Resumen de Cambios

### Antes:
- ✅ Widget fijo en `/reports` (no se podía mover)
- ❌ No disponible en Dashboard
- ❌ No disponible en Entrenamiento

### Después:
- ❌ Removido de `/reports`
- ✅ Disponible como widget en Dashboard (agregable manualmente)
- ✅ Disponible como widget en Entrenamiento (agregable manualmente)
- ✅ Se puede mover, redimensionar y eliminar
- ✅ Mismo diseño y funcionalidad

---

## 🎯 Funcionalidades del Widget

- **Comparación por períodos**: 7d, 30d, 90d, 365d, histórico
- **Comparación con actividad**: Compara con una sesión específica
- **Tabla de potencias**: Por duración (5s, 1min, 5min, 20min, etc.)
- **Deltas visuales**: Diferencias en watts entre períodos
- **Fechas de récords**: Cuándo se logró cada mejor marca

---

## ❓ ¿Necesitas Ayuda?

Si algo no funciona:
1. Verifica logs: `podman logs cycling-platform-frontend`
2. Limpia caché del navegador: Ctrl + Shift + R
3. Verifica que la maquina de Podman este arrancada: `podman machine start`
