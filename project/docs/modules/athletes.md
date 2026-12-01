# Module: Athletes

Manages athlete accounts — creation, profile data, activation, and feature permissions.

> **Diseño de roles:** Los usuarios `admin` son también atletas. Tienen su propio `AthleteProfile` y `UserPermission`, pueden usar `GET /athletes/me` y todas las vistas de atleta. La lista de gestión (`GET /athletes`) solo devuelve `role=athlete`; los admins quedan excluidos de esa vista y sus cuentas no pueden ser eliminadas, desactivadas ni restablecidas a través de los endpoints de gestión de atletas.

---

## Models

### `AthleteProfile`

One athlete profile per `User` (1:1 relationship). Stores personal data.

| Column | Type | Notes |
|---|---|---|
| `id` | integer | PK |
| `user_id` | integer | FK → `users.id` (CASCADE), unique |
| `first_name` | varchar(100) | Required |
| `last_name` | varchar(100) | Required |
| `birth_date` | date | Optional |
| `phone` | varchar(50) | Optional |
| `bio` | text | Optional |
| `created_at` | timestamptz | Auto |
| `updated_at` | timestamptz | Auto |

### `UserPermission`

Feature flags per user. One record per athlete **and per admin**, stored as JSONB.

| Column | Type | Notes |
|---|---|---|
| `id` | integer | PK |
| `user_id` | integer | FK → `users.id` (CASCADE), unique |
| `features` | jsonb | `{ "academy": true, "training": false, … }` |
| `created_at` | timestamptz | Auto |
| `updated_at` | timestamptz | Auto |

**Default features in dev seed:** `{"academy": true, "training": false, "reports": false}`

---

## API Endpoints

All routes are under `/api/v1/athletes`.

| Method | Path | Role | Description |
|---|---|---|---|
| `GET` | `/athletes` | Admin | List athletes with `role=athlete` (admins excluidos), paginado y buscable |
| `POST` | `/athletes` | Admin | Create athlete (User + AthleteProfile + UserPermission) |
| `GET` | `/athletes/me` | Any | Own profile — funciona para cualquier rol |
| `GET` | `/athletes/{user_id}` | Admin | Get athlete by user ID |
| `PATCH` | `/athletes/{user_id}` | Admin | Update profile fields |
| `POST` | `/athletes/{user_id}/deactivate` | Admin | Set `users.is_active = false` — solo `role=athlete` |
| `POST` | `/athletes/{user_id}/activate` | Admin | Set `users.is_active = true` — solo `role=athlete` |
| `DELETE` | `/athletes/{user_id}` | Admin | Permanent delete — solo `role=athlete` |
| `POST` | `/athletes/{user_id}/reset-password` | Admin | Reset password sin contraseña actual — solo `role=athlete` |
| `GET` | `/athletes/{user_id}/permissions` | Admin | Get feature flags |
| `PATCH` | `/athletes/{user_id}/permissions` | Admin | Replace feature flags |

---

### `GET /athletes`

```
?search=carlos     — ilike filter on first_name, last_name, email
?page=1
?per_page=20       — max 100
```

Response:
```json
{
  "data": [
    {
      "user_id": 10,
      "email": "prueba1@example.com",
      "is_active": true,
      "first_name": "Carlos",
      "last_name": "Prueba",
      "birth_date": "1990-06-15",
      "phone": "+34 612 345 678",
      "bio": "…",
      "created_at": "2026-05-16T20:18:31+00:00"
    }
  ],
  "meta": { "total": 5, "page": 1, "per_page": 20 },
  "error": null
}
```

### `POST /athletes`

```json
{
  "email": "new@example.com",
  "password": "Secure1234!",
  "first_name": "Jane",
  "last_name": "Doe",
  "birth_date": "1992-04-01",   // optional
  "phone": "+34 600 000 000"    // optional
}
```

Creates: `User` (role=athlete) + `AthleteProfile` + `UserPermission` (empty features) in a single transaction.

Returns `201` with `AthleteOut`.

Errors:
- `409` — email already registered

### `GET /athletes/me`

Returns the authenticated user's own `AthleteOut`. Funciona para cualquier rol — tanto atletas como admins tienen `AthleteProfile`.

### `PATCH /athletes/{user_id}`

All fields optional. Only updates provided keys (`exclude_unset=True`).

