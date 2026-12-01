# Flujo de trabajo — Entorno de desarrollo

Esta guía explica cómo levantar un entorno completo de desarrollo con datos de prueba, cómo trabajar con él durante el día a día, y cómo pasar a una instancia 100% limpia para producción.

---

## Índice

1. [Arrancar el entorno de desarrollo](#1-arrancar-el-entorno-de-desarrollo)
2. [Aplicar migraciones](#2-aplicar-migraciones)
3. [Poblar la base de datos con datos de prueba (seed)](#3-poblar-la-base-de-datos-con-datos-de-prueba-seed)
4. [Usuarios de prueba disponibles](#4-usuarios-de-prueba-disponibles)
5. [Flujo de trabajo diario](#5-flujo-de-trabajo-diario)
6. [Resetear el entorno de desarrollo](#6-resetear-el-entorno-de-desarrollo)
7. [Añadir datos de prueba para sprints futuros](#7-añadir-datos-de-prueba-para-sprints-futuros)
8. [Pasar a producción: instancia limpia](#8-pasar-a-producción-instancia-limpia)

---

## 1. Arrancar el entorno de desarrollo

```bash
# Primera vez: copiar el archivo de variables de entorno
cp .env.example .env

# Editar .env: como mínimo, cambiar SECRET_KEY
python3 -c "import secrets; print(secrets.token_hex(32))"
# → pegar el resultado en SECRET_KEY en .env

# Arrancar todos los servicios
docker compose -f docker-compose.dev.yml up
```

Cuando todos los contenedores estén healthy, tendrás:

| Servicio | URL | Notas |
|---|---|---|
| Frontend | http://localhost:3000 | Vite con hot reload |
| Backend API | http://localhost:8000/api/v1 | FastAPI con --reload |
| Swagger UI | http://localhost:8000/api/docs | Docs interactivos |
| PostgreSQL | localhost:5432 | Usuario/pass según .env |
| Redis | localhost:6379 | — |
| MinIO API | localhost:9000 | S3 compatible |
| MinIO Console | localhost:9001 | admin / contraseña del .env |

---

## 2. Aplicar migraciones

Cada vez que arranques el entorno por primera vez, o después de un `git pull` que incluya nuevas migraciones:

```bash
docker compose -f docker-compose.dev.yml exec backend alembic upgrade head
```

Verifica el estado actual de las migraciones en cualquier momento:

```bash
docker compose -f docker-compose.dev.yml exec backend alembic current
docker compose -f docker-compose.dev.yml exec backend alembic history --verbose
```

---

## 3. Poblar la base de datos con datos de prueba (seed)

Con el entorno arrancado y las migraciones aplicadas, ejecuta el script de seed:

```bash
docker compose -f docker-compose.dev.yml exec backend python scripts/seed_dev.py
```

Salida esperada:

```
── Athletic Performance Platform · Dev Seed ──────────────────

Admins:
  ✓ admin@example.com (primary dev admin) — created
  ✓ admin2@example.com (secondary dev admin) — created

Athletes:
  ✓ prueba1@example.com (athlete 1) — created
  ✓ prueba2@example.com (athlete 2) — created
  ✓ prueba3@example.com (athlete 3) — created
  ✓ prueba4@example.com (athlete 4) — created
  ✓ prueba5@example.com (athlete 5) — created

Recovery:
  ✓ wellness_config — 6 default fields created
  ✓ weight_entries  — 7 entries for prueba1@example.com
  ✓ wellness_entries — 7 entries for prueba1@example.com

Stress Tests:
  ✓ 2 stress tests seeded for prueba1@example.com

Done — 7 users created, 0 already existed.

Dev credentials:
  Admin   → admin@example.com   / Admin1234!
  Athlete → prueba1@example.com / Prueba1234!
```

El script es **idempotente**: ejecutarlo dos veces no genera duplicados. Los registros existentes se mantienen intactos.

---

## 4. Usuarios de prueba disponibles

### Administradores

| Email | Contraseña | Uso |
|---|---|---|
| `admin@example.com` | `Admin1234!` | Admin principal — para probar flujos de gestión |
| `admin2@example.com` | `Admin1234!` | Admin secundario — para probar vistas multi-usuario |

### Atletas

| Email | Contraseña | Uso |
|---|---|---|
| `prueba1@example.com` | `Prueba1234!` | Atleta con datos completos (conforme avancen sprints) |
| `prueba2@example.com` | `Prueba1234!` | Atleta con datos parciales |
| `prueba3@example.com` | `Prueba1234!` | Atleta sin datos (para probar estados vacíos) |
| `prueba4@example.com` | `Prueba1234!` | Libre — úsalo para pruebas puntuales |
| `prueba5@example.com` | `Prueba1234!` | Libre — úsalo para pruebas puntuales |

> **Convención:** todos los correos de prueba usan el dominio `@example.com`. Esto los hace visualmente distintos de usuarios reales y facilita filtrarlos o eliminarlos si alguna vez se mezclan entornos.

---

## 5. Flujo de trabajo diario

### Arrancar el entorno

```bash
docker compose -f docker-compose.dev.yml up
```

Si los contenedores ya existen (no es la primera vez), esto simplemente los arranca. No borra datos.

### Trabajar con la API desde Swagger

Ve a http://localhost:8000/api/docs, haz clic en **Authorize** (candado arriba a la derecha), y pega el `access_token` que obtengas de:

```bash
curl -s -X POST http://localhost:8000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@example.com","password":"Admin1234!"}' | python3 -m json.tool
```

### Conectar a la base de datos directamente

```bash
# Shell de PostgreSQL
docker compose -f docker-compose.dev.yml exec postgres \
  psql -U cycling cycling_platform

# Desde una herramienta GUI (TablePlus, DBeaver, etc.)
host:     localhost
port:     5432
database: cycling_platform  (según tu .env)
user:     cycling            (según tu .env)
password: changeme           (según tu .env)
```

### Inspeccionar Redis

```bash
docker compose -f docker-compose.dev.yml exec redis redis-cli
> KEYS *
> FLUSHALL   # limpia toda la caché (solo en dev)
```

### Ver logs en tiempo real

```bash
# Todos los servicios
docker compose -f docker-compose.dev.yml logs -f

# Solo el backend
docker compose -f docker-compose.dev.yml logs -f backend

# Solo Celery
docker compose -f docker-compose.dev.yml logs -f celery-worker
```

### Crear migraciones nuevas (cuando cambies un modelo)

```bash
# Alembic detecta los cambios en los modelos automáticamente
docker compose -f docker-compose.dev.yml exec backend \
  alembic revision --autogenerate -m "descripcion_del_cambio"

# Revisa siempre el archivo generado antes de aplicarlo
# está en backend/alembic/versions/

# Aplica la migración
docker compose -f docker-compose.dev.yml exec backend alembic upgrade head
```

### Parar el entorno sin borrar datos

```bash
docker compose -f docker-compose.dev.yml down
# Los volúmenes (postgres_data_dev, minio_data_dev) se conservan
```

---

## 6. Resetear el entorno de desarrollo

Tienes tres niveles de reset según lo que necesites:

### Nivel 1 — Solo borrar datos (mantener el esquema)

Útil cuando quieres volver a un estado limpio sin reconstruir nada:

```bash
docker compose -f docker-compose.dev.yml exec backend python scripts/wipe_dev.py
# Pedirá confirmación: escribe "yes"

# Después vuelves a poblar con seed:
docker compose -f docker-compose.dev.yml exec backend python scripts/seed_dev.py
```

### Nivel 2 — Borrar schema y datos (recrear desde migraciones)

```bash
# Bajar a la migración cero (borra todas las tablas)
docker compose -f docker-compose.dev.yml exec backend alembic downgrade base

# Volver a crear todo el schema
docker compose -f docker-compose.dev.yml exec backend alembic upgrade head

# Poblar con seed
docker compose -f docker-compose.dev.yml exec backend python scripts/seed_dev.py
```

### Nivel 3 — Reset total (borrar volúmenes Docker)

El más drástico. Útil si el volumen está corrupto o quieres empezar desde absolutamente cero:

```bash
# Para todos los servicios y borra volúmenes
docker compose -f docker-compose.dev.yml down -v

# Vuelve a arrancar (recreará la DB vacía)
docker compose -f docker-compose.dev.yml up

# Aplica migraciones y seed
docker compose -f docker-compose.dev.yml exec backend alembic upgrade head
docker compose -f docker-compose.dev.yml exec backend python scripts/seed_dev.py
```

> **Importante:** `-v` borra los volúmenes nombrados `postgres_data_dev` y `minio_data_dev`. Esto es irreversible. Los volúmenes de producción (`postgres_data`, `minio_data`) son distintos y no se ven afectados.

---

## 7. Añadir datos de prueba para sprints futuros

Conforme avancen los sprints, añade los datos de prueba correspondientes al script `backend/scripts/seed_dev.py`. Sigue la misma estructura: una lista de dicts por tipo de entidad + una función `upsert_*` idempotente.

**Ejemplo — Sprint 2 (AthleteProfile):**

```python
# En seed_dev.py, añadir después de crear los users:

from app.modules.athletes.models import AthleteProfile

ATHLETE_PROFILES = [
    {"email": "prueba1@example.com", "first_name": "Carlos", "last_name": "Prueba", "birth_year": 1990},
    {"email": "prueba2@example.com", "first_name": "Ana",    "last_name": "Prueba", "birth_year": 1995},
]

async def seed_profiles(db):
    for entry in ATHLETE_PROFILES:
        user_result = await db.execute(select(User).where(User.email == entry["email"]))
        user = user_result.scalar_one()
        existing = await db.execute(
            select(AthleteProfile).where(AthleteProfile.user_id == user.id)
        )
        if existing.scalar_one_or_none():
            continue
        db.add(AthleteProfile(user_id=user.id, **{k: v for k, v in entry.items() if k != "email"}))
        print(f"  ✓ Profile for {entry['email']}")
```

También añade la tabla correspondiente al listado en `wipe_dev.py` para que el reset funcione correctamente:

```python
# En wipe_dev.py, TABLES_IN_ORDER:
"athlete_profiles",  # antes de "users"
```

---

## 8. Pasar a producción: instancia limpia

El entorno de desarrollo y el de producción son completamente independientes:

| Aspecto | Desarrollo | Producción |
|---|---|---|
| Compose file | `docker-compose.dev.yml` | `docker-compose.yml` |
| Volumen DB | `postgres_data_dev` | `postgres_data` |
| Volumen MinIO | `minio_data_dev` | `minio_data` |
| Backend | `uvicorn --reload` | `gunicorn` (4 workers) |
| Frontend | Vite dev server | Nginx con build estático |
| Proxy | Ninguno (Vite proxea `/api`) | Nginx externo |
| ENVIRONMENT | `development` | `production` |

No hay ningún dato que pase automáticamente de dev a producción. Son volúmenes y redes Docker distintos.

### Checklist de despliegue en producción

**Paso 1 — Preparar el servidor**

```bash
# En el servidor de producción:
git clone <repo-url> cycling-platform
cd cycling-platform
```

**Paso 2 — Configurar el entorno de producción**

```bash
cp .env.example .env
```

Editar `.env` con valores reales. Checklist de variables críticas:

```bash
# OBLIGATORIO cambiar:
SECRET_KEY=<64 caracteres aleatorios>
POSTGRES_PASSWORD=<contraseña fuerte>
MINIO_ROOT_PASSWORD=<contraseña fuerte>
ANTHROPIC_API_KEY=<tu clave real>
ENVIRONMENT=production
BACKEND_CORS_ORIGINS=https://tudominio.com

# Rellenar si usas bots:
TELEGRAM_BOT_TOKEN=
WHATSAPP_API_TOKEN=
WHATSAPP_PHONE_NUMBER_ID=
```

Generar el `SECRET_KEY`:
```bash
python3 -c "import secrets; print(secrets.token_hex(32))"
```

**Paso 3 — Construir y arrancar**

```bash
docker compose up -d --build
```

Esto arranca todos los servicios en producción (postgres, redis, backend, celery-worker, celery-beat, frontend, nginx, minio). El flag `--build` garantiza que las imágenes reflejen el código actual.

**Paso 4 — Aplicar migraciones**

```bash
docker compose exec backend alembic upgrade head
```

En este punto, la base de datos está completamente vacía. No hay ningún usuario de prueba.

**Paso 5 — Crear el primer admin real**

```bash
docker compose exec backend python3 - <<'EOF'
import asyncio
from app.core.auth import hash_password
from app.core.database import AsyncSessionLocal
from app.modules.auth.models import User, UserRole

async def main():
    email = input("Email del admin: ").strip()
    password = input("Contraseña: ").strip()
    async with AsyncSessionLocal() as db:
        user = User(
            email=email,
            hashed_password=hash_password(password),
            role=UserRole.admin,
        )
        db.add(user)
        await db.commit()
        print(f"\n✓ Admin creado: {user.email} (id={user.id})\n")

asyncio.run(main())
EOF
```

**Paso 6 — Verificar**

```bash
# Health check
curl https://tudominio.com/api/v1/health
# → {"status": "ok"}

# Login con el admin recién creado
curl -s -X POST https://tudominio.com/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"tu@email.com","password":"tucontraseña"}' | python3 -m json.tool
```

**Paso 7 — Confirmar que no hay datos de prueba**

```bash
docker compose exec postgres psql -U cycling cycling_platform \
  -c "SELECT id, email, role FROM users ORDER BY id;"
```

Solo deben aparecer los admins que hayas creado en el paso 5. Si ves correos `@example.com`, algo salió mal (mezclaste volúmenes). En ese caso:

```bash
# Para y borra todo
docker compose down -v

# Vuelve al paso 3
```

### Actualizaciones posteriores en producción

Para cada deploy de código nuevo:

```bash
git pull

# Reconstruir imágenes con los cambios
docker compose up -d --build

# Si hay nuevas migraciones
docker compose exec backend alembic upgrade head
```

Celery workers se reinician automáticamente con `up -d --build` gracias a `restart: unless-stopped`.

### Rollback de una migración en producción

Si una migración causó un problema:

```bash
# Ver el ID de la migración anterior
docker compose exec backend alembic history

# Retroceder una versión
docker compose exec backend alembic downgrade -1
```

Sé muy cuidadoso con los downgrade en producción: si la migración eliminó columnas, el downgrade no puede recuperar los datos.
