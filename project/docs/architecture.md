# System Architecture

## Overview

The Athletic Performance Platform is a modular monolith. All backend domains live in a single deployable unit but are organized as fully independent modules — each with its own routes, business logic, data layer, and tests. The frontend is a separate React SPA that communicates exclusively through the REST API.

## Component Diagram

```
                        ┌─────────────────────────────────────────┐
                        │              Docker Network              │
                        │                                          │
  Browser / Bot         │   ┌──────────┐     ┌─────────────────┐  │
  ──────────────► :80 ──┼──►│  Nginx   │────►│    Frontend     │  │
                        │   │ (proxy)  │     │  (React/Vite)   │  │
                        │   └──────────┘     └─────────────────┘  │
                        │        │                                  │
                        │        │ /api/*                          │
                        │        ▼                                  │
                        │   ┌──────────┐     ┌─────────────────┐  │
                        │   │ Backend  │────►│   PostgreSQL 16  │  │
                        │   │(FastAPI) │     └─────────────────┘  │
                        │   └──────────┘     ┌─────────────────┐  │
                        │        │      ────►│    Redis 7       │  │
                        │        │      │    └─────────────────┘  │
                        │   ┌────┴─────┐     ┌─────────────────┐  │
                        │   │  Celery  │────►│     MinIO        │  │
                        │   │(workers) │     │ (object storage) │  │
                        │   └──────────┘     └─────────────────┘  │
                        └─────────────────────────────────────────┘
```

## Request Flow

1. Browser sends a request to Nginx on port 80.
2. Nginx routes:
   - `/api/*` → FastAPI backend (port 8000 internally)
   - `/storage/*` → MinIO
   - everything else → React SPA (served by the frontend nginx container)
3. FastAPI authenticates the JWT, dispatches to the correct module router.
4. The module's service layer contains business logic and calls the repository layer for DB queries.
5. Heavy or scheduled jobs (Garmin sync) are dispatched to Celery via Redis. PDF generation happens synchronously inside the FastAPI request — fpdf2 + matplotlib are fast enough that no queue is needed.
6. Generated uploads (stress-test files) are stored in MinIO. PDF reports are streamed directly from memory and not persisted.

## Module Structure

Every backend module follows the same internal layout:

```
modules/<domain>/
├── models.py       # SQLAlchemy ORM models (owns the DB tables)
├── schemas.py      # Pydantic request/response shapes
├── repository.py   # All DB queries (no business logic here)
├── service.py      # Business logic (calls repository, no HTTP)
├── router.py       # FastAPI routes (calls service, no DB queries)
└── tests/
    ├── test_router.py
    └── test_service.py
```

**Dependency direction:** `router` → `service` → `repository`. Nothing crosses this chain. Shared utilities live in `app/shared/` and `app/core/`.

## Frontend Module Structure

The frontend mirrors the backend's module layout:

```
src/
├── modules/<domain>/
│   ├── components/   # Domain-specific UI components
│   ├── hooks/        # React Query hooks (useAthletes, useAthleteDetail, etc.)
│   ├── pages/        # Route-level page components
│   └── types.ts      # TypeScript types for this domain
├── modules/dashboard/
│   ├── widgets/           # All reusable dashboard widgets (one file per widget)
│   ├── widgetRegistry.tsx # Global widget catalogue (id → component + metadata)
│   ├── useDashboardConfig.ts # Per-user config persisted in localStorage
│   └── pages/DashboardPage.tsx
├── shared/
│   ├── api.ts         # Axios client with JWT injection and auto-refresh
│   ├── auth.store.ts  # Zustand: user session state
│   ├── components/    # Shared UI (ProtectedRoute, shadcn/ui primitives)
│   └── lib/utils.ts   # cn() and other utilities
└── layouts/
    └── AdminLayout.tsx   # single layout for all authenticated users (admin + athlete)
```

### Widget system

Every meaningful chart or UI element in a section must be implemented as a **widget** — a self-contained, data-fetching React component registered in `widgetRegistry.tsx`. Once registered, users can add, remove, and reorder it on their personal dashboard without any code change.

**Full documentation:** [`docs/frontend-widgets.md`](frontend-widgets.md)

**Rule:** any new visual element created in any section must follow the three-step widget pattern: create the component in `dashboard/widgets/`, register it in `widgetRegistry.tsx`, and use it from the section page.

## Data Flow — Authentication

```
Login form
  │ POST /api/v1/auth/login  {email, password}
  ▼
FastAPI auth router
  │ verify password (bcrypt)
  ▼
JWT service
  │ create access token (60 min) + refresh token (30 days)
  ▼
Response: {access_token, refresh_token}
  │
  ▼
Browser localStorage
  │ all subsequent requests: Authorization: Bearer <access_token>
  ▼
On 401: axios interceptor silently POSTs /auth/refresh
  │ if refresh fails → clear tokens, redirect to /login
```

## API Documentation

The complete API reference (all endpoints, request/response schemas, auth requirements, and error codes) lives in:

**[`docs/api-reference.md`](api-reference.md)**

That file is the **single source of truth** for the API. Swagger UI at `/api/docs` reflects the runtime, but `api-reference.md` is authoritative for design decisions, error semantics, and the data contract. Both must stay in sync.

## Technology Decisions

| Decision | Choice | Why |
|---|---|---|
| Backend type | Modular monolith | One service to deploy and debug at this scale. Microservices add overhead with no benefit. |
| Async runtime | asyncpg + asyncio | Non-blocking DB queries; Celery handles CPU-heavy work off the request cycle. |
| Task queue | Celery + Redis | Garmin sync and PDF generation are too slow for a request/response cycle. |
| Auth | Stateless JWT | No shared session store needed. Refresh token rotation gives enough security. |
| Frontend state | Zustand (auth) + TanStack Query (server data) | Zustand for global session state only; TanStack Query for all server-derived data with caching. |
| PDF | fpdf2 + matplotlib + numpy | On-demand server-side generation: fpdf2 lays out A4 pages, matplotlib renders charts as PNG embedded in the PDF. No HTML rendering pipeline, no external dependencies. PDFs are streamed to the browser and not stored — generated fresh on every download. |
| Object storage | MinIO | S3-compatible; runs locally in Docker, swapped for AWS S3 in prod with zero code change. Used for file uploads (stress-test CSVs, etc.). PDFs are not stored in MinIO — they are generated on-demand. |

## Environments

| Mode | Command | Differences |
|---|---|---|
| Development | `docker compose -f docker-compose.dev.yml up` | uvicorn --reload, Vite HMR, ports exposed, no Nginx |
| Production | `docker compose up -d` | gunicorn, built static assets, Nginx reverse proxy |

## Ports (development)

| Service | Port | Purpose |
|---|---|---|
| Frontend (Vite) | 3000 | React dev server with HMR |
| Backend (FastAPI) | 8000 | API + Swagger at `/api/docs` |
| PostgreSQL | 5432 | Direct DB access (pgAdmin, psql) |
| Redis | 6379 | Cache / broker inspection |
| MinIO | 9000 | S3-compatible API |
| MinIO Console | 9001 | Web UI for bucket management |
