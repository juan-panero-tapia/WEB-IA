# 🚀 Guía Rápida de Despliegue - Widget PowerCurve

## ⚡ Comandos para Ejecutar (Copia y Pega)

Abre **PowerShell** o **CMD** donde normalmente ejecutas Docker y pega estos comandos:

### 1️⃣ Navegar al directorio del proyecto
```powershell
cd "C:\Users\JPANEROT\OneDrive - azureford\@juan\opencode\web_ia"
```

### 2️⃣ Construir la nueva imagen frontend
```powershell
docker build -t cycling-platform-frontend:latest -f Dockerfile.frontend .
```
⏱️ Esto tomará 2-3 minutos

### 3️⃣ Detener y eliminar el contenedor anterior
```powershell
docker stop cycling-platform-frontend
docker rm cycling-platform-frontend
```

### 4️⃣ Crear el nuevo contenedor
```powershell
docker run -d --name cycling-platform-frontend --network cycling-platform-network -p 3001:3001 cycling-platform-frontend:latest
```

### 5️⃣ Reiniciar nginx
```powershell
docker restart nginx
```

### 6️⃣ Verificar que todo funciona
```powershell
docker ps --filter "name=cycling-platform-frontend" --filter "name=nginx"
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
1. Verifica logs: `docker logs cycling-platform-frontend`
2. Limpia caché del navegador: Ctrl + Shift + R
3. Verifica que Docker Desktop esté ejecutándose
