#!/usr/bin/env bash
# setup.sh — First-time setup for Juan Cycling Platform on Docker
set -e

PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
ENV_FILE="$PROJECT_DIR/.env"

echo "=== Juan Cycling Platform — Docker Setup ==="

# 1. Create .env from example if missing
if [ ! -f "$ENV_FILE" ]; then
    echo "[1/3] Creating .env from .env.example..."
    cp "$PROJECT_DIR/.env.example" "$ENV_FILE"
    # Generate a random SECRET_KEY
    SECRET=$(python3 -c "import secrets; print(secrets.token_hex(32))" 2>/dev/null || openssl rand -hex 32)
    sed -i "s/change-this-to-a-random-64-char-secret/$SECRET/" "$ENV_FILE"
    echo "      .env created. Edit it to set your passwords and API keys before continuing."
    echo ""
    echo "      Mandatory variables to review:"
    echo "        POSTGRES_PASSWORD, MINIO_ROOT_PASSWORD"
    echo "        ANTHROPIC_API_KEY (optional — AI features)"
    echo "        TELEGRAM_BOT_TOKEN (optional — notifications)"
    echo ""
    read -rp "      Press Enter when you have finished editing .env ..."
else
    echo "[1/3] .env already exists — skipping."
fi

# 2. Build images
echo "[2/3] Building Docker images (this may take a few minutes)..."
docker compose build

# 3. Start services
echo "[3/3] Starting services..."
docker compose up -d

echo ""
echo "=== Done! ==="
echo "Application is running at: http://localhost"
echo ""
echo "Default admin credentials after seed:"
echo "  Email:    roval@xfragil.org"
echo "  Password: Juanpa00"
echo ""
echo "Useful commands:"
echo "  docker compose logs -f          — follow all logs"
echo "  docker compose logs -f backend  — backend logs only"
echo "  docker compose down             — stop all services"
echo "  docker compose down -v          — stop and delete volumes (wipes database)"
echo "  ./backup.sh                     — export DB + env for migration"
echo "  ./restore.sh <backup_name>      — restore a previous backup"
