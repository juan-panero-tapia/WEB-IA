# Safe Podman Handoff

This bundle is meant to be deployed on another machine with a conservative flow: rebuild from source, keep persistent data intact, and avoid any restore or destructive maintenance step.

## Entry points

- Start at `docs/INDEX.md`.
- Use this note for the short operational flow.
- Use `docs/guia-definitiva.md` only if more context is needed.

## Required deployment flow

1. Extract the zip.
2. Open a terminal in the extracted root.
3. On Windows, if needed, start Podman:

```powershell
podman machine init
podman machine start
```

4. Preserve `project/.env` if it already exists.
5. If `project/.env` does not exist, create it from `project/.env.example`.
6. Review the required values in `project/.env` before deploying.
7. Run:

```powershell
.\scripts\script-maestro.ps1 -Engine podman -Action up -Source code
```

8. Verify:

```text
http://localhost:8080
http://localhost:8080/api/v1/health
```

## Hard rules

- Use Podman only.
- Do not use Docker.
- Do not use `podman compose` or `podman-compose` flows from older docs.
- Do not run `restore.sh`.
- Do not run `restore-users-config-backup.ps1`.
- Do not run seed commands.
- Do not use `-RemoveVolumes`.
- Do not run `purge-volumes`.
- Do not run `purge-all`.
- Do not delete, recreate, or overwrite `project/.env` if it already exists.
- Do not remove persistent volumes.
- If an action may damage persistent data, stop and report the risk before continuing.

## Notes

- The intended flow rebuilds images from `project/backend` and `project/frontend`.
- The master script already handles project image cleanup before rebuild to avoid tag conflicts.
- Keep `SECRET_KEY` aligned with the existing environment if encrypted stored credentials must remain readable.
