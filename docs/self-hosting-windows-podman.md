# Self-hosting en Windows con Podman

Guía mínima para desplegar esta aplicación en una máquina Windows usando Podman, partiendo de cero (sin nada instalado).

Pensada para uso self-hosted personal, no para producción.

## 1. Requisitos previos (una sola vez)

```powershell
# WSL2 (necesario para Podman)
wsl --install
```

Reinicia Windows si lo pide.

Instala las herramientas:

```powershell
winget install -e --id Git.Git
winget install -e --id RedHat.Podman
winget install -e --id Python.Python.3.12
```

Cierra y vuelve a abrir PowerShell para que el PATH se refresque.

## 2. Inicializar Podman (una sola vez)

```powershell
podman machine init --cpus 4 --memory 4096 --disk-size 30
podman machine set --rootful
podman machine start
```

Comprueba que arrancó bien:

```powershell
podman info
```

Instala `podman-compose`:

```powershell
pip install podman-compose
```

## 3. Clonar el proyecto

```powershell
cd $HOME
git clone https://github.com/nicolasgarcia-dev/juan-cycling-platform.git
cd juan-cycling-platform
```

> **Importante:** el repo debe vivir bajo `C:\Users\<usuario>\...`. Otras unidades (D:, B:, etc.) no se montan dentro de la VM de Podman por defecto, y los bind mounts del compose fallarán.

## 4. Configurar `.env`

```powershell
copy .env.example .env
```

Genera un `SECRET_KEY` aleatorio:

```powershell
python -c "import secrets; print(secrets.token_hex(32))"
```

Abre `.env` con cualquier editor y sustituye la línea `SECRET_KEY=change-this-...` por el valor generado. El resto de variables pueden quedarse con sus valores por defecto para self-hosting.

## 5. Levantar todo

```powershell
podman-compose build
podman-compose up -d
podman-compose ps
```

La primera vez tarda varios minutos (descarga imágenes base y compila el frontend).

## 6. Migraciones y datos de prueba

```powershell
podman-compose exec backend alembic upgrade head
podman-compose exec backend python scripts/seed_dev.py
```

## 7. Acceder

Abre en el navegador: **http://localhost**

Usuarios creados por el seed:

- Admin: `admin@example.com` / `Admin1234!`
- Atleta: `prueba1@example.com` / `Prueba1234!`

## Comandos útiles

| Para                              | Comando                                                  |
| --------------------------------- | -------------------------------------------------------- |
| Parar todo (conserva datos)       | `podman-compose down`                                    |
| Parar y borrar datos              | `podman-compose down -v`                                 |
| Ver logs del backend              | `podman-compose logs -f backend`                         |
| Actualizar a la última versión    | `git pull && podman-compose build && podman-compose up -d` |
| Apagar la VM al terminar          | `podman machine stop`                                    |
| Volver a arrancar                 | `podman machine start && podman-compose up -d`           |
