# Guia de migracion - bundle ligero

Este flujo crea una copia pequena para mover la app a otro equipo usando codigo fuente, sin exportar imagenes y sin borrar volumenes.

## Que incluye

- `project/` para reconstruir con `-Source code`
- `docs/`
- `scripts/`
- backup ligero de usuarios y configuracion en `project/backups/users-config_*`

## En el equipo origen

1. Generar backup ligero de usuarios y configuracion:

```powershell
.\scripts\export-users-config-backup.ps1 -Engine podman
```

2. Crear bundle ligero zip:

```powershell
.\scripts\package-deploy-bundle-lite.ps1
```

Si quieres forzar un backup concreto dentro del bundle:

```powershell
.\scripts\package-deploy-bundle-lite.ps1 -UsersConfigBackup users-config_YYYYMMDD-HHMMSS
```

## En el equipo destino

1. Descomprimir el zip.
2. Crear `project/.env` a partir de `project/.env.example`.
3. Si quieres conservar credenciales cifradas de integraciones, usa la misma `SECRET_KEY` del backup.
4. Desplegar desde codigo fuente:

```powershell
.\scripts\script-maestro.ps1 -Engine podman -Action up -Source code
```

Este flujo recompila desde cero y limpia conflictos de tags de imagen del proyecto antes del build.

5. Restaurar usuarios y configuracion:

```powershell
.\scripts\restore-users-config-backup.ps1 -Engine podman -BackupName users-config_YYYYMMDD-HHMMSS
```

## Notas importantes

- No uses `-RemoveVolumes`.
- El restore ligero no borra datos de dominio existentes; si detecta entrenos o wellness, aborta salvo que pases `-Force`.
- Si `SECRET_KEY` no coincide, podras iniciar sesion con los usuarios restaurados, pero las credenciales guardadas de Garmin/Intervals no se podran descifrar.

