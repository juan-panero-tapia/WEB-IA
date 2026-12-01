# Module: Auth

Handles user identity, authentication, and session management for all roles. Every other module depends on the user payload this module produces.

## Responsibilities

- Password-based login with bcrypt hashing
- Public athlete self-registration with a trial access window
- Stateless JWT session (access + refresh tokens)
- Role enforcement at the dependency layer (`deps.py`)
- Current user resolution (`GET /auth/me`)
- Self-service password change for authenticated users

## Data Model

### `users`

| Column | Type | Notes |
|---|---|---|
| `id` | integer PK | Auto-increment |
| `email` | varchar(255) | Unique, indexed |
| `hashed_password` | varchar(255) | bcrypt, never returned in responses |
| `role` | enum | `admin` \| `athlete` |
| `is_active` | boolean | Inactive users cannot log in |
| `access_expires_at` | timestamptz nullable | `null` = permanent access; future date = active trial; past date = expired trial |
| `created_at` | timestamptz | Set on insert |
| `updated_at` | timestamptz | Updated on every write |

Athletes can self-register from the public auth flow. The first admin still needs to be provisioned manually or restored from backup.

## API Endpoints

Base path: `/api/v1/auth`

### `POST /login`

Authenticates a user. Returns a short-lived access token and a long-lived refresh token.

**Request:**
```json
{ "email": "coach@example.com", "password": "secret" }
```

**Response `200`:**
```json
{
  "access_token": "<JWT>",
  "refresh_token": "<JWT>",
  "token_type": "bearer"
}
```

**Errors:**
- `401` — wrong email or password (identical message to prevent email enumeration)
- `403` — account is inactive

---

### `POST /refresh`

Issues a new token pair using a valid refresh token. Both tokens are rotated on every call.

**Request:**
```json
{ "refresh_token": "<JWT>" }
```

**Response `200`:** Same shape as `/login`.

**Errors:**
- `401` — expired, malformed, or non-refresh token
- `403` — account is outside its allowed access window

---

### `POST /register`

Creates a new athlete account and returns tokens immediately. New self-registered accounts receive a time-limited trial access window.

**Request:**
```json
{
  "email": "athlete@example.com",
  "password": "secret123",
  "confirm_password": "secret123",
  "first_name": "Ana",
  "last_name": "Garcia"
}
```

**Response `201`:** Same shape as `/login`.

**Errors:**
- `409` — email already exists
- `422` — validation error or passwords do not match

---

### `POST /logout`

Invalidates the session client-side. The server acknowledges but does not blocklist the token (stateless design). A Redis token blocklist can be added in a future sprint without changing this contract.

Requires: `Authorization: Bearer <access_token>`

**Response `200`:**
```json
{ "data": { "message": "Logged out" }, "meta": {}, "error": null }
```

---

### `GET /me`

Returns the authenticated user's profile.

Requires: `Authorization: Bearer <access_token>`

**Response `200`:**
```json
{
  "data": {
    "id": 1,
    "email": "coach@example.com",
    "role": "admin",
    "is_active": true,
    "access_expires_at": null
  },
  "meta": {},
  "error": null
}
```

**Errors:**
- `401` — missing/invalid token, or user was deleted after token was issued

---

### `POST /change-password`

Lets the authenticated user rotate their own password.

Requires: `Authorization: Bearer <access_token>`

**Request:**
```json
{
  "current_password": "old-secret",
  "new_password": "new-secret-123",
  "confirm_password": "new-secret-123"
}
```

**Response `200`:**
```json
{ "data": { "message": "Password updated" }, "meta": {}, "error": null }
```

**Errors:**
- `401` — missing/invalid token or wrong current password
- `422` — new password validation error or mismatch

---

## JWT Token Structure

### Access token payload

```json
{
  "sub": "1",
  "role": "admin",
  "type": "access",
  "exp": 1748000000
}
```

- Expires in `ACCESS_TOKEN_EXPIRE_MINUTES` (default 60 min).
- `sub` is the user's integer ID as a string (standard JWT convention).

### Refresh token payload

```json
{
  "sub": "1",
  "type": "refresh",
  "exp": 1750600000
}
```

- Expires in `REFRESH_TOKEN_EXPIRE_DAYS` (default 30 days).
- Does not carry `role` — the role is re-read from the database on refresh so that role changes take effect on the next token rotation.

---

## Role-Based Access Control

Protected routes use FastAPI dependencies defined in `app/core/deps.py`:

| Dependency | What it does |
|---|---|
| `CurrentUser` | Validates access token; injects the decoded payload dict |
| `AdminUser` | `CurrentUser` + asserts `role == "admin"`; raises `403` otherwise |
| `DB` | Injects an async SQLAlchemy session |

Usage in any router:
```python
from app.core.deps import CurrentUser, AdminUser, DB

@router.get("/admin-only")
async def admin_route(user: AdminUser, db: DB):
    ...

@router.get("/any-user")
async def any_route(user: CurrentUser, db: DB):
    ...
```

---

## File Layout

```
app/modules/auth/
├── models.py       # User ORM model + UserRole enum
├── schemas.py      # LoginRequest, RegisterRequest, TokenResponse, UserOut
├── repository.py   # lookups, register_user(), update_password()
├── service.py      # login(), register(), refresh(), change_password()
└── router.py       # /login, /register, /refresh, /logout, /me, /change-password

app/core/
├── auth.py         # JWT encode/decode, bcrypt hash/verify
└── deps.py         # FastAPI dependency aliases (CurrentUser, AdminUser, DB)
```

---

## Frontend Integration

The frontend auth layer lives in `src/shared/`:

| File | Role |
|---|---|
| `api.ts` | Axios instance with token injection interceptor and silent refresh on 401 |
| `auth.store.ts` | Zustand store: `login()`, `logout()`, `fetchMe()`, current user state |
| `modules/athletes/pages/LoginPage.tsx` | Shared login/register screen for public access |
| `components/ProtectedRoute.tsx` | Wraps protected routes; redirects to `/login` if not authenticated |

Token storage: `localStorage` (`access_token`, `refresh_token`). On every request, `api.ts` reads and injects the access token. On 401, it automatically retries with the refresh token before redirecting to login.

---

## Security Notes

- Passwords are never stored or logged. Only the bcrypt hash is persisted.
- Email/password errors return the same `401` message regardless of which is wrong (prevents enumeration).
- The `SECRET_KEY` must be set to a long random string in production. The `.env.example` value must never be used in production.
- Token signing uses HS256. Upgrade to RS256 if the API ever needs to be verified by third parties.
- Logout is client-side only. If a token must be invalidated immediately (e.g., security incident), add a Redis blocklist in `core/auth.py` — the interceptor in `api.ts` will automatically trigger the logout flow when the next request returns 401.
