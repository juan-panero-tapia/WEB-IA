# Regla de exportacion - bundle ligero

## Regla obligatoria

La carpeta raiz `cycling-data/` **no debe incluirse nunca** en el bundle ligero ni en el ZIP final de exportacion.

## Motivo

- `cycling-data/` contiene datos operativos re-descargables o regenerables.
- No es necesaria para que la app arranque o se reconstruya en otra maquina.
- Los entrenos se pueden volver a descargar.
- La formacion se puede volver a obtener desde su fuente original.
- Los informes y graficas pueden regenerarse.

## Que si se exporta

- `project/`
- `docs/`
- `scripts/`
- `project/backups/users-config_*` si existe backup ligero

## Que no se exporta

- `cycling-data/`
- imagenes de contenedor
- caches y artefactos temporales

## Regla operativa para el agente de exportacion

Antes de generar o entregar un bundle:

1. Verificar que la documentacion importante viva en `docs/`.
2. Verificar que `cycling-data/` no se copie a `deploy-bundle-lite/`.
3. Verificar que el ZIP final no contenga entradas `cycling-data/`.

Si cualquiera de esas condiciones falla, la exportacion se considera incorrecta y debe regenerarse.
