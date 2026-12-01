# Juan Cycling Platform — Podman Deployment Guide

## Requirements

| Tool | Minimum version |
|------|----------------|
| Podman | 4.0+ |
| Podman Compose | 1.0+ |

> **Note:** On Windows, initialize the Podman VM before the first deploy: `podman machine init` and `podman machine start`.

---

## Quick Start

```bash
# 1. Clone / copy the project folder to the target machine
# 2. Run the automated setup script
chmod +x setup.sh
./setup.sh
```

The script will:
- Create `.env` from `.env.example` with a randomly generated `SECRET_KEY`
- Build all application images
- Start all services

App will be available at **http://localhost**

---

## Manual Setup (step by step)

### 1. Configure environment

```bash
cp .env.example .env
```

Edit `.env` and set at minimum:

| Variable | Description |
|----------|-------------|
| `POSTGRES_PASSWORD` | Database password |
| `MINIO_ROOT_PASSWORD` | Object storage password |
| `SECRET_KEY` | JWT signing key (64 random chars) |
| `ANTHROPIC_API_KEY` | Optional — AI-based analysis |
| `TELEGRAM_BOT_TOKEN` | Optional — Telegram notifications |

Generate a secret key:
```bash
python3 -c "import secrets; print(secrets.token_hex(32))"
```

### 2. Build images

```bash
podman-compose build
```

### 3. Start services

```bash
podman-compose up -d
```

### 4. Verify

```bash
podman-compose ps
# All services should show status "Up" or "healthy"
```

---

## Services

| Service | Description | Port (internal) |
|---------|-------------|-----------------|
| `postgres` | PostgreSQL 16 database | 5432 |
| `redis` | Redis 7 task queue | 6379 |
| `minio` | MinIO object storage | 9000 / 9001 |
| `backend` | FastAPI application | 8000 |
| `celery-worker` | Async task worker | — |
| `celery-beat` | Scheduled tasks | — |
| `frontend` | React SPA (nginx) | 80 |
| `nginx` | Reverse proxy | **80 → host** |

Only port **80** is exposed to the host. All other services communicate on the internal Podman network.

---

## Initial Users (seed)

On first startup the backend automatically runs `seed.py` which creates two users:

| Role | Email | Password |
|------|-------|----------|
| Admin | `admin@admin.com` | `adminadmin` |
| Athlete | `juanpanero@gmail.com` | `changeme123` |

The seed is **idempotent** — re-running it (e.g. on container restart) will not duplicate or overwrite existing data.

> **Change both passwords** immediately after first login, especially on a public server.

To re-run the seed manually:
```bash
podman-compose exec backend python seed.py
```

---

## Database Migrations

Migrations run **automatically** when the `backend` container starts (via `entrypoint.sh`). No manual step needed.

To run migrations manually:
```bash
podman-compose exec backend alembic upgrade head
```

---

## Useful Commands

```bash
# Follow all logs
podman-compose logs -f

# Follow only backend logs
podman-compose logs -f backend

# Stop all services (data is preserved)
podman-compose down

# Stop and wipe all data (volumes)
podman-compose down -v

# Restart a single service
podman-compose restart backend

# Open a psql shell
podman-compose exec postgres psql -U cycling cycling_platform
```

---

## Updating

```bash
git pull                   # or copy new files
podman-compose build       # rebuild changed images
podman-compose up -d       # rolling restart (migrations run automatically)
```

---

## Ports

By default nginx listens on port **80**. To change it, edit the `ports` block for `nginx` in the main compose configuration:

```yaml
nginx:
  ports:
    - "8080:80"   # expose on host port 8080 instead
```

---

## Troubleshooting

### nginx exits immediately
Check service resolution and nginx logs inside the compose stack:

```bash
podman-compose logs nginx
```

### Backend fails with "could not connect to server"
Postgres healthcheck ensures the DB is ready before the backend starts. If it still fails, check `POSTGRES_HOST` in `.env` — it must be `postgres` (the compose service name).

### Migrations fail
```bash
podman-compose logs backend
```
Common causes: wrong `POSTGRES_*` vars in `.env`, or the `alembic/versions/` folder is missing from the image.
