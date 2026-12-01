# API Reference — Athletic Performance Platform

> **Este documento es la fuente única de verdad de la API.**
> Cualquier endpoint que se añada, modifique o elimine en el backend **debe reflejarse aquí antes de cerrar el PR**.
> Si un endpoint existe en el código pero no en este documento, está huérfano.
> Si aparece aquí pero no en el código, está obsoleto.
> Ambas situaciones son errores.

**Cómo mantener este documento:**
- Al añadir un endpoint → añade su sección completa aquí (método, ruta, auth, body, respuesta, errores).
- Al modificar un campo de request/response → actualiza la tabla de campos y el ejemplo JSON.
- Al eliminar un endpoint → elimina su sección y verifica que ninguna otra sección lo referencia.
- Al añadir un módulo nuevo → crea una sección `## Módulo: <Nombre>` con su prefijo de ruta.
- Este archivo vive en `docs/api-reference.md` en la raiz del repositorio. No dupliques documentación de endpoints en otros archivos.

---

## Índice

1. [Convenciones globales](#1-convenciones-globales)
   - [URL base](#url-base)
   - [Autenticación](#autenticación)
   - [Envelope de respuesta](#envelope-de-respuesta)
   - [Paginación](#paginación)
   - [Errores](#errores)
2. [Health](#2-health)
3. [Auth](#3-auth)
   - [POST /auth/login](#post-authlogin)
   - [POST /auth/refresh](#post-authrefresh)
   - [POST /auth/logout](#post-authlogout)
   - [GET /auth/me](#get-authme)
   - [POST /auth/change-password](#post-authchange-password)
   - [POST /auth/register](#post-authregister)
4. [Athletes](#4-athletes)
   - [GET /athletes](#get-athletes)
   - [POST /athletes](#post-athletes)
   - [GET /athletes/me](#get-athletesme)
   - [GET /athletes/{user\_id}](#get-athletesuser_id)
   - [PATCH /athletes/{user\_id}](#patch-athletesuser_id)
   - [POST /athletes/{user\_id}/deactivate](#post-athletesuser_iddeactivate)
   - [POST /athletes/{user\_id}/activate](#post-athletesuser_idactivate)
   - [GET /athletes/{user\_id}/permissions](#get-athletesuser_idpermissions)
   - [PATCH /athletes/{user\_id}/permissions](#patch-athletesuser_idpermissions)
   - [DELETE /athletes/{user\_id}](#delete-athletesuser_id)
   - [POST /athletes/{user\_id}/reset-password](#post-athletesuser_idreset-password)
   - [POST /athletes/{user\_id}/approve](#post-athletesuser_idapprove)
  - [Coaches](#4b-coaches)
5. [Integrations](#5-integrations)
   - [GET /integrations/credentials](#get-integrationscredentials)
5b. Integrations (cont.)
   - [PUT /integrations/credentials/garmin](#put-integrationscredentialsgarmin)
   - [POST /integrations/credentials/garmin/verify](#post-integrationscredentialsgarminverify)
   - [PUT /integrations/credentials/intervals\_icu](#put-integrationscredentialsintervals_icu)
   - [POST /integrations/credentials/intervals\_icu/verify](#post-integrationscredentialsintervals_icuverify)
   - [DELETE /integrations/credentials/{service\_name}](#delete-integrationscredentialsservice_name)
   - [GET /integrations/sync-config](#get-integrationssync-config)
   - [POST /integrations/sync](#post-integrationssync)
   - [GET /integrations/sync-jobs](#get-integrationssync-jobs)
   - [GET /integrations/sync-jobs/{job\_id}](#get-integrationssync-jobsjob_id)
   - [POST /integrations/sync-jobs/{job\_id}/cancel](#post-integrationssync-jobsjob_idcancel)
   - [GET /integrations/activities](#get-integrationsactivities)
   - [GET /integrations/activities/{activity\_id}](#get-integrationsactivitiesactivity_id)
   - [GET /integrations/activities/{activity\_id}/stream](#get-integrationsactivitiesactivity_idstream)
   - [GET /integrations/training-summary](#get-integrationstraining-summary)
   - [POST /integrations/sync-all](#post-integrationssync-all)
   - [GET /integrations/{user\_id}/credentials](#get-integrationsuser_idcredentials)
   - [PUT /integrations/{user\_id}/credentials/garmin](#put-integrationsuser_idcredentialsgarmin)
   - [POST /integrations/{user\_id}/credentials/garmin/verify](#post-integrationsuser_idcredentialsgarminverify)
   - [PUT /integrations/{user\_id}/credentials/intervals\_icu](#put-integrationsuser_idcredentialsintervals_icu)
   - [POST /integrations/{user\_id}/credentials/intervals\_icu/verify](#post-integrationsuser_idcredentialsintervals_icuverify)
   - [DELETE /integrations/{user\_id}/credentials/{service\_name}](#delete-integrationsuser_idcredentialsservice_name)
   - [GET /integrations/{user\_id}/sync-config](#get-integrationsuser_idsync-config)
   - [PATCH /integrations/{user\_id}/sync-config](#patch-integrationsuser_idsync-config)
   - [POST /integrations/{user\_id}/sync](#post-integrationsuser_idsync)
   - [GET /integrations/{user\_id}/sync-jobs](#get-integrationsuser_idsync-jobs)
   - [POST /integrations/{user\_id}/sync-jobs/{job\_id}/cancel](#post-integrationsuser_idsync-jobsjob_idcancel)
   - [GET /integrations/{user\_id}/activities](#get-integrationsuser_idactivities)
   - [GET /integrations/{user\_id}/activities/{activity\_id}](#get-integrationsuser_idactivitiesactivity_id)
   - [GET /integrations/{user\_id}/activities/{activity\_id}/stream](#get-integrationsuser_idactivitiesactivity_idstream)
   - [GET /integrations/{user\_id}/training-summary](#get-integrationsuser_idtraining-summary)
6. [Wellness](#6-wellness)
   - [GET /wellness/config](#get-wellnessconfig)
   - [PUT /wellness/config](#put-wellnessconfig)
   - [GET /wellness/my-config](#get-wellnessmy-config)
   - [PUT /wellness/my-config](#put-wellnessmy-config)
   - [DELETE /wellness/my-config](#delete-wellnessmy-config)
   - [GET /wellness/weight](#get-wellnessweight)
   - [POST /wellness/weight](#post-wellnessweight)
   - [DELETE /wellness/weight/{date}](#delete-wellnessweightdate)
   - [GET /wellness/entries/today](#get-wellnessentriestoday)
   - [GET /wellness/entries](#get-wellnessentries)
   - [POST /wellness/entries](#post-wellnessentries)
   - [DELETE /wellness/entries/{date}](#delete-wellnessentriesdate)
   - [GET /wellness/training-comments](#get-wellnesstraining-comments)
   - [POST /wellness/training-comments](#post-wellnesstraining-comments)
   - [DELETE /wellness/training-comments/{id}](#delete-wellnesstraining-commentsid)
   - [GET /wellness/performance-factors](#get-wellnessperformance-factors)
   - [POST /wellness/performance-factors](#post-wellnessperformance-factors)
   - [DELETE /wellness/performance-factors/{id}](#delete-wellnessperformance-factorsid)
   - [GET /wellness/{user\_id}/weight](#get-wellnessuser_idweight)
   - [GET /wellness/{user\_id}/entries](#get-wellnessuser_identries)
   - [GET /wellness/{user\_id}/training-comments](#get-wellnessuser_idtraining-comments)
   - [GET /wellness/{user\_id}/performance-factors](#get-wellnessuser_idperformance-factors)
7. [Academy](#7-academy)
   - [GET /academy/categories](#get-academycategories)
   - [POST /academy/categories](#post-academycategories)
   - [PUT /academy/categories/{id}](#put-academycategoriesid)
   - [DELETE /academy/categories/{id}](#delete-academycategoriesid)
   - [GET /academy/articles](#get-academyarticles)
   - [GET /academy/articles/{id}](#get-academyarticlesid)
   - [POST /academy/articles](#post-academyarticles)
   - [PUT /academy/articles/{id}](#put-academyarticlesid)
   - [POST /academy/articles/{id}/publish](#post-academyarticlesidpublish)
   - [POST /academy/articles/{id}/unpublish](#post-academyarticlesidunpublish)
   - [DELETE /academy/articles/{id}](#delete-academyarticlesid)
8. [Form](#8-form)
   - [GET /form/summary](#get-formsummary)
   - [GET /form/timeline](#get-formtimeline)
   - [GET /form/power-curve](#get-formpower-curve)
   - [GET /form/{user\_id}/summary](#get-formuser_idsummary)
   - [GET /form/{user\_id}/timeline](#get-formuser_idtimeline)
   - [GET /form/{user\_id}/power-curve](#get-formuser_idpower-curve)
9. [Sleep](#9-sleep)
   - [GET /sleep/summary](#get-sleepsummary)
   - [GET /sleep/timeline](#get-sleeptimeline)
   - [GET /sleep/{user\_id}/summary](#get-sleepuser_idsummary)
   - [GET /sleep/{user\_id}/timeline](#get-sleepuser_idtimeline)
10. [Stress Tests](#10-stress-tests)
   - [GET /stress-tests](#get-stress-tests)
   - [POST /stress-tests/upload](#post-stress-testsupload)
   - [GET /stress-tests/{test\_id}](#get-stress-teststest_id)
   - [PATCH /stress-tests/{test\_id}](#patch-stress-teststest_id)
   - [DELETE /stress-tests/{test\_id}](#delete-stress-teststest_id)
   - [GET /stress-tests/athlete/{user\_id}](#get-stress-testsathleteuser_id)
   - [GET /stress-tests/athlete/{user\_id}/{test\_id}](#get-stress-testsathleteuser_idtest_id)
11. [Reports](#11-reports)
    - [Endpoints propios (PDF)](#endpoints-propios-cualquier-rol-autenticado)
    - [Endpoints admin (PDF)](#endpoints-admin-role--admin)
    - [GET /reports/history](#get-reportshistory)
    - [GET /reports/history/{user\_id}](#get-reportshistoryuser_id)

---

## 1. Convenciones globales

### URL base

```
http://localhost:8000/api/v1   ← desarrollo
https://tudominio.com/api/v1   ← producción
```

Docs interactivos (Swagger UI): `/api/docs`
Spec OpenAPI (JSON): `/api/openapi.json`

---

### Autenticación

Todos los endpoints protegidos requieren el header:

```
Authorization: Bearer <access_token>
```

El `access_token` se obtiene en `POST /auth/login` o `POST /auth/refresh`.

**Vida útil de los tokens:**

| Token | Duración | Renovación |
|---|---|---|
| `access_token` | 60 min | `POST /auth/refresh` |
| `refresh_token` | 30 días | Se rota automáticamente en cada refresh |

**Roles disponibles:**

| Rol | Acceso |
|---|---|
| `admin` | Usuario con rol mejorado: tiene su propio `AthleteProfile` y puede usar la plataforma como atleta (ver su perfil, entrenamientos, etc.) **y además** gestionar otros atletas, crear cuentas y configurar permisos |
| `athlete` | Acceso propio: ver su perfil y los datos que el admin haya habilitado |

> **Diseño de roles:** Los admins son atletas con privilegios adicionales, no cuentas de gestión pura. Todo admin tiene un `AthleteProfile` y puede usar `GET /athletes/me`, `POST /auth/change-password` y cualquier endpoint de rol `athlete`. El rol `coach` es de solo lectura sobre los atletas asignados por un admin (ver sección 4b) y no puede ejecutar endpoints de escritura de atleta. Las operaciones de gestión de cuentas (`/athletes/{id}/deactivate`, `/delete`, `/reset-password`) están protegidas para que no puedan aplicarse sobre otros admins.

---

### Envelope de respuesta

Todos los endpoints devuelven un envelope con la misma forma:

```json
{
  "data": <payload>,
  "meta": {},
  "error": null
}
```

En endpoints de lista paginada, `meta` incluye:

```json
{
  "data": [ … ],
  "meta": {
    "total": 42,
    "page": 1,
    "per_page": 20
  },
  "error": null
}
```

`data` puede ser un objeto, un array, o un valor primitivo según el endpoint.

---

### Paginación

Los endpoints de lista aceptan los query params:

| Param | Tipo | Default | Límite | Descripción |
|---|---|---|---|---|
| `page` | int | `1` | ≥ 1 | Número de página |
| `per_page` | int | `20` | 1 – 100 | Resultados por página |

La respuesta incluye `meta.total` con el total de registros sin paginar.

---

### Errores

FastAPI devuelve errores con el formato estándar:

```json
{ "detail": "Mensaje descriptivo del error" }
```

Para errores de validación (422), `detail` es un array:

```json
{
  "detail": [
    {
      "loc": ["body", "email"],
      "msg": "value is not a valid email address",
      "type": "value_error.email"
    }
  ]
}
```

**Códigos de estado usados en esta API:**

| Código | Significado |
|---|---|
| `200` | OK |
| `201` | Created |
| `400` | Bad request (negocio: datos incorrectos) |
| `401` | Unauthorized (token ausente, inválido o expirado) |
| `403` | Forbidden (autenticado pero sin el rol necesario) |
| `404` | Not found |
| `409` | Conflict (duplicado: email ya registrado, etc.) |
| `422` | Unprocessable entity (validación Pydantic fallida) |
| `500` | Internal server error |

---

## 2. Health

### GET /api/v1/health

Comprueba que el servidor está en pie. No requiere autenticación.

**Auth:** ninguna

**Response `200`:**
```json
{ "status": "ok" }
```

---

## 3. Auth

Prefijo: `/api/v1/auth`

---

### POST /auth/login

Autentica con email y contraseña. Devuelve un par de tokens.

**Auth:** ninguna

**Request body:**

| Campo | Tipo | Requerido | Descripción |
|---|---|---|---|
| `email` | string (email) | ✓ | Email del usuario |
| `password` | string | ✓ | Contraseña en texto plano |

```json
{
  "email": "admin@example.com",
  "password": "Admin1234!"
}
```

**Response `200`:**

```json
{
  "access_token": "eyJhbGci…",
  "refresh_token": "eyJhbGci…",
  "token_type": "bearer"
}
```

**Nota:** Esta respuesta NO sigue el envelope estándar — es un objeto plano para compatibilidad con clientes OAuth.

**Errores:**

| Código | Condición |
|---|---|
| `401` | Email no existe o contraseña incorrecta |
| `403` | Cuenta desactivada (`is_active = false`) |
| `403` | Periodo de prueba expirado (`access_expires_at` en el pasado) — el admin debe aprobar el acceso |
| `422` | Email con formato inválido |

---

### POST /auth/refresh

Rota el refresh token y devuelve un nuevo par de tokens.
El refresh token usado queda lógicamente invalidado (el cliente debe guardar el nuevo).

**Auth:** ninguna (el refresh token es la credencial)

**Request body:**

| Campo | Tipo | Requerido | Descripción |
|---|---|---|---|
| `refresh_token` | string | ✓ | Refresh token vigente |

```json
{
  "refresh_token": "eyJhbGci…"
}
```

**Response `200`:** igual que `POST /auth/login`.

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token inválido, malformado o expirado |
| `401` | Usuario no encontrado o desactivado |
| `403` | Periodo de prueba expirado — el admin debe aprobar el acceso |

---

### POST /auth/logout

Notifica al servidor que el cliente descarta sus tokens.
La implementación actual es stateless: no invalida el token en servidor.
> **Nota de implementación:** un sprint futuro puede añadir una blocklist en Redis si se necesita invalidación real.

**Auth:** `Bearer <access_token>`

**Request body:** ninguno

**Response `200`:**

```json
{
  "data": { "message": "Logged out" },
  "meta": {},
  "error": null
}
```

---

### GET /auth/me

Devuelve los datos del usuario autenticado actualmente.

**Auth:** `Bearer <access_token>` — cualquier rol

**Response `200`:**

```json
{
  "data": {
    "id": 1,
    "email": "admin@example.com",
    "role": "admin",
    "is_active": true
  },
  "meta": {},
  "error": null
}
```

**Campos de `data`:**

| Campo | Tipo | Descripción |
|---|---|---|
| `id` | int | ID del usuario |
| `email` | string | Email |
| `role` | `"admin"` \| `"athlete"` | Rol en el sistema |
| `is_active` | bool | Si la cuenta está activa |
| `access_expires_at` | string (ISO 8601) \| null | Fecha de expiración del acceso. `null` = acceso permanente; fecha futura = prueba activa; fecha pasada = prueba expirada |

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token inválido o expirado |
| `401` | Usuario eliminado después de emitir el token |

---

### POST /auth/change-password

Permite al usuario autenticado cambiar su propia contraseña. Requiere la contraseña actual como verificación de identidad.

**Auth:** `Bearer <access_token>` — cualquier rol

**Request body:**

| Campo | Tipo | Requerido | Descripción |
|---|---|---|---|
| `current_password` | string | ✓ | Contraseña actual del usuario |
| `new_password` | string | ✓ | Nueva contraseña — mínimo 8 caracteres |
| `confirm_password` | string | ✓ | Debe coincidir exactamente con `new_password` |

```json
{
  "current_password": "ContraseñaActual1!",
  "new_password": "NuevaContraseña1!",
  "confirm_password": "NuevaContraseña1!"
}
```

**Response `200`:**

```json
{
  "data": { "message": "Password updated" },
  "meta": {},
  "error": null
}
```

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |
| `401` | `current_password` no coincide con la almacenada |
| `422` | `new_password` y `confirm_password` no coinciden, o longitud < 8 |

---

### POST /auth/register

Auto-registro público. Crea una cuenta de atleta y devuelve tokens de acceso inmediatamente (auto-login). La cuenta recibe **5 días de prueba** (`access_expires_at = ahora + 5 días`); transcurrido ese plazo, el login y el refresh devuelven `403` hasta que un admin apruebe el acceso.

**Auth:** ninguna

**Request body:**

| Campo | Tipo | Requerido | Descripción |
|---|---|---|---|
| `email` | string (email) | ✓ | Email de acceso — debe ser único |
| `password` | string | ✓ | Contraseña — mínimo 8 caracteres |
| `confirm_password` | string | ✓ | Debe coincidir exactamente con `password` |
| `first_name` | string | ✓ | Nombre |
| `last_name` | string | ✓ | Apellido |

```json
{
  "email": "nuevo@example.com",
  "password": "MiClave1234",
  "confirm_password": "MiClave1234",
  "first_name": "María",
  "last_name": "Torres"
}
```

**Response `201`:**

```json
{
  "access_token": "eyJhbGci…",
  "refresh_token": "eyJhbGci…",
  "token_type": "bearer"
}
```

**Nota:** La respuesta NO sigue el envelope estándar — igual que `POST /auth/login`.

**Errores:**

| Código | Condición |
|---|---|
| `409` | Email ya registrado en la base de datos |
| `422` | `password` y `confirm_password` no coinciden, longitud < 8, o email inválido |

---

## 4. Athletes

Prefijo: `/api/v1/athletes`

Gestión de atletas: cuentas, perfiles personales y feature flags por usuario.

**Nota de ruta:** `GET /athletes/me` está declarado antes de `GET /athletes/{user_id}` para evitar conflictos. Al añadir nuevas rutas con segmento fijo (ej. `/athletes/export`) declararlas antes de `/{user_id}`.

---

### GET /athletes

Lista todos los atletas con paginación y búsqueda opcional.

> Solo devuelve usuarios con `role=athlete`. Los admins, aunque tengan `AthleteProfile`, nunca aparecen en esta lista.

**Auth:** `Bearer <access_token>` — rol `admin`

**Query params:**

| Param | Tipo | Default | Descripción |
|---|---|---|---|
| `search` | string | — | Filtro ilike sobre `first_name`, `last_name` y `email` |
| `page` | int | `1` | Página |
| `per_page` | int | `20` | Resultados por página (máx. 100) |

**Response `200`:**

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
      "bio": "Ciclista amateur con 5 años de experiencia.",
      "created_at": "2026-05-16T20:18:31+00:00"
    }
  ],
  "meta": { "total": 5, "page": 1, "per_page": 20 },
  "error": null
}
```

**Campos de cada ítem:**

| Campo | Tipo | Descripción |
|---|---|---|
| `user_id` | int | ID del usuario (usar como identificador en otras rutas) |
| `email` | string | Email de acceso |
| `is_active` | bool | Estado de la cuenta |
| `first_name` | string | Nombre |
| `last_name` | string | Apellido |
| `birth_date` | string (ISO date) \| null | Fecha de nacimiento |
| `phone` | string \| null | Teléfono |
| `bio` | string \| null | Biografía |
| `created_at` | string (ISO 8601) | Fecha de creación del perfil |
| `access_expires_at` | string (ISO 8601) \| null | Expiración del acceso de prueba. `null` = acceso permanente |
| `is_trial` | bool | `true` si `access_expires_at` no es `null` (usuario en periodo de prueba o expirado) |

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |
| `403` | Rol no es `admin` |

---

### POST /athletes

Crea un atleta nuevo. En una sola transacción crea: `User` (rol athlete) + `AthleteProfile` + `UserPermission` (features vacías).

**Auth:** `Bearer <access_token>` — rol `admin`

**Request body:**

| Campo | Tipo | Requerido | Descripción |
|---|---|---|---|
| `email` | string (email) | ✓ | Email de acceso — debe ser único |
| `password` | string | ✓ | Contraseña — mínimo 8 caracteres |
| `first_name` | string | ✓ | Nombre |
| `last_name` | string | ✓ | Apellido |
| `birth_date` | string (ISO date) | — | Fecha de nacimiento (YYYY-MM-DD) |
| `phone` | string | — | Teléfono |

```json
{
  "email": "nuevo@example.com",
  "password": "Seguro1234!",
  "first_name": "María",
  "last_name": "Torres",
  "birth_date": "1993-08-20",
  "phone": "+34 600 111 222"
}
```

**Response `201`:** envelope con `AthleteOut` (misma forma que en `GET /athletes`).

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |
| `403` | Rol no es `admin` |
| `409` | Email ya registrado en la base de datos |
| `422` | Campos requeridos ausentes o con formato inválido |

---

### GET /athletes/me

Devuelve el perfil del usuario autenticado actualmente. Funciona para cualquier rol: tanto los atletas como los admins tienen `AthleteProfile` y pueden llamar a este endpoint.

**Auth:** `Bearer <access_token>` — cualquier rol (`athlete` o `admin`)

**Response `200`:** envelope con `AthleteOut`.

```json
{
  "data": {
    "user_id": 10,
    "email": "prueba1@example.com",
    "is_active": true,
    "first_name": "Carlos",
    "last_name": "Prueba",
    "birth_date": "1990-06-15",
    "phone": "+34 612 345 678",
    "bio": "Ciclista amateur con 5 años de experiencia.",
    "created_at": "2026-05-16T20:18:31+00:00"
  },
  "meta": {},
  "error": null
}
```

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |
| `404` | El usuario autenticado no tiene `AthleteProfile` |

---

### GET /athletes/{user_id}

Devuelve el perfil de un atleta por su `user_id`.

**Auth:** `Bearer <access_token>` — rol `admin`

**Path params:**

| Param | Tipo | Descripción |
|---|---|---|
| `user_id` | int | ID del usuario (`users.id`) |

**Response `200`:** envelope con `AthleteOut` (misma forma que `/athletes/me`).

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |
| `403` | Rol no es `admin` |
| `404` | No existe `AthleteProfile` para ese `user_id` |

---

### PATCH /athletes/{user_id}

Actualiza campos del perfil de un atleta. Solo se actualizan los campos que se envíen (parcial).

**Auth:** `Bearer <access_token>` — rol `admin`

**Path params:** igual que `GET /athletes/{user_id}`

**Request body** (todos opcionales):

| Campo | Tipo | Descripción |
|---|---|---|
| `first_name` | string | Nombre |
| `last_name` | string | Apellido |
| `birth_date` | string (ISO date) \| null | Fecha de nacimiento. Enviar `null` para borrar |
| `phone` | string \| null | Teléfono. Enviar `null` para borrar |
| `bio` | string \| null | Biografía. Enviar `null` para borrar |

```json
{
  "bio": "Actualización de la bio.",
  "phone": null
}
```

**Response `200`:** envelope con `AthleteOut` actualizado.

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |
| `403` | Rol no es `admin` |
| `404` | No existe `AthleteProfile` para ese `user_id` |

---

### POST /athletes/{user_id}/deactivate

Desactiva la cuenta del atleta (`users.is_active = false`).
El atleta no podrá hacer login mientras esté desactivado.

> Solo aplicable a usuarios con `role=athlete`. Intentar desactivar un admin devuelve `403`.

**Auth:** `Bearer <access_token>` — rol `admin`

**Path params:** igual que `GET /athletes/{user_id}`

**Request body:** ninguno

**Response `200`:**

```json
{
  "data": { "message": "Athlete deactivated" },
  "meta": {},
  "error": null
}
```

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |
| `403` | Rol no es `admin` |
| `403` | El usuario objetivo tiene `role=admin` |
| `404` | No existe `AthleteProfile` para ese `user_id` |

---

### POST /athletes/{user_id}/activate

Reactiva la cuenta de un atleta previamente desactivado.

> Solo aplicable a usuarios con `role=athlete`. Intentar activar un admin devuelve `403`.

**Auth:** `Bearer <access_token>` — rol `admin`

**Path params:** igual que `GET /athletes/{user_id}`

**Request body:** ninguno

**Response `200`:**

```json
{
  "data": { "message": "Athlete activated" },
  "meta": {},
  "error": null
}
```

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |
| `403` | Rol no es `admin` |
| `403` | El usuario objetivo tiene `role=admin` |
| `404` | No existe `AthleteProfile` para ese `user_id` |

---

### GET /athletes/{user_id}/permissions

Devuelve el mapa de feature flags del atleta. Si el registro no existe aún, devuelve `features: {}`.

**Auth:** `Bearer <access_token>` — rol `admin`

**Path params:** igual que `GET /athletes/{user_id}`

**Response `200`:**

```json
{
  "data": {
    "user_id": 10,
    "features": {
      "academy": true,
      "training": false,
      "reports": false
    }
  },
  "meta": {},
  "error": null
}
```

**Campos de `data`:**

| Campo | Tipo | Descripción |
|---|---|---|
| `user_id` | int | ID del usuario |
| `features` | object | Mapa `string → bool` de features habilitadas |

**Features actualmente definidas:**

| Feature | Descripción | Default en seed |
|---|---|---|
| `academy` | Acceso al módulo Academy (sprint 11+) | `true` |
| `training` | Acceso al módulo Training (sprint 3+) | `false` |
| `reports` | Acceso al módulo Reports (sprint 9+) | `false` |

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |
| `403` | Rol no es `admin` |

---

### PATCH /athletes/{user_id}/permissions

Reemplaza el mapa de features completo del atleta. El objeto enviado sustituye completamente el existente (no es merge).

**Auth:** `Bearer <access_token>` — rol `admin`

**Path params:** igual que `GET /athletes/{user_id}`

**Request body:**

| Campo | Tipo | Requerido | Descripción |
|---|---|---|---|
| `features` | object (`string → bool`) | ✓ | Mapa completo de features |

```json
{
  "features": {
    "academy": true,
    "training": true,
    "reports": false
  }
}
```

**Response `200`:** envelope con el `UserPermissionOut` actualizado (misma forma que `GET .../permissions`).

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |
| `403` | Rol no es `admin` |
| `404` | No existe `AthleteProfile` para ese `user_id` |
| `422` | `features` no es un objeto o contiene valores no booleanos |

---

### DELETE /athletes/{user_id}

Elimina permanentemente un atleta y todos sus datos asociados (perfil, permisos, y en futuros sprints: actividades, registros de sueño, etc.). La eliminación en cascada es gestionada por `ON DELETE CASCADE` en la base de datos.

> **Esta acción es irreversible.** El frontend requiere confirmación explícita antes de enviar la petición.
> Solo aplicable a usuarios con `role=athlete`. Intentar eliminar un admin devuelve `403`.

**Auth:** `Bearer <access_token>` — rol `admin`

**Path params:** igual que `GET /athletes/{user_id}`

**Request body:** ninguno

**Response `204`:** sin cuerpo.

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |
| `403` | Rol no es `admin` |
| `403` | El usuario objetivo tiene `role=admin` |
| `404` | No existe `AthleteProfile` para ese `user_id` |

---

### POST /athletes/{user_id}/reset-password

Establece una nueva contraseña para el atleta. El admin no necesita conocer la contraseña actual. Útil cuando el atleta pierde el acceso a su cuenta.

> Solo aplicable a usuarios con `role=athlete`. Para cambiar la contraseña de un admin, el propio admin debe usar `POST /auth/change-password`.

**Auth:** `Bearer <access_token>` — rol `admin`

**Path params:** igual que `GET /athletes/{user_id}`

**Request body:**

| Campo | Tipo | Requerido | Descripción |
|---|---|---|---|
| `new_password` | string | ✓ | Nueva contraseña — mínimo 8 caracteres |
| `confirm_password` | string | ✓ | Debe coincidir exactamente con `new_password` |

```json
{
  "new_password": "NuevaSegura1234!",
  "confirm_password": "NuevaSegura1234!"
}
```

**Response `200`:**

```json
{
  "data": { "message": "Password updated" },
  "meta": {},
  "error": null
}
```

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |
| `403` | Rol no es `admin` |
| `403` | El usuario objetivo tiene `role=admin` |
| `404` | No existe `AthleteProfile` para ese `user_id` |
| `422` | `new_password` y `confirm_password` no coinciden, o longitud < 8 |

---

### POST /athletes/{user_id}/approve

Otorga acceso permanente a un atleta en periodo de prueba. Establece `access_expires_at = NULL`, lo que permite login y refresh indefinidamente.

**Auth:** `Bearer <access_token>` — rol `admin`

**Path params:**

| Param | Tipo | Descripción |
|---|---|---|
| `user_id` | int | ID del usuario atleta a aprobar |

**Request body:** ninguno

**Response `200`:**

```json
{
  "data": { "message": "Athlete approved" },
  "meta": {},
  "error": null
}
```

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |
| `403` | Rol no es `admin` |
| `404` | No existe `AthleteProfile` para ese `user_id` |

---

## 4b. Coaches

Prefijo: `/api/v1/coaches`

El rol `coach` (entrenador) solo puede **leer** los datos de los atletas que un admin le asigne. La asignación se guarda en `coach_athletes (coach_id, athlete_id)`.

**Nota de ruta:** `GET /coaches/me/athletes` está declarado antes de `GET /coaches/{coach_id}/athletes` para evitar conflictos.

### GET /coaches/me/athletes

Atletas asignados al entrenador autenticado.

**Auth:** `Bearer <access_token>` — rol `coach`

**Response:** `{"data": [{"user_id", "email", "first_name", "last_name", "is_active", "ftp_watts"}], "meta": {"total"}, "error": null}`

### GET /coaches

Lista entrenadores con número de atletas asignados.

**Auth:** rol `admin`

**Response:** `{"data": [{"id", "email", "first_name", "last_name", "is_active", "athlete_count"}], "meta": {"total"}, "error": null}`

### POST /coaches

Crea un usuario con rol `coach`. Body: `{email, password, first_name, last_name}`. Respuesta `201` con el entrenador creado.

**Auth:** rol `admin`

### GET /coaches/{coach_id}/athletes

Atletas asignados a un entrenador concreto.

**Auth:** rol `admin`

### PUT /coaches/{coach_id}/athletes

Reemplaza el conjunto de atletas asignados. Body: `{"athlete_ids": [1, 2]}`. Valida que los IDs existan, estén activos y tengan `role=athlete`.

**Auth:** rol `admin`

---

## 5. Integrations

Prefijo: `/api/v1/integrations`

Gestión de credenciales, sincronización de datos y consulta de registros de actividad, wellness y sueño procedentes de Garmin Connect e Intervals.icu.

**Diseño de seguridad:** Las credenciales se cifran en reposo con Fernet (AES-128-CBC + HMAC). La clave deriva de `SHA-256(SECRET_KEY)` → base64url. Los endpoints de escritura nunca devuelven los valores en claro — solo devuelven el estado de configuración y verificación.

**Diseño de sincronización:** Las cargas son incrementales. Cada sync arranca desde `last_sync_date − 3 días` (buffer para datos tardíos). El primer sync descarga los últimos 90 días (Intervals.icu) / 30 días (Garmin). Los tokens OAuth de Garmin se almacenan cifrados y se refrescan automáticamente en cada sync.

**Rate limiting:** Configurable por atleta: `max_syncs_per_hour` + `cooldown_seconds` entre syncs. Los syncs iniciados por admin (`bypass_rate_limit=True`) ignoran el límite. El sistema usa Celery para ejecutar syncs en background.

**Nota de ruta:** Las rutas con segmento fijo (`/credentials`, `/sync`, `/sync-jobs`, `/wellness`, `/activities`, `/sleep`, `/sync-all`) están declaradas antes de `/{user_id}` para evitar conflictos con el path param.

---

### GET /integrations/credentials

Devuelve el estado de credenciales de los servicios disponibles para el usuario autenticado. Nunca devuelve las credenciales en claro.

**Auth:** `Bearer <access_token>` — cualquier rol

**Response `200`:**

```json
{
  "data": [
    {
      "service": "garmin",
      "is_configured": true,
      "verification_status": "ok",
      "verification_message": "Connected as user@email.com",
      "last_verified_at": "2026-05-16T20:00:00+00:00"
    },
    {
      "service": "intervals_icu",
      "is_configured": false,
      "verification_status": "unchecked",
      "verification_message": null,
      "last_verified_at": null
    }
  ],
  "meta": {},
  "error": null
}
```

**Campos de cada ítem (`CredentialStatus`):**

| Campo | Tipo | Descripción |
|---|---|---|
| `service` | `"garmin"` \| `"intervals_icu"` | Servicio al que pertenecen las credenciales |
| `is_configured` | bool | `true` si hay credenciales almacenadas |
| `verification_status` | `"unchecked"` \| `"ok"` \| `"error"` | Resultado de la última verificación |
| `verification_message` | string \| null | Mensaje descriptivo del resultado de verificación |
| `last_verified_at` | string (ISO 8601) \| null | Timestamp de la última verificación exitosa |

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |

---

### PUT /integrations/credentials/garmin

Almacena o actualiza las credenciales de Garmin Connect del usuario autenticado. El email y la contraseña se cifran con Fernet antes de persistirse.

**Auth:** `Bearer <access_token>` — cualquier rol

**Request body:**

| Campo | Tipo | Requerido | Descripción |
|---|---|---|---|
| `email` | string | ✓ | Email de Garmin Connect |
| `password` | string | ✓ | Contraseña de Garmin Connect |

```json
{ "email": "user@garmin.com", "password": "GarminPass1!" }
```

**Response `200`:** envelope con `CredentialStatus` del servicio `garmin`.

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |
| `422` | Campos requeridos ausentes |

---

### POST /integrations/credentials/garmin/verify

Verifica las credenciales de Garmin Connect almacenadas intentando un login real. Actualiza `verification_status` y `verification_message`.

**Auth:** `Bearer <access_token>` — cualquier rol

**Request body:** ninguno

**Response `200`:** envelope con `CredentialStatus` actualizado.

**Errores:**

| Código | Condición |
|---|---|
| `400` | Garmin Connect no tiene credenciales configuradas |
| `401` | Token ausente o inválido |
| `503` | Librería `garminconnect` no disponible en el entorno |

---

### PUT /integrations/credentials/intervals_icu

Almacena o actualiza las credenciales de Intervals.icu del usuario autenticado. El `athlete_id` y `api_key` se cifran antes de persistirse.

**Auth:** `Bearer <access_token>` — cualquier rol

**Request body:**

| Campo | Tipo | Requerido | Descripción |
|---|---|---|---|
| `athlete_id` | string | ✓ | ID de atleta en Intervals.icu (ej. `i12345`) |
| `api_key` | string | ✓ | API key de Intervals.icu (Settings → API Access) |

```json
{ "athlete_id": "i12345", "api_key": "icu_api_key_xxxx" }
```

**Response `200`:** envelope con `CredentialStatus` del servicio `intervals_icu`.

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |
| `422` | Campos requeridos ausentes |

---

### POST /integrations/credentials/intervals_icu/verify

Verifica las credenciales de Intervals.icu haciendo una petición real a la API. Actualiza `verification_status`.

**Auth:** `Bearer <access_token>` — cualquier rol

**Request body:** ninguno

**Response `200`:** envelope con `CredentialStatus` actualizado.

**Errores:**

| Código | Condición |
|---|---|
| `400` | Intervals.icu no tiene credenciales configuradas |
| `401` | Token ausente o inválido |

---

### DELETE /integrations/credentials/{service_name}

Elimina las credenciales propias del servicio indicado. Tras la operación el servicio queda en estado `is_configured: false`.

**Auth:** `Bearer <access_token>` — cualquier rol

**Path params:**

| Param | Tipo | Valores |
|---|---|---|
| `service_name` | string | `garmin` \| `intervals_icu` |

**Response `204`:** sin cuerpo.

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |
| `422` | `service_name` no es `garmin` ni `intervals_icu` |

---

### GET /integrations/sync-config

Devuelve la configuración de sync del usuario autenticado (rate limit + timestamps de última sync).

**Auth:** `Bearer <access_token>` — cualquier rol

**Response `200`:**

```json
{
  "data": {
    "user_id": 10,
    "max_syncs_per_hour": 5,
    "cooldown_seconds": 300,
    "intervals_sync_from": null,
    "garmin_sync_from": null,
    "last_intervals_sync_at": "2026-05-16T18:00:00+00:00",
    "last_garmin_sync_at": null
  },
  "meta": {},
  "error": null
}
```

**Campos (`SyncConfigOut`):**

| Campo | Tipo | Descripción |
|---|---|---|
| `user_id` | int | ID del usuario |
| `max_syncs_per_hour` | int | Número máximo de syncs en una ventana de 60 min (default: 5) |
| `cooldown_seconds` | int | Segundos mínimos entre syncs consecutivos (default: 300) |
| `intervals_sync_from` | string (ISO date) \| null | Fecha de inicio de sync para Intervals.icu; `null` = 90 días atrás |
| `garmin_sync_from` | string (ISO date) \| null | Fecha de inicio de sync para Garmin; `null` = 30 días atrás |
| `last_intervals_sync_at` | string (ISO 8601) \| null | Timestamp del último sync completado de Intervals.icu |
| `last_garmin_sync_at` | string (ISO 8601) \| null | Timestamp del último sync completado de Garmin |

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |

---

### POST /integrations/sync

Encola una tarea de sync para el usuario autenticado. Sujeto al rate limit del atleta.

**Auth:** `Bearer <access_token>` — cualquier rol

**Request body:**

| Campo | Tipo | Requerido | Descripción |
|---|---|---|---|
| `services` | `("garmin" \| "intervals_icu")[]` \| null | — | `null` sincroniza todos los servicios configurados |

```json
{ "services": null }
```

```json
{ "services": ["intervals_icu"] }
```

**Response `200`:** envelope con `SyncJobOut` del job creado (status inicial `pending`).

**Errores:**

| Código | Condición |
|---|---|
| `400` | Rate limit alcanzado (cooldown o máx. por hora) |
| `400` | Ningún servicio configurado para sincronizar |
| `401` | Token ausente o inválido |

---

### GET /integrations/sync-jobs

Lista los últimos sync jobs del usuario autenticado (más recientes primero, máx. 50).

**Auth:** `Bearer <access_token>` — cualquier rol

**Response `200`:** envelope con array de `SyncJobOut`.

```json
{
  "data": [
    {
      "id": 7,
      "user_id": 10,
      "triggered_by": 10,
      "service": null,
      "status": "completed",
      "started_at": "2026-05-16T18:00:01+00:00",
      "completed_at": "2026-05-16T18:00:45+00:00",
      "records_synced": 312,
      "error_message": null,
      "created_at": "2026-05-16T18:00:00+00:00"
    }
  ],
  "meta": {},
  "error": null
}
```

**Campos (`SyncJobOut`):**

| Campo | Tipo | Descripción |
|---|---|---|
| `id` | int | ID del job |
| `user_id` | int | Atleta sobre el que se ejecutó |
| `triggered_by` | int \| null | ID del usuario que inició el sync (puede ser admin distinto) |
| `service` | string \| null | Servicio sincronizado; `null` = todos |
| `status` | `"pending"` \| `"running"` \| `"completed"` \| `"failed"` \| `"cancelled"` | Estado actual |
| `started_at` | string (ISO 8601) \| null | Inicio de ejecución |
| `completed_at` | string (ISO 8601) \| null | Fin de ejecución |
| `records_synced` | int | Número de registros insertados/actualizados |
| `error_message` | string \| null | Mensaje de error si `status=failed` |
| `created_at` | string (ISO 8601) | Timestamp de creación del job |

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |

---

### GET /integrations/sync-jobs/{job_id}

Devuelve un sync job concreto. Solo accesible si el job pertenece al usuario autenticado.

**Auth:** `Bearer <access_token>` — cualquier rol

**Path params:**

| Param | Tipo | Descripción |
|---|---|---|
| `job_id` | int | ID del sync job |

**Response `200`:** envelope con `SyncJobOut`.

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |
| `404` | Job no encontrado o no pertenece al usuario |

---

### POST /integrations/sync-jobs/{job_id}/cancel

Cancela un sync job propio que esté en estado `pending` o `running`. Si el job ya está en estado terminal (`completed`, `failed`, `cancelled`) devuelve el job sin modificarlo.

**Auth:** `Bearer <access_token>` — cualquier rol

**Path params:**

| Param | Tipo | Descripción |
|---|---|---|
| `job_id` | int | ID del sync job |

**Response `200`:** envelope con `SyncJobOut` (el job en estado `cancelled`).

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |
| `404` | Job no encontrado o no pertenece al usuario |

---

### GET /integrations/activities

Lista las actividades sincronizadas del usuario autenticado con paginación y filtros opcionales.

**Auth:** `Bearer <access_token>` — cualquier rol

**Query params:**

| Param | Tipo | Default | Descripción |
|---|---|---|---|
| `page` | int | `1` | Página |
| `per_page` | int | `20` | Resultados por página (máx. 100) |
| `source` | string | — | Filtro por fuente: `garmin` \| `intervals_icu` |
| `start_date` | string (ISO date) | — | Filtro: actividades desde esta fecha inclusive |
| `end_date` | string (ISO date) | — | Filtro: actividades hasta esta fecha inclusive |

**Response `200`:**

```json
{
  "data": [
    {
      "id": 1,
      "source": "intervals_icu",
      "sources": ["intervals_icu", "garmin"],
      "external_id": "12345678",
      "date": "2026-05-15",
      "name": "Morning Ride",
      "activity_type": "Ride",
      "moving_time_seconds": 3600,
      "distance_meters": 50000.0,
      "avg_power_watts": 210.5,
      "normalized_power_watts": 225.0,
      "avg_heart_rate": 155.0,
      "training_load": 85.5,
      "intensity_factor": 0.87,
      "efficiency_factor": 1.45,
      "kilojoules": 758.0,
      "synced_at": "2026-05-16T18:00:45+00:00"
    }
  ],
  "meta": { "total": 87, "page": 1, "per_page": 20 },
  "error": null
}
```

**Campos (`ActivityOut`):**

| Campo | Tipo | Descripción |
|---|---|---|
| `id` | int | ID interno |
| `source` | string | Fuente primaria de inserción: `garmin` \| `intervals_icu` |
| `sources` | string[] | Todas las fuentes contribuyentes. Tras deduplicación: `["intervals_icu","garmin"]` |
| `external_id` | string | ID en el sistema de origen primario |
| `date` | string (ISO date) | Fecha de la actividad |
| `name` | string \| null | Nombre de la actividad |
| `activity_type` | string \| null | Tipo (ej. `Ride`, `cycling`, `road_biking`) |
| `moving_time_seconds` | int \| null | Tiempo en movimiento |
| `distance_meters` | float \| null | Distancia en metros |
| `avg_power_watts` | float \| null | Potencia media |
| `normalized_power_watts` | float \| null | Potencia normalizada (NP) — solo desde Intervals.icu |
| `avg_heart_rate` | float \| null | FC media |
| `training_load` | float \| null | TSS — solo desde Intervals.icu |
| `intensity_factor` | float \| null | IF = NP / FTP — solo desde Intervals.icu |
| `efficiency_factor` | float \| null | EF = NP / FC media — solo desde Intervals.icu |
| `kilojoules` | float \| null | Trabajo total — solo desde Intervals.icu |
| `synced_at` | string (ISO 8601) | Timestamp de última sync de este registro |

**Nota sobre el filtro `?source`:** usa el operador de contenido JSONB `sources @> '["<valor>"]'`, por lo que una actividad fusionada (`sources: ["intervals_icu","garmin"]`) aparece tanto con `?source=intervals_icu` como con `?source=garmin`.

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |

---

### GET /integrations/activities/{activity_id}

Devuelve el detalle completo de una actividad del usuario autenticado, incluyendo IDs externos por fuente y datos raw.

**Auth:** `Bearer <access_token>` — cualquier rol

**Path params:** `activity_id` — ID interno de la actividad.

**Response `200`:**

```json
{
  "data": {
    "id": 1,
    "source": "intervals_icu",
    "sources": ["intervals_icu", "garmin"],
    "external_id": "12345678",
    "date": "2026-05-15",
    "name": "Morning Ride",
    "activity_type": "Ride",
    "moving_time_seconds": 3600,
    "distance_meters": 50000.0,
    "avg_power_watts": 210.5,
    "normalized_power_watts": 225.0,
    "avg_heart_rate": 155.0,
    "training_load": 85.5,
    "intensity_factor": 0.87,
    "efficiency_factor": 1.45,
    "kilojoules": 758.0,
    "synced_at": "2026-05-16T18:00:45+00:00",
    "source_external_ids": { "intervals_icu": "12345678", "garmin": "9876543" },
    "raw_data": { "… datos crudos del origen primario …": true },
    "created_at": "2026-05-16T18:00:45+00:00"
  },
  "error": null
}
```

**Campos adicionales respecto a `ActivityOut`:**

| Campo | Tipo | Descripción |
|---|---|---|
| `source_external_ids` | `Record<string, string>` \| null | Mapa `{fuente: external_id}` de todas las fuentes contribuyentes |
| `raw_data` | `Record<string, unknown>` \| null | Datos completos del origen (tal como los devuelve la API externa) |
| `created_at` | string (ISO 8601) | Timestamp de creación del registro en BD |

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |
| `404` | Actividad no encontrada o no pertenece al usuario autenticado |

---

### GET /integrations/activities/{activity_id}/stream

Devuelve los datos de stream (segundo a segundo) de una actividad. Los canales disponibles dependen del dispositivo del atleta. Devuelve `null` si la actividad no tiene stream almacenado.

**Auth:** `Bearer <access_token>` — cualquier rol

**Path params:** `activity_id` — ID interno de la actividad. Se verifica que pertenezca al usuario autenticado antes de devolver el stream.

**Response `200` — con stream:**

```json
{
  "data": {
    "activity_id": 1,
    "channels": {
      "time":      [0, 1, 2, 3],
      "watts":     [0, 150, 155, 158],
      "heartrate": [0, 138, 140, 142],
      "cadence":   [0, 88, 90, 91],
      "altitude":  [320.0, 320.1, 320.5, 320.8],
      "distance":  [0.0, 6.2, 12.5, 18.9],
      "velocity_smooth": [0.0, 6.1, 6.2, 6.2]
    },
    "sample_count": 3600,
    "fetched_at": "2026-05-16T18:05:00+00:00"
  },
  "error": null
}
```

**Response `200` — sin stream disponible:**

```json
{ "data": null, "error": null }
```

**Campos:**

| Campo | Tipo | Descripción |
|---|---|---|
| `activity_id` | int | ID de la actividad |
| `channels` | `Record<string, number[]>` | Canales disponibles. Canales típicos: `time` (s), `watts` (W), `heartrate` (bpm), `cadence` (rpm), `altitude` (m), `distance` (m), `velocity_smooth` (m/s) |
| `sample_count` | int | Número de muestras (longitud máxima de los arrays) |
| `fetched_at` | string (ISO 8601) | Cuándo se descargó el stream desde Intervals.icu |

**Notas:**
- Los streams se descargan automáticamente durante la sync de Intervals.icu para actividades de los **últimos 60 días**.
- Actividades más antiguas no tienen stream a menos que se haya hecho sync dentro de esa ventana.
- El frontend muestra hasta ~600 puntos por canal (muestreo client-side para rendimiento).

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |
| `404` | Actividad no encontrada o no pertenece al usuario autenticado |

---

### GET /integrations/training-summary

Devuelve el resumen de entrenamiento agregado por semana ISO para el usuario autenticado. Usado por el dashboard de entrenamiento para renderizar gráficos de carga semanal.

**Auth:** `Bearer <access_token>` — cualquier rol

**Query params:**

| Param | Tipo | Default | Descripción |
|---|---|---|---|
| `weeks` | int | `16` | Número de semanas hacia atrás (1–52) |

**Response `200`:**

```json
{
  "data": [
    {
      "week_start": "2026-02-16",
      "total_tss": 833.0,
      "total_distance_m": 327081.08,
      "total_seconds": 53180,
      "activity_count": 6
    },
    {
      "week_start": "2026-02-23",
      "total_tss": 623.0,
      "total_distance_m": 257101.37,
      "total_seconds": 41345,
      "activity_count": 5
    }
  ],
  "meta": {},
  "error": null
}
```

**Campos (`WeeklyTrainingSummaryOut`):**

| Campo | Tipo | Descripción |
|---|---|---|
| `week_start` | string (ISO date) | Lunes de la semana |
| `total_tss` | float | Suma de `training_load` de todas las actividades de la semana |
| `total_distance_m` | float | Suma de `distance_meters` en metros |
| `total_seconds` | int | Suma de `moving_time_seconds` |
| `activity_count` | int | Número de actividades en la semana |

**Notas:**
- Las semanas sin actividades no aparecen (no se devuelven filas vacías).
- El array viene ordenado por `week_start` ascendente (cronológico).
- `total_tss` es `0.0` para semanas donde ninguna actividad tiene `training_load`.

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |
| `422` | `weeks` fuera del rango 1–52 |

---

### POST /integrations/sync-all

Encola syncs para **todos** los atletas que tengan `AthleteProfile`. Omite el rate limit para cada atleta. Útil para mantenimiento y actualización masiva.

> Esto incluye admins con perfil. Se procesan todos los `user_id` en `athlete_profiles`.

**Auth:** `Bearer <access_token>` — rol `admin`

**Request body:** igual que `POST /integrations/sync`.

**Response `200`:** array con el resultado de despacho por atleta.

```json
{
  "data": [
    { "user_id": 3, "job_id": 12, "status": "dispatched" },
    { "user_id": 4, "job_id": 13, "status": "dispatched" },
    { "user_id": 10, "job_id": null, "status": "No configured services" }
  ],
  "meta": {},
  "error": null
}
```

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |
| `403` | Rol no es `admin` |

---

### GET /integrations/{user_id}/credentials

Devuelve el estado de credenciales de un atleta específico. Nunca devuelve valores en claro.

**Auth:** `Bearer <access_token>` — rol `admin`

**Path params:**

| Param | Tipo | Descripción |
|---|---|---|
| `user_id` | int | ID del usuario objetivo |

**Response `200`:** igual que `GET /integrations/credentials`.

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |
| `403` | Rol no es `admin` |

---

### PUT /integrations/{user_id}/credentials/garmin

Admin establece o actualiza las credenciales de Garmin para un atleta.

**Auth:** `Bearer <access_token>` — rol `admin`

**Path params:** igual que `GET /{user_id}/credentials`.
**Request body:** igual que `PUT /integrations/credentials/garmin`.
**Response `200`:** envelope con `CredentialStatus` del servicio `garmin`.

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |
| `403` | Rol no es `admin` |
| `422` | Campos requeridos ausentes |

---

### POST /integrations/{user_id}/credentials/garmin/verify

Admin verifica las credenciales de Garmin del atleta.

**Auth:** `Bearer <access_token>` — rol `admin`

**Path params:** igual que `GET /{user_id}/credentials`.
**Request body:** ninguno.
**Response `200`:** envelope con `CredentialStatus` actualizado.

**Errores:**

| Código | Condición |
|---|---|
| `400` | Sin credenciales Garmin configuradas |
| `401` | Token ausente o inválido |
| `403` | Rol no es `admin` |

---

### PUT /integrations/{user_id}/credentials/intervals_icu

Admin establece o actualiza las credenciales de Intervals.icu para un atleta.

**Auth:** `Bearer <access_token>` — rol `admin`

**Path params:** igual que `GET /{user_id}/credentials`.
**Request body:** igual que `PUT /integrations/credentials/intervals_icu`.
**Response `200`:** envelope con `CredentialStatus` del servicio `intervals_icu`.

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |
| `403` | Rol no es `admin` |
| `422` | Campos requeridos ausentes |

---

### POST /integrations/{user_id}/credentials/intervals_icu/verify

Admin verifica las credenciales de Intervals.icu del atleta.

**Auth:** `Bearer <access_token>` — rol `admin`

**Path params:** igual que `GET /{user_id}/credentials`.
**Request body:** ninguno.
**Response `200`:** envelope con `CredentialStatus` actualizado.

**Errores:**

| Código | Condición |
|---|---|
| `400` | Sin credenciales Intervals.icu configuradas |
| `401` | Token ausente o inválido |
| `403` | Rol no es `admin` |

---

### DELETE /integrations/{user_id}/credentials/{service_name}

Admin elimina las credenciales de un atleta para el servicio indicado. Tras la operación el servicio queda en estado `is_configured: false`.

**Auth:** `Bearer <access_token>` — rol `admin`

**Path params:**

| Param | Tipo | Descripción |
|---|---|---|
| `user_id` | integer | ID del usuario atleta |
| `service_name` | string | `garmin` \| `intervals_icu` |

**Response `204`:** sin cuerpo.

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |
| `403` | Rol no es `admin` |
| `422` | `service_name` no es `garmin` ni `intervals_icu` |

---

### GET /integrations/{user_id}/sync-config

Admin consulta la configuración de sync de un atleta.

**Auth:** `Bearer <access_token>` — rol `admin`

**Path params:** igual que `GET /{user_id}/credentials`.
**Response `200`:** igual que `GET /integrations/sync-config`.

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |
| `403` | Rol no es `admin` |

---

### PATCH /integrations/{user_id}/sync-config

Admin actualiza la configuración de rate limit y fechas de inicio de sync para un atleta.

**Auth:** `Bearer <access_token>` — rol `admin`

**Path params:** igual que `GET /{user_id}/credentials`.

**Request body** (todos opcionales):

| Campo | Tipo | Descripción |
|---|---|---|
| `max_syncs_per_hour` | int | Máximo de syncs por hora (1–60) |
| `cooldown_seconds` | int | Segundos mínimos entre syncs |
| `intervals_sync_from` | string (ISO date) \| null | Fecha mínima para sync de Intervals.icu |
| `garmin_sync_from` | string (ISO date) \| null | Fecha mínima para sync de Garmin |

```json
{
  "max_syncs_per_hour": 3,
  "cooldown_seconds": 600,
  "intervals_sync_from": "2025-01-01",
  "garmin_sync_from": null
}
```

**Response `200`:** envelope con `SyncConfigOut` actualizado.

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |
| `403` | Rol no es `admin` |
| `422` | Tipos de datos inválidos |

---

### POST /integrations/{user_id}/sync

Admin inicia un sync para un atleta específico. Ignora el rate limit del atleta.

**Auth:** `Bearer <access_token>` — rol `admin`

**Path params:** igual que `GET /{user_id}/credentials`.
**Request body:** igual que `POST /integrations/sync`.
**Response `200`:** envelope con `SyncJobOut` del job creado.

**Errores:**

| Código | Condición |
|---|---|
| `400` | Ningún servicio configurado |
| `401` | Token ausente o inválido |
| `403` | Rol no es `admin` |

---

### GET /integrations/{user_id}/sync-jobs

Admin consulta el historial de sync jobs de un atleta.

**Auth:** `Bearer <access_token>` — rol `admin`

**Path params:** igual que `GET /{user_id}/credentials`.
**Response `200`:** igual que `GET /integrations/sync-jobs`.

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |
| `403` | Rol no es `admin` |

---

### POST /integrations/{user_id}/sync-jobs/{job_id}/cancel

Admin cancela un sync job de un atleta que esté en estado `pending` o `running`.

**Auth:** `Bearer <access_token>` — rol `admin`

**Path params:**

| Param | Tipo | Descripción |
|---|---|---|
| `user_id` | int | ID del atleta dueño del job |
| `job_id` | int | ID del sync job |

**Response `200`:** envelope con `SyncJobOut` (el job en estado `cancelled`).

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |
| `403` | Rol no es `admin` |
| `404` | Job no encontrado o no pertenece al atleta |

---

### GET /integrations/{user_id}/activities

Admin consulta las actividades sincronizadas de un atleta.

**Auth:** `Bearer <access_token>` — rol `admin`

**Path params:** igual que `GET /{user_id}/credentials`.
**Query params:** igual que `GET /integrations/activities` (incluye `start_date`, `end_date`, `source`).
**Response `200`:** igual que `GET /integrations/activities`.

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |
| `403` | Rol no es `admin` |

---

### GET /integrations/{user_id}/activities/{activity_id}

Admin obtiene el detalle completo de una actividad de un atleta.

**Auth:** `Bearer <access_token>` — rol `admin`

**Path params:**

| Param | Tipo | Descripción |
|---|---|---|
| `user_id` | integer | ID del usuario propietario de la actividad |
| `activity_id` | integer | ID de la actividad |

**Response `200`:** envelope con `ActivityDetail` — igual que `GET /integrations/activities/{activity_id}`.

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |
| `403` | Rol no es `admin` |
| `404` | Actividad no encontrada o no pertenece a `user_id` |

---

### GET /integrations/{user_id}/activities/{activity_id}/stream

Admin obtiene el stream segundo a segundo de la actividad de un atleta.

**Auth:** `Bearer <access_token>` — rol `admin`

**Path params:** igual que `GET /{user_id}/activities/{activity_id}`.

**Response `200`:** envelope con `ActivityStream` o `null` si no hay datos — igual que `GET /integrations/activities/{activity_id}/stream`.

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |
| `403` | Rol no es `admin` |
| `404` | Actividad no encontrada o no pertenece a `user_id` |

---

### GET /integrations/{user_id}/training-summary

Admin consulta el resumen de entrenamiento semanal de un atleta.

**Auth:** `Bearer <access_token>` — rol `admin`

**Path params:** igual que `GET /{user_id}/credentials`.
**Query params:** igual que `GET /integrations/training-summary`.
**Response `200`:** igual que `GET /integrations/training-summary`.

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |
| `403` | Rol no es `admin` |

---

## 6. Wellness

Prefijo: `/api/v1/wellness`

Seguimiento subjetivo del atleta: encuesta diaria configurable, registro de peso corporal (manual + auto-detección desde Garmin y Intervals.icu), comentarios de entrenamiento y factores de rendimiento. Antes era el prefijo `/recovery`; se renombró porque el módulo ya solo cubre datos subjetivos. Los datos objetivos viven en `/form` (CTL/ATL/TSB/HRV/RHR) y `/sleep`.

**Diseño de la encuesta:** Los campos son configurables — tipo `scale` (rango numérico), `boolean` (sí/no) o `text` (libre). Las respuestas se almacenan como JSONB (`{key: value}`), permitiendo añadir o eliminar campos sin migraciones.

**Nota de ruta:** `GET /wellness/entries/today` está declarado antes de `GET /wellness/entries` y `DELETE /wellness/entries/{date}` para evitar conflictos de path param.

---

### GET /wellness/config

Devuelve la configuración global de la encuesta. Si no existe configuración aún, devuelve los campos por defecto sin persistirlos.

**Auth:** `Bearer <access_token>` — cualquier rol

**Response `200`:**

```json
{
  "data": {
    "id": 1,
    "fields": [
      { "key": "fatigue", "label": "Fatigue", "type": "scale", "min": 1, "max": 10, "order": 1, "is_active": true },
      { "key": "mood", "label": "Mood", "type": "scale", "min": 1, "max": 10, "order": 2, "is_active": true }
    ],
    "updated_at": "2026-05-17T10:00:00Z",
    "updated_by": 1
  },
  "error": null
}
```

---

### PUT /wellness/config

Reemplaza la configuración global. Solo admin.

**Auth:** `Bearer <access_token>` — rol `admin`

**Body:**

```json
{
  "fields": [
    { "key": "fatigue", "label": "Fatigue", "type": "scale", "min": 1, "max": 10, "order": 1, "is_active": true }
  ]
}
```

**Errors:**
- `401` — no autenticado
- `403` — no es admin
- `422` — schema inválido

---

### GET /wellness/my-config

Devuelve la configuración personal del usuario. Si no tiene, devuelve `null` (se usa la global como fallback).

**Auth:** `Bearer <access_token>` — cualquier rol

**Response `200`:**

```json
{
  "data": {
    "user_id": 5,
    "fields": [...],
    "updated_at": "2026-05-17T10:00:00Z"
  },
  "error": null
}
```

---

### PUT /wellness/my-config

Reemplaza la configuración personal del usuario autenticado.

**Auth:** `Bearer <access_token>` — cualquier rol

**Body:** mismo formato que `PUT /wellness/config`.

---

### DELETE /wellness/my-config

Elimina la configuración personal del usuario (vuelve a usar la global).

**Auth:** `Bearer <access_token>` — cualquier rol
**Response:** `204 No Content`

---

### GET /wellness/weight

Lista paginada del histórico de peso del usuario autenticado, ordenada por fecha desc.

**Auth:** `Bearer <access_token>` — cualquier rol

**Query params:**

| Param | Tipo | Default | Rango |
|---|---|---|---|
| `page` | int | 1 | ≥ 1 |
| `per_page` | int | 30 | 1–100 |

**Response `200`:**

```json
{
  "data": [
    { "id": 12, "date": "2026-05-17", "weight_kg": 74.5, "source": "manual", "notes": null, "created_at": "..." }
  ],
  "meta": { "total": 7, "page": 1, "per_page": 30 },
  "error": null
}
```

---

### POST /wellness/weight

Crea o actualiza (upsert por `date`) el registro de peso del usuario autenticado.

**Auth:** `Bearer <access_token>` — cualquier rol

**Body:**

```json
{ "date": "2026-05-17", "weight_kg": 74.5, "notes": "Morning" }
```

**Errors:**
- `422` — `weight_kg` fuera de rango (0 < x < 1000)

---

### DELETE /wellness/weight/{date}

Borra el registro de peso de una fecha.

**Auth:** `Bearer <access_token>` — cualquier rol
**Response:** `204 No Content`
**Errors:** `404` si no existe registro para esa fecha.

---

### GET /wellness/entries/today

Devuelve la encuesta de hoy del usuario autenticado, o `null` si aún no ha enviado.

**Auth:** `Bearer <access_token>` — cualquier rol

**Response `200`:**

```json
{
  "data": {
    "id": 42, "date": "2026-05-17",
    "values": { "fatigue": 6, "mood": 8 },
    "notes": null,
    "created_at": "...", "updated_at": "..."
  },
  "error": null
}
```

---

### GET /wellness/entries

Lista paginada del histórico de encuestas del usuario autenticado.

**Auth:** `Bearer <access_token>` — cualquier rol

**Query params:** igual que `GET /wellness/weight`.

---

### POST /wellness/entries

Envía o actualiza la encuesta diaria (upsert por `date`).

**Auth:** `Bearer <access_token>` — cualquier rol

**Body:**

```json
{
  "date": "2026-05-17",
  "values": { "fatigue": 6, "mood": 8, "sleep_quality": 7 },
  "notes": null
}
```

**Validación:** las keys de `values` deben corresponder a campos activos en la config efectiva del usuario.

**Errors:** `422` si hay keys desconocidas.

---

### DELETE /wellness/entries/{date}

Borra la encuesta de una fecha.

**Auth:** `Bearer <access_token>` — cualquier rol
**Response:** `204 No Content`
**Errors:** `404` si no existe encuesta para esa fecha.

---

### GET /wellness/training-comments

Lista paginada de comentarios de entrenamiento del usuario autenticado, ordenados por `created_at` desc. Incluye el nombre de la actividad asociada si existe.

**Auth:** `Bearer <access_token>` — cualquier rol

**Query params:**

| Param | Tipo | Default | Rango |
|---|---|---|---|
| `page` | int | 1 | ≥ 1 |
| `per_page` | int | 10 | 1–50 |

**Response `200`:**

```json
{
  "data": [
    {
      "id": 1,
      "activity_id": 42,
      "activity_name": "Morning Ride",
      "comment": "Las piernas bien, algo de fatiga acumulada.",
      "sensation": "bien",
      "created_at": "2026-05-18T08:00:00+00:00"
    }
  ],
  "meta": { "total": 5, "page": 1, "per_page": 10 },
  "error": null
}
```

**Campos:**

| Campo | Tipo | Descripción |
|---|---|---|
| `id` | int | ID del comentario |
| `activity_id` | int \| null | ID de la actividad asociada (si se especificó) |
| `activity_name` | string \| null | Nombre de la actividad (join con `activity_records`) |
| `comment` | string | Texto del comentario (1–2000 caracteres) |
| `sensation` | `"muy_mal"` \| `"mal"` \| `"normal"` \| `"bien"` \| `"muy_bien"` | Sensación subjetiva |
| `created_at` | string (ISO 8601) | Timestamp de creación |

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |

---

### POST /wellness/training-comments

Crea un nuevo comentario de entrenamiento.

**Auth:** `Bearer <access_token>` — cualquier rol

**Body:**

| Campo | Tipo | Requerido | Descripción |
|---|---|---|---|
| `activity_id` | int \| null | — | ID de actividad a asociar; `null` para comentario libre |
| `comment` | string | ✓ | Texto (1–2000 caracteres) |
| `sensation` | string | ✓ | `muy_mal` \| `mal` \| `normal` \| `bien` \| `muy_bien` |

```json
{ "activity_id": 42, "comment": "Buenas sensaciones hoy.", "sensation": "bien" }
```

**Response `200`:** envelope con el `TrainingComment` creado (misma forma que en el listado).

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |
| `422` | `sensation` fuera del enum, `comment` vacío |

---

### DELETE /wellness/training-comments/{id}

Elimina un comentario de entrenamiento propio.

**Auth:** `Bearer <access_token>` — cualquier rol

**Path params:** `id` — ID del comentario.

**Response:** `204 No Content`

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |
| `404` | Comentario no encontrado o no pertenece al usuario |

---

### GET /wellness/performance-factors

Lista paginada de factores de rendimiento del usuario autenticado, ordenados por `date` desc.

**Auth:** `Bearer <access_token>` — cualquier rol

**Query params:**

| Param | Tipo | Default | Rango |
|---|---|---|---|
| `page` | int | 1 | ≥ 1 |
| `per_page` | int | 10 | 1–50 |

**Response `200`:**

```json
{
  "data": [
    {
      "id": 1,
      "date": "2026-05-18",
      "title": "Viaje de trabajo 3 días",
      "category": "viaje",
      "impact": "negativo",
      "notes": "Poco sueño y comida irregular.",
      "created_at": "2026-05-18T09:00:00+00:00"
    }
  ],
  "meta": { "total": 3, "page": 1, "per_page": 10 },
  "error": null
}
```

**Campos:**

| Campo | Tipo | Descripción |
|---|---|---|
| `id` | int | ID del factor |
| `date` | string (ISO date) | Fecha a la que aplica el factor |
| `title` | string | Descripción breve (1–200 caracteres) |
| `category` | string | `sueño` \| `nutrición` \| `trabajo` \| `familia` \| `enfermedad` \| `viaje` \| `clima` \| `equipamiento` \| `otro` |
| `impact` | string | `positivo` \| `neutro` \| `negativo` |
| `notes` | string \| null | Notas libres |
| `created_at` | string (ISO 8601) | Timestamp de creación |

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |

---

### POST /wellness/performance-factors

Registra un nuevo factor de rendimiento.

**Auth:** `Bearer <access_token>` — cualquier rol

**Body:**

| Campo | Tipo | Requerido | Descripción |
|---|---|---|---|
| `date` | string (ISO date) | ✓ | Fecha a la que aplica |
| `title` | string | ✓ | Descripción breve (1–200 caracteres) |
| `category` | string | ✓ | Uno de los valores del enum de categoría |
| `impact` | string | ✓ | `positivo` \| `neutro` \| `negativo` |
| `notes` | string \| null | — | Notas opcionales |

```json
{
  "date": "2026-05-18",
  "title": "Viaje de trabajo 3 días",
  "category": "viaje",
  "impact": "negativo",
  "notes": "Poco sueño y comida irregular."
}
```

**Response `200`:** envelope con el `PerformanceFactor` creado.

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |
| `422` | `category` o `impact` fuera del enum |

---

### DELETE /wellness/performance-factors/{id}

Elimina un factor de rendimiento propio.

**Auth:** `Bearer <access_token>` — cualquier rol

**Path params:** `id` — ID del factor.

**Response:** `204 No Content`

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |
| `404` | Factor no encontrado o no pertenece al usuario |

---

### GET /wellness/{user_id}/weight

Admin consulta el histórico de peso de un atleta.

**Auth:** `Bearer <access_token>` — rol `admin`
**Query params:** igual que `GET /wellness/weight`.

---

### GET /wellness/{user_id}/entries

Admin consulta el histórico de encuestas de un atleta.

**Auth:** `Bearer <access_token>` — rol `admin`
**Query params:** igual que `GET /wellness/entries`.

---

### GET /wellness/{user_id}/training-comments

Admin consulta los comentarios de entrenamiento de un atleta.

**Auth:** `Bearer <access_token>` — rol `admin`
**Query params:** igual que `GET /wellness/training-comments`.

---

### GET /wellness/{user_id}/performance-factors

Admin consulta los factores de rendimiento de un atleta.

**Auth:** `Bearer <access_token>` — rol `admin`
**Query params:** igual que `GET /wellness/performance-factors`.

---

## 7. Academy

Prefijo: `/api/v1/academy`

Base de conocimiento con artículos y categorías. Los admins crean y publican contenido; los atletas leen los artículos publicados. Los artículos tienen cuerpo en Markdown. Ver módulo en [`docs/modules/academy.md`](modules/academy.md).

**Nota de ruta:** Las rutas con segmento fijo (`/categories`, `/articles`) están declaradas antes de las rutas dinámicas para evitar conflictos con path params. Dentro de `/articles`, las rutas `/{id}/publish` y `/{id}/unpublish` están declaradas antes de `DELETE /{id}`.

---

### GET /academy/categories

Lista todas las categorías en orden (`order` asc, luego `name` asc). Devuelve tanto categorías raíz como subcategorías — la estructura jerárquica se infiere en cliente por `parent_id`.

**Auth:** `Bearer <access_token>` — cualquier rol

**Response `200`:**

```json
{
  "data": [
    {
      "id": 1,
      "name": "Fisiología",
      "slug": "fisiologia",
      "parent_id": null,
      "description": "Bases fisiológicas del entrenamiento ciclista",
      "order": 0,
      "created_at": "2026-05-18T10:00:00+00:00"
    },
    {
      "id": 3,
      "name": "HRV",
      "slug": "hrv",
      "parent_id": 1,
      "description": null,
      "order": 1,
      "created_at": "2026-05-18T10:05:00+00:00"
    }
  ],
  "meta": {},
  "error": null
}
```

**Campos:**

| Campo | Tipo | Descripción |
|---|---|---|
| `id` | int | ID de la categoría |
| `name` | string | Nombre visible |
| `slug` | string | Identificador URL-safe (único) |
| `parent_id` | int \| null | ID de la categoría padre; `null` = categoría raíz |
| `description` | string \| null | Descripción opcional |
| `order` | int | Posición de ordenación (menor = primero) |
| `created_at` | string (ISO 8601) | Fecha de creación |

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |

---

### POST /academy/categories

Crea una nueva categoría.

**Auth:** `Bearer <access_token>` — rol `admin`

**Body:**

| Campo | Tipo | Requerido | Descripción |
|---|---|---|---|
| `name` | string | ✓ | Nombre (1–100 caracteres) |
| `slug` | string | ✓ | Identificador URL-safe: solo `[a-z0-9-]` (1–120 caracteres) |
| `parent_id` | int \| null | — | ID de categoría padre; `null` = raíz |
| `description` | string \| null | — | Descripción opcional |
| `order` | int | — | Orden (default 0) |

```json
{ "name": "HRV", "slug": "hrv", "parent_id": 1, "description": null, "order": 1 }
```

**Response `200`:** envelope con `CategoryOut`.

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |
| `403` | Rol no es `admin` |
| `409` | El slug ya existe |
| `422` | Validación fallida (slug con caracteres inválidos, etc.) |

---

### PUT /academy/categories/{id}

Reemplaza todos los campos de una categoría.

**Auth:** `Bearer <access_token>` — rol `admin`

**Path params:** `id` — ID de la categoría.

**Body:** igual que `POST /academy/categories`.

**Response `200`:** envelope con `CategoryOut` actualizado.

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |
| `403` | Rol no es `admin` |
| `404` | Categoría no encontrada |
| `409` | El nuevo slug ya existe en otra categoría |

---

### DELETE /academy/categories/{id}

Elimina una categoría. Los artículos que referenciaban esta categoría pasan a `category_id = null` (CASCADE SET NULL en BD).

**Auth:** `Bearer <access_token>` — rol `admin`

**Path params:** `id` — ID de la categoría.

**Response:** `204 No Content`

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |
| `403` | Rol no es `admin` |
| `404` | Categoría no encontrada |

---

### GET /academy/articles

Lista paginada de artículos con filtros opcionales.

**Auth:** `Bearer <access_token>` — cualquier rol

> **Visibilidad:** Los atletas solo ven artículos con `status = "published"`. Los admins ven todos los estados.

**Query params:**

| Param | Tipo | Default | Descripción |
|---|---|---|---|
| `status` | string | — | Filtro por estado: `draft` \| `published`. Los atletas siempre ven `published`. |
| `category_id` | int | — | Filtrar por categoría |
| `search` | string | — | Búsqueda ilike en `title` y `body` |
| `page` | int | 1 | Página |
| `per_page` | int | 20 | Resultados por página (máx. 100) |

**Response `200`:**

```json
{
  "data": [
    {
      "id": 5,
      "title": "Qué es el HRV y cómo interpretarlo",
      "slug": "que-es-hrv",
      "category_id": 3,
      "tags": ["HRV", "recuperación", "sistema nervioso"],
      "status": "published",
      "published_at": "2026-05-18T12:00:00+00:00",
      "created_at": "2026-05-18T10:30:00+00:00",
      "updated_at": "2026-05-18T12:00:00+00:00"
    }
  ],
  "meta": { "total": 12, "page": 1, "per_page": 20 },
  "error": null
}
```

> **Nota:** El listado devuelve `ArticleSummary` — sin el campo `body` para mantener la respuesta ligera. Usar `GET /academy/articles/{id}` para obtener el cuerpo completo.

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |

---

### GET /academy/articles/{id}

Devuelve el artículo completo incluyendo el cuerpo en Markdown.

**Auth:** `Bearer <access_token>` — cualquier rol

> Los atletas solo pueden acceder a artículos con `status = "published"`. Los admins pueden acceder a cualquier estado.

**Path params:** `id` — ID del artículo.

**Response `200`:**

```json
{
  "data": {
    "id": 5,
    "title": "Qué es el HRV y cómo interpretarlo",
    "slug": "que-es-hrv",
    "body": "## Introducción\n\nEl HRV (Heart Rate Variability)...",
    "category_id": 3,
    "tags": ["HRV", "recuperación", "sistema nervioso"],
    "status": "published",
    "source_info": "https://pubmed.ncbi.nlm.nih.gov/...",
    "author_id": 1,
    "published_at": "2026-05-18T12:00:00+00:00",
    "created_at": "2026-05-18T10:30:00+00:00",
    "updated_at": "2026-05-18T12:00:00+00:00"
  },
  "error": null
}
```

**Campos adicionales respecto al summary:**

| Campo | Tipo | Descripción |
|---|---|---|
| `body` | string | Cuerpo del artículo en formato Markdown |
| `source_info` | string \| null | Fuente o referencia (URL, libro, autor) |
| `author_id` | int \| null | ID del admin que creó el artículo |

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |
| `404` | Artículo no encontrado, o es `draft` y el usuario no es admin |

---

### POST /academy/articles

Crea un nuevo artículo en estado `draft`.

**Auth:** `Bearer <access_token>` — rol `admin`

**Body:**

| Campo | Tipo | Requerido | Descripción |
|---|---|---|---|
| `title` | string | ✓ | Título (1–300 caracteres) |
| `slug` | string | ✓ | Identificador URL-safe: solo `[a-z0-9-]` (1–320 caracteres) |
| `body` | string | — | Cuerpo Markdown (default `""`) |
| `category_id` | int \| null | — | Categoría del artículo |
| `tags` | string[] | — | Lista de etiquetas (default `[]`) |
| `source_info` | string \| null | — | Fuente o referencia |

```json
{
  "title": "Qué es el HRV y cómo interpretarlo",
  "slug": "que-es-hrv",
  "body": "## Introducción\n\nEl HRV...",
  "category_id": 3,
  "tags": ["HRV", "recuperación"],
  "source_info": null
}
```

**Response `200`:** envelope con `ArticleOut` del artículo creado (incluye `body`).

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |
| `403` | Rol no es `admin` |
| `409` | El slug ya existe |
| `422` | Validación fallida |

---

### PUT /academy/articles/{id}

Actualiza campos de un artículo. Todos los campos son opcionales; solo se actualiza lo que se envíe.

**Auth:** `Bearer <access_token>` — rol `admin`

**Path params:** `id` — ID del artículo.

**Body:** mismo formato que `POST /academy/articles`, todos opcionales.

**Response `200`:** envelope con `ArticleOut` actualizado.

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |
| `403` | Rol no es `admin` |
| `404` | Artículo no encontrado |
| `409` | El nuevo slug ya existe en otro artículo |

---

### POST /academy/articles/{id}/publish

Publica un artículo (cambia `status` de `draft` a `published` y registra `published_at`).

**Auth:** `Bearer <access_token>` — rol `admin`

**Path params:** `id` — ID del artículo.

**Request body:** ninguno.

**Response `200`:** envelope con `ArticleOut` actualizado.

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |
| `403` | Rol no es `admin` |
| `404` | Artículo no encontrado |

---

### POST /academy/articles/{id}/unpublish

Revierte un artículo publicado a estado `draft`.

**Auth:** `Bearer <access_token>` — rol `admin`

**Path params:** `id` — ID del artículo.

**Request body:** ninguno.

**Response `200`:** envelope con `ArticleOut` actualizado.

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |
| `403` | Rol no es `admin` |
| `404` | Artículo no encontrado |

---

### DELETE /academy/articles/{id}

Elimina un artículo permanentemente.

**Auth:** `Bearer <access_token>` — rol `admin`

**Path params:** `id` — ID del artículo.

**Response:** `204 No Content`

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |
| `403` | Rol no es `admin` |
| `404` | Artículo no encontrado |

---

## 8. Form

Prefijo: `/api/v1/form`

Métricas de **estado de forma** sincronizadas desde Intervals.icu (y Garmin para `resting_hr` cuando está conectado): CTL, ATL, TSB, HRV, FC en reposo. Ver módulo en [`docs/modules/form.md`](modules/form.md).

---

### GET /form/summary

Resumen actual: últimos valores de CTL/ATL/TSB/HRV/RHR + medias móviles 7 días para HRV y RHR.

**Auth:** `Bearer <access_token>` — cualquier rol

**Response `200`:**

```json
{
  "data": {
    "date": "2026-05-17",
    "ctl": 65.3, "atl": 48.1, "tsb": 17.2,
    "hrv": 58.4, "resting_hr": 48,
    "hrv_rolling7": 56.2, "rhr_rolling7": 49.1
  },
  "error": null
}
```

Si no hay datos, todos los campos vienen `null`.

---

### GET /form/timeline

Serie diaria de form records ordenada por fecha **desc**.

**Auth:** `Bearer <access_token>` — cualquier rol

**Query params:**

| Param | Tipo | Default | Rango |
|---|---|---|---|
| `days` | int \| null | null | 1–3650. Si se omite, devuelve todo el histórico almacenado. |

**Response `200`:**

```json
{
  "data": [
    {
      "date": "2026-05-17", "source": "intervals_icu",
      "ctl": 65.3, "atl": 48.1, "tsb": 17.2,
      "hrv": 58.4, "resting_hr": 48,
      "synced_at": "..."
    }
  ],
  "error": null
}
```

**Nota:** El almacenamiento es ilimitado — `days` solo restringe el tamaño de la respuesta, no lo que hay guardado.

---

### GET /form/power-curve

Mejor potencia media (W) para cada duración estándar, calculada sobre todas las `activity_streams` del usuario. Incluye analítica `ppu` (primer umbral de potencia) estimada con el modelo híbrido v2.

**Auth:** `Bearer <access_token>` — cualquier rol

**Response `200`:**

```json
{
  "data": {
    "curve": [
      { "duration_seconds": 60,   "label": "1 min",  "watts": 420.0, "date": "2026-05-02" },
      { "duration_seconds": 180,  "label": "3 min",  "watts": 380.5, "date": "2026-05-02" },
      { "duration_seconds": 300,  "label": "5 min",  "watts": 355.0, "date": "2026-04-21" },
      { "duration_seconds": 720,  "label": "12 min", "watts": 310.2, "date": "2026-03-18" },
      { "duration_seconds": 1200, "label": "20 min", "watts": 285.0, "date": "2026-03-18" }
    ],
    "ppu": {
      "watts": 214,
      "duration_seconds": 3600,
      "label": "60m",
      "ftp": 211,
      "aerobic_fraction": 0.9881,
      "model_duration_seconds": 3442,
      "model_watts": 214,
      "estimated_p_max": 886,
      "fit_r2": 0.96,
      "method": "hybrid-excess-decay-v2",
      "model_version": 2
    }
  },
  "error": null
}
```

**Nota:** `curve[].watts` es `null` cuando no hay streams almacenados con canal `watts`/`power` de longitud suficiente. El cálculo usa ventana deslizante (rolling mean) sobre los datos por segundo. `ppu` puede ser `null` si faltan suficientes puntos útiles o una referencia razonable de FTP.

---

### GET /form/{user_id}/summary

Admin: resumen de un atleta.

**Auth:** `Bearer <access_token>` — rol `admin`

---

### GET /form/{user_id}/timeline

Admin: serie diaria de un atleta.

**Auth:** `Bearer <access_token>` — rol `admin`
**Query params:** igual que `GET /form/timeline`.

---

### GET /form/{user_id}/power-curve

Admin: curva de potencia de un atleta.

**Auth:** `Bearer <access_token>` — rol `admin`
**Response:** igual que `GET /form/power-curve`.

---

## 9. Sleep

Prefijo: `/api/v1/sleep`

Datos nocturnos de sueño desde la integración Garmin Connect. Ver módulo en [`docs/modules/sleep.md`](modules/sleep.md).

> Sin Garmin conectado, los endpoints devuelven datos vacíos (status `200`, listas vacías o campos `null`).

---

### GET /sleep/summary

Última noche + medias móviles 7 días (horas totales, sleep score).

**Auth:** `Bearer <access_token>` — cualquier rol

**Response `200`:**

```json
{
  "data": {
    "date": "2026-05-17",
    "total_hours": 7.5, "deep_hours": 1.2, "rem_hours": 1.8,
    "sleep_score": 78,
    "avg_total_hours_7d": 7.3, "avg_score_7d": 75.2
  },
  "error": null
}
```

---

### GET /sleep/timeline

Serie nocturna ordenada por fecha **desc**.

**Auth:** `Bearer <access_token>` — cualquier rol

**Query params:**

| Param | Tipo | Default | Rango |
|---|---|---|---|
| `days` | int \| null | null | 1–3650 |

**Response `200`:**

```json
{
  "data": [
    {
      "date": "2026-05-17", "source": "garmin",
      "total_sleep_seconds": 27000,
      "deep_sleep_seconds": 4320, "rem_sleep_seconds": 6480, "light_sleep_seconds": 14400,
      "awake_count": 2,
      "avg_spo2": 96.5, "avg_heart_rate": 52, "avg_respiration": 14.2,
      "sleep_score": 78,
      "synced_at": "..."
    }
  ],
  "error": null
}
```

---

### GET /sleep/{user_id}/summary

Admin: resumen de sueño de un atleta.

**Auth:** `Bearer <access_token>` — rol `admin`

---

### GET /sleep/{user_id}/timeline

Admin: serie nocturna de un atleta.

**Auth:** `Bearer <access_token>` — rol `admin`
**Query params:** igual que `GET /sleep/timeline`.

---

## 10. Stress Tests

**Prefijo:** `/api/v1/stress-tests`

Pruebas de esfuerzo con series temporales cargadas desde CSV o Excel. Ver documentación detallada del módulo en [`docs/modules/stress_tests.md`](modules/stress_tests.md).

### Tipos comunes

#### `StressTestOut`

```typescript
{
  id:               number;
  user_id:          number;
  name:             string;
  test_type:        "ramp" | "step" | "incremental" | "field" | "custom";
  date:             string;           // "YYYY-MM-DD"
  notes:            string | null;
  expected_values:  ExpectedValueItem[];
  column_meta:      Record<string, { label: string; unit: string | null }>;
  file_name:        string | null;
  point_count:      number;
  created_at:       string;
  updated_at:       string;
}
```

#### `ExpectedValueItem`

```typescript
{ key: string; label: string; value: number; unit: string | null }
```

#### `DataPointOut`

```typescript
{ id: number; elapsed_seconds: number; values: Record<string, number>; seq: number }
```

#### `StressTestDetailOut` (extiende `StressTestOut`)

```typescript
{ ...StressTestOut; data_points: DataPointOut[]; columns: string[] }
```

---

### GET /stress-tests

Lista paginada de tests propios del atleta autenticado.

**Auth:** cualquier rol · **Query params:** `page` (default 1) · `per_page` (default 20, max 100)

**Response 200:**
```json
{
  "data": [{ "...StressTestOut": "..." }],
  "meta": { "total": 2, "page": 1, "per_page": 20 },
  "error": null
}
```

---

### POST /stress-tests/upload

Carga una nueva prueba de esfuerzo desde un fichero CSV o Excel.

**Auth:** cualquier rol · **Content-Type:** `multipart/form-data`

**Form fields:**

| Campo | Tipo | Requerido | Descripción |
|---|---|---|---|
| `file` | File | ✓ | Fichero CSV, XLSX o XLS |
| `name` | string | ✓ | Nombre de la prueba |
| `test_type` | string | — | `ramp` \| `step` \| `incremental` \| `field` \| `custom` (default `custom`) |
| `date` | string | — | ISO date `YYYY-MM-DD` (default: hoy) |
| `notes` | string | — | Notas libres |
| `expected_values` | string | — | JSON string: array de `ExpectedValueItem` |
| `time_column` | string | — | Nombre de la columna de tiempo; si se omite, se auto-detecta |
| `header_row` | int | — | Número de fila de cabecera (1-based, default 1) |

**Response 201:**
```json
{ "data": { "...StressTestOut": "..." }, "error": null }
```

**Errores:**
- `422` — extensión de fichero no soportada, fichero sin cabeceras, columna de tiempo no encontrada, sin filas de datos válidas, `expected_values` JSON inválido

---

### GET /stress-tests/{test_id}

Devuelve el detalle completo de un test propio, incluyendo todos los data points y la lista de columnas de datos.

**Auth:** cualquier rol (solo puede acceder al propio test)

**Response 200:**
```json
{ "data": { "...StressTestDetailOut": "..." }, "error": null }
```

**Errores:**
- `404` — test no encontrado o no pertenece al usuario autenticado

---

### PATCH /stress-tests/{test_id}

Actualiza los metadatos de un test propio. Los data points no se modifican (para cambiar los datos hay que eliminar y volver a subir).

**Auth:** cualquier rol (solo el propietario)

**Body:**
```json
{
  "name": "Ramp Test revisado",
  "test_type": "ramp",
  "date": "2026-05-10",
  "notes": "Condiciones actualizadas",
  "expected_values": [
    { "key": "ftp_estimate", "label": "FTP Estimate", "value": 320, "unit": "W" }
  ],
  "column_meta": {
    "power": { "label": "Potencia", "unit": "W" },
    "heart_rate": { "label": "FC", "unit": "ppm" }
  }
}
```

Todos los campos son opcionales. Solo se actualizan los campos presentes.

**Response 200:**
```json
{ "data": { "...StressTestOut": "..." }, "error": null }
```

**Errores:**
- `404` — test no encontrado o no pertenece al usuario autenticado

---

### DELETE /stress-tests/{test_id}

Elimina un test y todos sus data points (CASCADE).

**Auth:** cualquier rol (solo el propietario)

**Response:** `204 No Content`

**Errores:**
- `404` — test no encontrado o no pertenece al usuario autenticado

---

### GET /stress-tests/athlete/{user_id}

Lista paginada de tests de un atleta específico.

**Auth:** `admin` · **Query params:** `page` · `per_page`

**Response 200:**
```json
{
  "data": [{ "...StressTestOut": "..." }],
  "meta": { "total": 2, "page": 1, "per_page": 20 },
  "error": null
}
```

---

### GET /stress-tests/athlete/{user_id}/{test_id}

Detalle completo de un test de un atleta específico, incluyendo todos los data points.

**Auth:** `admin`

**Response 200:**
```json
{ "data": { "...StressTestDetailOut": "..." }, "error": null }
```

**Errores:**
- `404` — test no encontrado o no pertenece al `user_id` indicado

---

## 11. Reports

**Prefijo:** `/api/v1/reports`

Generación de informes PDF on-demand. Ver documentación completa en [`docs/modules/reports.md`](modules/reports.md).

> Nota: este es el módulo 11 en el índice (renumerado tras añadir Academy en la sección 7).

Todos los endpoints devuelven `Content-Type: application/pdf` con cabecera `Content-Disposition: attachment; filename="<nombre>.pdf"`.

### Endpoints propios (cualquier rol autenticado)

| Método | Ruta | Query params | Descripción |
|---|---|---|---|
| `GET` | `/reports/training/overview` | `days` (7–365, default 90) | Resumen de entrenamiento |
| `GET` | `/reports/training/activity/{activity_id}` | — | Detalle de una actividad |
| `GET` | `/reports/form/fitness` | `days` (7–730, default 90) | Estado de forma (PMC) |
| `GET` | `/reports/sleep` | `days` (7–365, default 30) | Sueño y recuperación |
| `GET` | `/reports/wellness` | `days` (7–365, default 30) | Seguimiento y peso |

### Endpoints admin (role = `admin`)

| Método | Ruta | Descripción |
|---|---|---|
| `GET` | `/reports/training/overview/{user_id}` | Resumen de entrenamiento de un atleta |
| `GET` | `/reports/training/activity/{user_id}/{activity_id}` | Detalle de actividad de un atleta |
| `GET` | `/reports/form/fitness/{user_id}` | Estado de forma de un atleta |
| `GET` | `/reports/sleep/{user_id}` | Sueño de un atleta |
| `GET` | `/reports/wellness/{user_id}` | Seguimiento de un atleta |

### Historial de informes

Cada llamada a un endpoint de generación registra automáticamente una fila en la tabla `report_log`.

#### GET /reports/history

Devuelve los últimos 50 informes generados por el usuario autenticado.

**Auth:** `Bearer <access_token>` — cualquier rol

**Response `200`:**

```json
{
  "data": [
    {
      "id": 12,
      "report_type": "training_overview",
      "period_days": 90,
      "activity_id": null,
      "generated_at": "2026-05-18T10:30:00+00:00"
    },
    {
      "id": 11,
      "report_type": "activity_detail",
      "period_days": null,
      "activity_id": 847,
      "generated_at": "2026-05-17T15:12:00+00:00"
    }
  ]
}
```

**Campos:**

| Campo | Tipo | Descripción |
|---|---|---|
| `id` | int | ID del registro |
| `report_type` | string | `training_overview` \| `activity_detail` \| `fitness` \| `sleep` \| `wellness` |
| `period_days` | int \| null | Días del período; `null` para `activity_detail` |
| `activity_id` | int \| null | ID de actividad; solo presente para `activity_detail` |
| `generated_at` | string (ISO 8601) | Timestamp de generación |

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |

---

#### GET /reports/history/{user_id}

Admin: devuelve los últimos 50 informes generados para un atleta específico.

**Auth:** `Bearer <access_token>` — rol `admin`

**Path params:**

| Param | Tipo | Descripción |
|---|---|---|
| `user_id` | int | ID del usuario objetivo |

**Response `200`:** misma forma que `GET /reports/history`.

**Errores:**

| Código | Condición |
|---|---|
| `401` | Token ausente o inválido |
| `403` | Rol no es `admin` |

---

## Apéndice: Checklist de mantenimiento por sprint

Al cerrar cada sprint, verificar que este documento refleja la realidad del código:

- [ ] Todos los `@router.get/post/patch/delete` de los módulos nuevos tienen su sección aquí
- [ ] Cambios en schemas Pydantic (campos nuevos, tipos modificados) actualizados en las tablas
- [ ] Nuevas features en `UserPermission.features` documentadas en la tabla de features
- [ ] Nuevos tipos compartidos añadidos al apéndice
- [ ] Los endpoints eliminados o renombrados han sido retirados del índice y de su sección

**Estado de implementación por módulo:**

| Módulo | Sprint | Prefijo | Estado |
|---|---|---|---|
| Auth | 1 | `/api/v1/auth` | ✅ Implementado (sección 3) |
| Athletes | 2 | `/api/v1/athletes` | ✅ Implementado (sección 4) |
| Integrations (Garmin, intervals.icu) | 3–4 | `/api/v1/integrations` | ✅ Implementado (sección 5) |
| Wellness (encuesta + peso + comentarios + factores) | 5 | `/api/v1/wellness` | ✅ Implementado (sección 6) |
| Stress Tests | 6 | `/api/v1/stress-tests` | ✅ Implementado (sección 10) |
| Training Dashboard | 7 | endpoints en `/api/v1/integrations` | ✅ Implementado — frontend en `/training` |
| Form (CTL/ATL/TSB/HRV/RHR) | 7–8 | `/api/v1/form` | ✅ Implementado (sección 8) |
| Sleep | 8 | `/api/v1/sleep` | ✅ Implementado (sección 9) |
| Reports | 9–10 | `/api/v1/reports` | ✅ Implementado (sección 11) |
| Academy | 11 | `/api/v1/academy` | ✅ Implementado (sección 7) |
| Measurements | — | `/api/v1/measurements` | ✅ Implementado (sección 12) |
| Content Ingestion Pipeline | 12 | `/api/v1/content` | Pendiente |
| AI Article Generation | 13 | `/api/v1/ai` | Pendiente |
| AI / Chatbot | 15 | `/api/v1/chat` | Pendiente |
| Telegram bot | 16 | webhooks externos, sin prefijo REST | Pendiente |

---

## 12. Measurements — `/api/v1/measurements`

Permite definir tipos de medición con campos libres (JSONB) y registrar instancias de esas mediciones. Cada definición pertenece al usuario; las entradas tienen marca de tiempo configurable.

### DB Schema

**`measurement_definitions`**

| Columna | Tipo | Descripción |
|---|---|---|
| id | integer PK | |
| user_id | integer FK → users | CASCADE DELETE |
| name | varchar(200) | Nombre de la definición |
| description | text | Descripción opcional |
| color | varchar(20) | Color hex, p.ej. `#3b82f6` |
| fields | JSONB | `[{key, label, unit, sort_order}]` |
| created_at / updated_at | timestamptz | |

**`measurement_entries`**

| Columna | Tipo | Descripción |
|---|---|---|
| id | integer PK | |
| user_id | integer FK → users | CASCADE DELETE |
| definition_id | integer FK → measurement_definitions | CASCADE DELETE |
| measured_at | timestamptz | Cuándo se tomó la medición (configurable, default = now()) |
| notes | text | Notas opcionales |
| values | JSONB | `{field_key: numeric_value}` |
| created_at | timestamptz | |

### Endpoints — propios

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/measurements/definitions` | Lista todas las definiciones del usuario autenticado |
| POST | `/measurements/definitions` | Crea una nueva definición (201) |
| PATCH | `/measurements/definitions/{def_id}` | Actualiza nombre, descripción, color o campos |
| DELETE | `/measurements/definitions/{def_id}` | Borra definición y todos sus registros (204) |
| GET | `/measurements/entries` | Lista registros, newest first (filtros: definition_id, days, page, per_page) |
| POST | `/measurements/entries` | Registra una nueva medición (201) |
| DELETE | `/measurements/entries/{entry_id}` | Borra un registro (204) |

### Endpoints — admin

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/measurements/{user_id}/definitions` | Definiciones de cualquier atleta |
| GET | `/measurements/{user_id}/entries` | Registros de cualquier atleta |

### Schemas

**`MeasurementDefinitionIn`** (POST body):
```json
{
  "name": "Medidas corporales",
  "description": "Perimetrías mensuales",
  "color": "#3b82f6",
  "fields": [
    {"key": "pecho", "label": "Pecho", "unit": "cm", "sort_order": 0},
    {"key": "cintura", "label": "Cintura", "unit": "cm", "sort_order": 1}
  ]
}
```

**`MeasurementDefinitionUpdate`** (PATCH body — todos los campos son opcionales):
```json
{"name": "Medidas", "color": "#10b981"}
```

**`MeasurementEntryIn`** (POST body):
```json
{
  "definition_id": 1,
  "measured_at": "2026-06-15T08:30:00Z",
  "notes": "En ayunas",
  "values": {"pecho": 98.5, "cintura": 82.0}
}
```

`measured_at` es opcional — si se omite, el backend usa `utcnow()`.

**`MeasurementEntryOut`** (respuesta):
```json
{
  "id": 42,
  "user_id": 1,
  "definition_id": 1,
  "definition_name": "Medidas corporales",
  "measured_at": "2026-06-15T08:30:00Z",
  "notes": "En ayunas",
  "values": {"pecho": 98.5, "cintura": 82.0},
  "fields": [
    {"key": "pecho", "label": "Pecho", "unit": "cm", "sort_order": 0},
    {"key": "cintura", "label": "Cintura", "unit": "cm", "sort_order": 1}
  ],
  "created_at": "2026-06-15T08:31:05Z"
}
```

**Respuesta paginada de entradas** (`GET /entries`):
```json
{
  "data": [...],
  "meta": {"total": 12, "page": 1, "per_page": 100},
  "error": null
}
```

---

## Calendario único (planificación)

Endpoints del calendario unificado: actividades reales + entrenamientos programados
en Garmin, TSS planificado, detalle serie a serie y previsión de forma.

### GET /integrations/scheduled-workouts

Entrenamientos programados en el calendario de Garmin enriquecidos con
`planned_tss`. Aplica los overrides locales de "movido/borrado".

| Query | Tipo | Default | Descripción |
|---|---|---|---|
| `days_ahead` | int (1–365) | 60 | Días hacia delante |
| `athlete_id` | int | — | Atleta (admin/coach con acceso) |

```json
{
  "data": [
    {
      "date": "2026-11-19",
      "title": "4x8 min Z4",
      "item_type": "scheduledworkout",
      "workout_id": "1234567890",
      "activity_type": "cycling",
      "duration_seconds": 3600,
      "distance_meters": null,
      "planned_tss": 85.0
    }
  ],
  "meta": {},
  "error": null
}
```

### GET /integrations/garmin-workouts/{workout_id}

Detalle normalizado del workout. Parsea `raw_payload` (formato propio o
`workoutSegments → workoutSteps` de Garmin) y devuelve `steps: []` si no hay
definición, sin error.

```json
{
  "data": {
    "workout_id": "1234567890",
    "name": "4x8 min Z4",
    "sport_type": "cycling",
    "estimated_duration_seconds": 3600,
    "planned_tss": 85.0,
    "steps_available": true,
    "steps": [
      {"kind": "warmup", "repetitions": 1, "duration_seconds": 600, "target_type": "power_zone", "zone": 2, "watts_low": null, "watts_high": null, "label": "Calentamiento 10' Z2"},
      {"kind": "interval", "repetitions": 4, "duration_seconds": 480, "target_type": "power_zone", "zone": 4, "watts_low": null, "watts_high": null, "label": "4× Trabajo 8' Z4"},
      {"kind": "recovery", "repetitions": 4, "duration_seconds": 240, "target_type": "power_zone", "zone": 1, "watts_low": null, "watts_high": null, "label": "4× Recuperación 4' Z1"},
      {"kind": "cooldown", "repetitions": 1, "duration_seconds": 600, "target_type": "no_target", "zone": null, "watts_low": null, "watts_high": null, "label": "Enfriamiento 10'"}
    ]
  },
  "meta": {},
  "error": null
}
```

### PATCH /integrations/garmin-workouts/{workout_id}

Fija el TSS objetivo. Si el workout no existe en local (planes de Garmin), crea
una fila de seguimiento mínima.

```json
{ "planned_tss": 85, "name": "4x8 min Z4" }
```

Devuelve el workout con `planned_tss` (`null` para borrarlo).

### DELETE /integrations/scheduled-workouts?workout_id=...&date=YYYY-MM-DD

Quita el entrenamiento del calendario. Intenta desprogramar en Garmin
(`workout-service/schedule/{id}/{date}`); si Garmin no lo permite, lo oculta
solo en local (`scheduled_workout_overrides`).

```json
{ "data": {"workout_id": "1234567890", "date": "2026-11-19", "hidden": true, "garmin_removed": false}, "meta": {}, "error": null }
```

### POST /integrations/scheduled-workouts/move

Mueve un entrenamiento: programa en la fecha nueva en Garmin + oculta la fecha
original en local.

```json
{ "workout_id": "1234567890", "from_date": "2026-11-19", "to_date": "2026-11-21" }
```

### GET /integrations/forecast?days=21

Previsión diaria de CTL/ATL/TSB. Parte del último `wellness_records` con
CTL/ATL; si no existe, reconstruye desde cero con el TSS real de los últimos
120 días. Días futuros usan el `planned_tss` (0 si no hay).

```json
{
  "data": [
    {"date": "2026-11-17", "planned_tss": 0.0, "actual_tss": 45.0, "ctl": 71.2, "atl": 58.9, "tsb": 12.3},
    {"date": "2026-11-18", "planned_tss": 85.0, "actual_tss": 0.0, "ctl": 71.5, "atl": 62.6, "tsb": 8.9}
  ],
  "meta": {},
  "error": null
}
```