```json
{
  "first_name": "Carlos",
  "last_name": "Updated",
  "birth_date": "1990-06-15",
  "phone": null,
  "bio": "Updated bio."
}
```

### `PATCH /athletes/{user_id}/permissions`

Replaces the entire `features` map.

```json
{ "features": { "academy": true, "training": true, "reports": false } }
```

---

## Route File Layout

```
backend/app/modules/athletes/
├── models.py       — AthleteProfile, UserPermission
├── schemas.py      — AthleteCreate, AthleteUpdate, AthleteOut, UserPermissionOut/Update
├── repository.py   — DB queries (list, get, create, update, set_active, permissions)
├── service.py      — Business logic + HTTP exceptions
└── router.py       — FastAPI routes with RBAC dependencies
```

---

## Frontend

```
frontend/src/modules/athletes/
├── types.ts                        — AthleteProfile, UserPermission, request body types
├── hooks/useAthletes.ts            — TanStack Query hooks for all endpoints
└── pages/
    ├── AthletesPage.tsx            — Admin: searchable table; athlete name links to /overview, Edit button links to form, activate/deactivate actions
    ├── AthleteFormPage.tsx         — Admin: create form (/athletes/new) and edit form (/athletes/:userId)
    ├── AdminAthleteDashboardPage.tsx — Admin: tabbed overview of a single athlete (Entrenamiento · Estado de forma · Sueño · Seguimiento). Accessible from /athletes/:userId/overview
    └── MyProfilePage.tsx           — Athlete: read-only view of own profile
```

### `AdminAthleteDashboardPage`

Página en `/athletes/:userId/overview`. Acceso desde el nombre del atleta en la tabla de gestión. Requiere rol `admin` (redirige a `/dashboard` en caso contrario).

**Cabecera:** nombre completo, email, badge de estado activo/inactivo, botones "Integraciones" (`/athletes/:userId/integrations`) y "Editar perfil" (`/athletes/:userId`).

**Pestañas:**

| Pestaña | Contenido |
|---|---|
| Entrenamiento | Renderiza `<TrainingPage userId={uid} />` — lista de actividades, filtros, detalle |
| Estado de forma | Tarjetas CTL/ATL/TSB/HRV/FC reposo + PMC LineChart con presets + gráfica TSB BarChart |
| Sueño | Tarjetas duración/profundo/REM/puntuación + ComposedChart barras apiladas + línea de score |
| Seguimiento | Tarjetas peso/IMC/TSS semanal + gráfica peso con media móvil 7d + tabla de encuestas, comentarios de entrenamiento y factores de rendimiento |
| Pruebas de esfuerzo | Lista de pruebas del atleta; al pulsar "Ver" → detalle inline con gráfica de serie temporal, valores objetivo, tabla de estadísticas (mín/máx/media/último) y botón "Volver a la lista" |

Usa los hooks admin de cada módulo: `useAthleteFormSummary`, `useAthleteFormTimeline`, `useAthletePowerCurve`, `useAthleteSleepSummary`, `useAthleteSleepTimeline`, `useAthleteWeight`, `useAthleteWellness`, `useAthleteTrainingComments`, `useAthletePerformanceFactors`, `useAthleteStressTests`, `useAthleteStressTestDetail`.

---

## Seed Data (dev only)

**Admins (también tienen perfil):**

| Email | Name | Password |
|---|---|---|
| `admin@example.com` | Admin Principal | `Admin1234!` |
| `admin2@example.com` | Admin Secundario | `Admin1234!` |

**Athletes:**

| Email | Name | Data |
|---|---|---|
| `prueba1@example.com` | Carlos Prueba | Full profile (birth date, phone, bio) |
| `prueba2@example.com` | Ana García | Partial (birth date, phone) |
| `prueba3@example.com` | Marcos López | Empty profile |
| `prueba4@example.com` | Laura Martín | Partial (birth date only) |
| `prueba5@example.com` | Diego Sánchez | Empty profile |

Default permissions for all dev users (admins and athletes): `{"academy": true, "training": false, "reports": false}`

---

## Future Sprints

- **Sprint 3+** — add `AthleteProfile` to the `wipe_dev.py` order before `integration_credentials`
- **Sprint 5+** — add height, weight, FTP, VO2max fields to `AthleteProfile` (or new `AnthropometricEntry` table for historical tracking)
- **Sprint 14** — `UserPermission.features["academy"]` gates Academy content access per athlete
