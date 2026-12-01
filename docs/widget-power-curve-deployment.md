# Widget power curve deployment

Esta nota documenta el cambio que convierte la curva de potencia en un widget reutilizable.
Para el mapa general de documentacion, empieza en `docs/INDEX.md`.

## Cambio funcional

- La curva de potencia deja de mostrarse como bloque fijo en `/reports`.
- El widget queda disponible en `/dashboard` y `/training`.
- La configuracion sigue siendo opt-in: cada usuario decide si anadirlo o no.

## Despliegue recomendado

Usa el flujo normal de reconstruccion desde codigo:

```powershell
.\scripts\script-maestro.ps1 -Engine podman -Action up -Source code
```

Si el stack ya esta levantado y solo quieres forzar reemplazo limpio de contenedores de aplicacion, tambien puedes usar:

```powershell
.\scripts\script-maestro.ps1 -Engine podman -Action restart -Source code
```

## Verificacion

- `http://localhost/dashboard` - el widget debe estar disponible en modo edicion, categoria de forma.
- `http://localhost/training` - el widget debe poder anadirse desde personalizacion.
- `http://localhost/reports` - la seccion fija de curva de potencia ya no debe aparecer.

## Si algo falla

- Revisa logs del frontend y backend.
- Fuerza una recarga dura del navegador con `Ctrl+Shift+R`.
- Comprueba que existan datos de potencia sincronizados para el usuario.
