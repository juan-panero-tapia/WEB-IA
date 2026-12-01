# Volcados de base de datos

## `usuarios-ntt8100-2026-12-01.sql`

Volcado **parcial** de la base `cycling_platform` (stack `ntt8100`, PostgreSQL 16), en formato SQL plano.
Generado con `pg_dump -Fp --no-owner --no-privileges --clean --if-exists` el 01/12/2026.

### Qué incluye

- **Usuarios**: `users` (email, rol, `hashed_password` bcrypt `$2b$12$`), `athlete_profiles` (datos biológicos: fecha de nacimiento, teléfono, FTP, CP, FRC, FC máx., zonas de potencia y FC), `user_preferences`, `user_permissions`, `coach_athletes`.
- **Biométrico**: `weight_entries` (peso, grasa, masa muscular, agua, hueso, grasa visceral, BMI), `wellness_records`, `wellness_entries`, `wellness_config`, `user_wellness_config`, `sleep_records`.
- **Perfiles de potencia**: `stress_tests` + `stress_test_data_points`, `performance_factors`.
- **Configuración**: `user_sync_configs`, `workout_templates`, `athlete_documents`, `ai_provider_keys`, `ai_access_grants`, `integration_credentials`, `trainingpeaks_tokens`, `measurement_definitions`, `measurement_entries`, `alembic_version`.

### Qué NO incluye (a propósito)

Datos de entrenamiento: `activity_records`, `activity_streams`, `activity_evaluations`, `deleted_activities`, `garmin_workouts`, `trainingpeaks_workouts`, `scheduled_workout_overrides`, `training_comments`.
Y ruido operativo: `sync_jobs`, `report_log`, `social_posts`, `ai_chat_*`, `ai_reports`, `ai_usage_daily`, `academy_*`.

### Contenido real

| Tabla | Filas |
|---|---|
| `wellness_records` | 4878 |
| `sleep_records` | 3050 |
| `weight_entries` | 2232 |
| `stress_test_data_points` | 1237 |
| `wellness_entries` | 57 |
| `workout_templates` | 24 |
| `athlete_documents` | 13 |
| `integration_credentials` | 11 |
| `users` | 7 |
| `athlete_profiles` | 7 |
| `stress_tests` | 3 |

### Restaurar

```bash
podman exec -i <contenedor-postgres> psql -U cycling -d cycling_platform -f - < usuarios-ntt8100-2026-12-01.sql
```

O bien copiando el fichero al contenedor:

```bash
podman cp usuarios-ntt8100-2026-12-01.sql <contenedor-postgres>:/tmp/seed.sql
podman exec <contenedor-postgres> psql -U cycling -d cycling_platform -f /tmp/seed.sql
```

El fichero lleva `--clean --if-exists`, así que **borra y recrea** las tablas que contiene. No ejecutarlo sobre una base con datos que quieras conservar.

### Aviso

Contiene hashes bcrypt de contraseñas y tokens de integración cifrados con la `SECRET_KEY` del `.env` de origen. Para descifrar los tokens, el `.env` debe ser el mismo. **Repositorio privado obligatorio; no publicar.**
