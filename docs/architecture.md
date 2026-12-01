# System Architecture

## Overview

The Athletic Performance Platform is a modular monolith. The backend is one deployable FastAPI service split into independent domain modules, and the frontend is a separate React SPA that talks to the backend over the REST API.

## Component Diagram

```text
Browser / Bot -> Nginx -> Frontend
                 |
                 +-> FastAPI backend -> PostgreSQL
                                   -> Redis
                                   -> MinIO
                                   -> Celery workers
```

All services run inside the same Podman-managed container stack. Only the web entrypoint is exposed to the host.

## Request Flow

1. Browser sends a request to Nginx on port 80.
2. Nginx routes `/api/*` to FastAPI, `/storage/*` to MinIO, and the rest to the React SPA.
3. FastAPI authenticates the JWT and dispatches to the matching module router.
4. Service logic calls repository code for database access.
5. Heavy or scheduled jobs use Celery via Redis.
6. Uploaded files are stored in MinIO; PDFs are generated on demand and streamed back to the client.

## Module Structure

```text
modules/<domain>/
- models.py
- schemas.py
- repository.py
- service.py
- router.py
- tests/
```

Dependency direction: `router` -> `service` -> `repository`. Shared utilities live in `app/shared/` and `app/core/`.

## Frontend Structure

```text
src/
- modules/<domain>/
- modules/dashboard/
- shared/
- layouts/
```

Widgets are the standard pattern for reusable visual elements. New charts or dashboard blocks should be implemented as widgets and registered centrally in `widgetRegistry.tsx`.

## Technology Decisions

- Backend: FastAPI + SQLAlchemy + asyncpg
- Frontend: React + Vite + TanStack Query + Zustand
- Task queue: Celery + Redis
- Object storage: MinIO
- Reports: fpdf2 + matplotlib + numpy

## Environments

| Mode | Command | Differences |
|---|---|---|
| Development | `cd project && podman-compose up` | uvicorn reload, Vite HMR, ports exposed, no Nginx |
| Production | `cd project && podman-compose up -d` | gunicorn, built static assets, Nginx reverse proxy |

## Ports (development)

| Service | Port | Purpose |
|---|---|---|
| Frontend (Vite) | 3000 | React dev server with HMR |
| Backend (FastAPI) | 8000 | API + Swagger at `/api/docs` |
| PostgreSQL | 5432 | Direct DB access |
| Redis | 6379 | Cache and broker inspection |
| MinIO | 9000 | S3-compatible API |
| MinIO Console | 9001 | Web UI for bucket management |
