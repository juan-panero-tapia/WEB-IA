#!/usr/bin/env bash
# Configura el envío de correo (Google Workspace) en la plataforma.
# Uso: sudo bash setup-smtp.sh
set -euo pipefail
cd "$(dirname "$0")"

if [ ! -f .env ]; then echo "ERROR: no encuentro .env en $(pwd)"; exit 1; fi

echo "Cuenta remitente configurada:"
grep -E '^SMTP_(USER|FROM|FROM_NAME|HOST|PORT)=' .env || true
echo

read -rsp "Contraseña de aplicación de Google (16 caracteres, no se muestra): " APP; echo
APP="${APP// /}"
if [ "${#APP}" -lt 12 ]; then echo "ERROR: la contraseña de aplicación tiene 16 caracteres."; exit 1; fi

python3 - "$APP" <<'PY'
import re, sys
p = '.env'
s = open(p).read()
pw = sys.argv[1]
if re.search(r'^SMTP_PASSWORD=.*$', s, flags=re.M):
    s = re.sub(r'^SMTP_PASSWORD=.*$', 'SMTP_PASSWORD=' + pw, s, flags=re.M)
else:
    s = s.rstrip('\n') + '\nSMTP_PASSWORD=' + pw + '\n'
open(p, 'w').write(s)
print("SMTP_PASSWORD escrito en .env")
PY
unset APP
chmod 600 .env

echo "==> Recreando backend para que lea el .env"
COMPOSE=podman-compose
command -v podman-compose >/dev/null 2>&1 || COMPOSE="podman compose"
$COMPOSE up -d --force-recreate backend celery-worker celery-beat

echo "==> Esperando al backend"
for i in $(seq 1 20); do
  curl -sf http://localhost:8080/api/v1/health >/dev/null 2>&1 && break
  sleep 2
done
curl -s http://localhost:8080/api/v1/health; echo
echo "Listo. Verificación del estado del correo: GET /api/v1/notifications/email/status"
