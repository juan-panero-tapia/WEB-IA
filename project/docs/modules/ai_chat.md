# Módulo: AI Chat (Coach IA)

Chatbot de inteligencia artificial integrado como botón flotante en toda la aplicación. Conecta con la API de DeepSeek (compatible con OpenAI) para ofrecer análisis personalizado, detección de debilidades, planes de entrenamiento y generación de informes PDF ad-hoc.

**Stack IA:** DeepSeek API (model `deepseek-v4-flash`) via `httpx` · Function calling para lectura de datos · `fpdf2` + `matplotlib` para PDFs.

---

## Índice

1. [Visión general](#1-visión-general)
2. [Arquitectura del módulo](#2-arquitectura-del-módulo)
3. [Flujo de una conversación](#3-flujo-de-una-conversación)
4. [Tipos de respuesta](#4-tipos-de-respuesta)
5. [System prompt y herramientas](#5-system-prompt-y-herramientas)
6. [Capa de acceso a datos](#6-capa-de-acceso-a-datos)
7. [Generación de PDFs](#7-generación-de-pdfs)
8. [Modelo de datos](#8-modelo-de-datos)
9. [Endpoints API](#9-endpoints-api)
10. [Rate limiting y tokens](#10-rate-limiting-y-tokens)
11. [Roles y permisos](#11-roles-y-permisos)
12. [Frontend — Chatbot flotante](#12-frontend--chatbot-flotante)
13. [Frontend — Integración en Informes](#13-frontend--integración-en-informes)
14. [Frontend — Widget de dashboard](#14-frontend--widget-de-dashboard)
15. [Configuración](#15-configuración)
16. [Despliegue y migración](#16-despliegue-y-migración)
17. [Walkthrough de la implementación](#17-walkthrough-de-la-implementación)

---

## 1. Visión general

El Coach IA actúa como un entrenador personal virtual. El usuario interactúa con él mediante un chat flotante disponible en todas las páginas de la aplicación. El agente puede:

- Consultar todos los datos del usuario logueado (actividades, fitness, sueño, peso, wellness, tests de esfuerzo) a través de un wrapper interno de solo lectura sobre la API de datos.
- Responder preguntas sobre rendimiento, debilidades y tendencias.
- Generar informes PDF con gráficas y análisis textual que se almacenan en la base de datos.
- Proponer planes de entrenamiento personalizados basados en los datos reales.

El contexto de la conversación se mantiene por sesión: el usuario puede hacer referencia a respuestas anteriores (ej. "Dame un plan para cubrir esa debilidad").

```
  ┌─────────────┐         ┌──────────────┐         ┌──────────────┐
  │   Frontend   │  POST   │    Backend    │  HTTPS  │   DeepSeek   │
  │  (AiChatBot) │────────►│  ai_chat/     │────────►│     API      │
  │              │◄────────│  service.py   │◄────────│              │
  └─────────────┘  JSON    └──────┬───────┘  JSON    └──────────────┘
                                  │
                    ┌─────────────┼─────────────┐
                    ▼             ▼             ▼
              ┌──────────┐ ┌──────────┐ ┌──────────┐
              │PostgreSQL│ │  Redis   │ │ fpdf2 +  │
              │(sessions,│ │(token    │ │matplotlib│
              │messages, │ │ counters)│ │(PDF gen) │
              │reports)  │ │          │ │          │
              └──────────┘ └──────────┘ └──────────┘
```

---

## 2. Arquitectura del módulo

### Backend (`backend/app/modules/ai_chat/`)

```
ai_chat/
├── __init__.py            — Módulo Python vacío
├── models.py              — 3 modelos SQLAlchemy: ChatSession, ChatMessage, AiReport
├── schemas.py             — DTOs Pydantic para request/response
├── repository.py          — CRUD de BD (sessions, messages, reports) + tokens Redis
├── data_access.py         — 8 funciones de solo lectura para consultar datos del usuario
├── prompts.py             — System prompt en español + 8 definiciones de herramientas
├── pdf_generator.py       — Clase AiReportPDF + 6 generadores de gráficas + builder
├── service.py             — Orquestador: conversación, DeepSeek API, function calling loop
└── router.py              — 10 endpoints FastAPI bajo /api/v1/ai-chat/*
```

Sigue la misma convención modular del resto de la plataforma:

```
router.py  →  service.py  →  repository.py / data_access.py
                  │
                  ├──  prompts.py (system prompt + tools)
                  └──  pdf_generator.py (cuando se pide un informe)
```

### Frontend (`frontend/src/modules/ai_chat/`)

```
ai_chat/
├── types.ts                   — Interfaces TypeScript (ChatMessage, ChatSession, etc.)
├── hooks/
│   └── useAiChat.ts           — 8 hooks React Query + 1 hook de descarga
└── components/
    └── AiChatBot.tsx          — Botón flotante draggable + panel de chat completo
```

### Integración en otros módulos

| Archivo modificado | Cambio |
|---|---|
| `layouts/AdminLayout.tsx` | `<AiChatBot />` al final del layout → visible en todas las páginas |
| `modules/reports/pages/ReportsPage.tsx` | Sección "Informes IA" con listado, descarga y eliminación |
| `modules/dashboard/widgets/AiReportsWidget.tsx` | Widget registrado en el dashboard |
| `modules/dashboard/widgetRegistry.tsx` | Entrada `ai-reports` en la sección "Coach IA" |

---

## 3. Flujo de una conversación

```
  Usuario escribe mensaje
        │
        ▼
  POST /ai-chat/message  { message, session_id?, target_user_id? }
        │
        ▼
  ┌─ Rate limit check (Redis) ─────────────────────────────────────┐
  │  Si tokens_hoy >= AI_DAILY_TOKEN_LIMIT → HTTP 429              │
  │  Administradores: sin límite (bypass total)                    │
  └────────────────────────────────────────────────────────────────┘
        │
        ▼
  ┌─ Session management ───────────────────────────────────────────┐
  │  Si session_id → cargar sesión existente (validar ownership)   │
  │  Si no → crear nueva ChatSession                               │
  └────────────────────────────────────────────────────────────────┘
        │
        ▼
  Guardar ChatMessage(role="user") en BD
        │
        ▼
  Cargar historial (últimos AI_MAX_CONTEXT_MESSAGES mensajes)
        │
        ▼
  Obtener resumen del usuario (get_user_summary) para contexto
        │
        ▼
  Construir array de mensajes:
    [0] system_prompt + contexto del atleta
    [1..N] historial de la sesión
        │
        ▼
  ┌─ Tool calling loop (máx MAX_TOOL_ROUNDS = 6 rondas) ──────────┐
  │                                                                 │
  │  Llamar a DeepSeek API con messages + tools                    │
  │       │                                                         │
  │       ▼                                                         │
  │  ¿La respuesta incluye tool_calls?                             │
  │       │                                                         │
  │    Sí → Para cada tool_call:                                   │
  │       │   Ejecutar _execute_tool_call()                        │
  │       │   Añadir resultado como message role="tool"            │
  │       │   Acumular datos en collected_data{}                   │
  │       │   Volver al inicio del loop                            │
  │       │                                                         │
  │    No → Respuesta final del modelo                             │
  │       │                                                         │
  └───────┼─────────────────────────────────────────────────────────┘
          │
          ▼
  Incrementar token counter en Redis
  Guardar ChatMessage(role="assistant") en BD
  Hacer commit
          │
          ▼
  Devolver ChatResponse {
    message: { id, role, content, report_id?, report_filename? },
    session_id,
    tokens_used_today,
    daily_limit
  }
```

### Tool calling en detalle

El modelo DeepSeek soporta function calling (compatible OpenAI). El backend define 8 herramientas en `prompts.py`. Cuando el modelo decide que necesita datos, responde con un `tool_calls` array en lugar de texto. El backend:

1. Ejecuta cada función solicitada (ej. `get_activities` con los argumentos que el modelo eligió).
2. Devuelve el resultado como un mensaje con `role: "tool"`.
3. Reenvía todo al modelo para que continúe razonando o genere la respuesta final.

Este ciclo se repite hasta que el modelo responde con texto (sin herramientas) o se alcanzan 6 rondas.

**Caso especial — `generate_pdf_report`:** Cuando el modelo llama a esta herramienta, el backend:
1. Ejecuta `generate_ai_report()` en un thread pool (sincrónico, matplotlib).
2. Almacena el PDF en la tabla `ai_reports` como `BYTEA`.
3. Devuelve `report_id` y `filename` al modelo.
4. El modelo genera una respuesta textual mencionando el PDF.
5. El frontend muestra un botón de descarga junto al mensaje.

---

## 4. Tipos de respuesta

### 4.1 Informe ad-hoc (PDF)

**Trigger:** El usuario pide un análisis, informe o documento descargable.

**Ejemplo:** *"Quiero que me hagas un análisis de todas mis salidas de más de 2 horas de este año y que me des información relevante sobre el pulso, la eficiencia y otras métricas."*

**Comportamiento:**
1. El modelo llama a `get_activities(days=365, min_duration_hours=2)` para obtener los datos.
2. Analiza las actividades y detecta patrones.
3. Llama a `generate_pdf_report` con título, descripción y secciones de análisis.
4. El backend genera el PDF con gráficas automáticas (TSS, potencia, PMC, FC, eficiencia) y lo almacena en BD.
5. El mensaje de respuesta incluye `report_id` y `report_filename`.
6. El frontend muestra un botón "Descargar PDF".
7. El informe aparece en la sección Informes > Informes IA y en el widget del dashboard.

### 4.2 Opinión / Análisis de debilidades

**Trigger:** El usuario pide una opinión, busca debilidades o pide un diagnóstico.

**Ejemplo:** *"¿Cuáles son mis debilidades?"*

**Comportamiento:**
1. El modelo llama a múltiples herramientas: `get_activities`, `get_fitness_data`, `get_sleep_data`, `get_weight_history`, `get_wellness_data`.
2. Analiza los datos buscando patrones negativos:
   - Sueño insuficiente o mala calidad (SpO2 bajo, poco profundo).
   - Caída de CTL (pérdida de fitness).
   - EF bajo (mala eficiencia aeróbica).
   - Entrenamientos demasiado monotemáticos.
   - Relación sueño → rendimiento al día siguiente.
   - Peso → impacto en W/kg.
3. Responde con las debilidades detectadas, explicaciones y sugerencias concretas en Markdown.

### 4.3 Plan de entrenamiento

**Trigger:** El usuario pide un plan de entrenamiento.

**Ejemplo:** *"Dame un plan de entrenamiento para una semana de vacaciones con poco tiempo y limitación de equipo."*

**Comportamiento:**
1. El modelo recupera fitness actual (`get_fitness_data`), actividades recientes (`get_activities`) y sueño (`get_sleep_data`).
2. Evalúa el estado de forma (CTL, TSB, tendencia).
3. Propone un plan personalizado con:
   - Tipo de sesión (endurance, tempo, intervalos, recuperación).
   - Duración estimada.
   - Intensidad objetivo (zona o IF).
   - Objetivo fisiológico de cada sesión.
   - Días de descanso.
4. Adapta el plan a las restricciones mencionadas.

### Conversación contextual

Gracias al historial de sesión (`AI_MAX_CONTEXT_MESSAGES = 20` mensajes), el usuario puede encadenar consultas:

```
Usuario: "¿Cuáles son mis debilidades?"
Coach:   "He detectado estas debilidades: 1. Sueño insuficiente..."

Usuario: "Dime un plan para cubrir mi debilidad"
Coach:   "Basándome en la debilidad de sueño y eficiencia que identifiqué..."
```

---

## 5. System prompt y herramientas

### System prompt (`prompts.py`)

El system prompt define:

- **Identidad:** "Coach IA", entrenador personal de ciclismo experto.
- **Idioma:** Siempre en español, tono cercano pero profesional.
- **Datos disponibles:** Listado de las 7+1 funciones que puede usar.
- **Glosario:** Definiciones de CTL, ATL, TSB, TSS, IF, NP, FTP, EF, kJ, HRV.
- **Tipos de respuesta:** Instrucciones específicas para cada tipo (informe, opinión, plan).
- **Reglas:** Siempre usar funciones antes de responder, no inventar datos, formato Markdown.
- **Contexto dinámico:** Se inyecta un resumen del atleta (`get_user_summary`) al final del system prompt con datos reales (perfil, CTL actual, total de actividades, etc.).

### Herramientas (tools)

8 herramientas definidas como objetos JSON Schema:

| Herramienta | Parámetros | Devuelve |
|---|---|---|
| `get_athlete_profile` | (ninguno) | Nombre, edad, peso, grasa corporal |
| `get_activities` | `days`, `min_duration_hours`, `activity_type`, `limit` | Lista de actividades con todas las métricas |
| `get_fitness_data` | `days` | Series diarias de CTL, ATL, TSB, HRV, FC reposo |
| `get_sleep_data` | `days` | Registros de sueño con fases, score, SpO2 |
| `get_weight_history` | `days` | Historial de peso, grasa, músculo, IMC |
| `get_wellness_data` | `days` | Comentarios de entrenamiento + factores de rendimiento |
| `get_stress_tests` | `limit` | Tests de esfuerzo con análisis |
| `generate_pdf_report` | `title`, `description`, `sections[]` | `{ report_id, filename }` |

Las herramientas de lectura (1–7) ejecutan funciones en `data_access.py`. La herramienta de escritura (8) ejecuta `pdf_generator.py` + `repository.create_report()`.

---

## 6. Capa de acceso a datos

`data_access.py` contiene funciones async de **solo lectura** que consultan las tablas de otros módulos. Cada función:

- Recibe `db: AsyncSession` y `user_id: int` → nunca accede a datos de otros usuarios.
- Aplica filtros de fecha (parámetro `days` → calcula fecha mínima).
- Devuelve listas/dicts serializables como JSON (sin objetos SQLAlchemy).
- Convierte tipos `Numeric` a `float`, `date` a ISO string.

```python
# Tablas consultadas por cada función:

get_athlete_profile()   → athlete_profiles + weight_entries (último peso)
get_activities()        → activity_records (filtros: días, duración, tipo)
get_fitness_data()      → wellness_records (CTL, ATL, TSB, HRV, FC reposo)
get_sleep_data()        → sleep_records (fases, score, SpO2, FC nocturna)
get_weight_history()    → weight_entries (peso, grasa, músculo, IMC)
get_wellness_data()     → training_comments + performance_factors
get_stress_tests()      → stress_tests (nombre, tipo, análisis)
get_user_summary()      → Combina profile + counts + último form record
```

**Seguridad:** Todas las funciones filtran obligatoriamente por `user_id`. No existe ninguna función que devuelva datos cruzados entre usuarios. El `user_id` lo inyecta el servicio, no el modelo de IA.

---

## 7. Generación de PDFs

`pdf_generator.py` usa el mismo stack que el módulo de informes existente (`fpdf2` + `matplotlib` con backend `Agg`). La estética visual es coherente con los informes de la plataforma.

### Clase `AiReportPDF`

Hereda de `FPDF`. Define header y footer con el branding de la plataforma:

- **Header:** "Performance Platform — Coach IA", línea azul, título del informe, nombre del atleta.
- **Footer:** Fecha de generación UTC, número de página.
- **Paleta:** Usa los mismos colores que `reports/utils.py` (primary blue, teal, amber, green, red).

### Gráficas automáticas

El generador selecciona automáticamente qué gráficas incluir según los datos que se han recopilado durante la conversación (`collected_data`):

| Función | Gráfica | Datos requeridos |
|---|---|---|
| `_chart_activities_tss()` | Barras de TSS por actividad | `collected_data["activities"]` |
| `_chart_activities_power()` | Línea de potencia media + NP | `collected_data["activities"]` |
| `_chart_heart_rate()` | Línea de FC media por actividad | `collected_data["activities"]` |
| `_chart_efficiency()` | Línea de EF por actividad | `collected_data["activities"]` |
| `_chart_fitness_pmc()` | PMC (CTL + ATL + TSB barras) | `collected_data["fitness_data"]` |
| `_chart_sleep()` | Barras apiladas de fases de sueño | `collected_data["sleep_data"]` |

Cada función devuelve `bytes | None` (None si hay <2 puntos de datos). Las gráficas se renderizan como PNG a 150 DPI y se incrustan en el PDF.

### Estructura del PDF

1. **Portada/header** con título e información del atleta.
2. **Sección "Gráficas"**: Todas las gráficas relevantes con subtítulo.
3. **Sección "Análisis"**: Las secciones textuales que escribió el modelo (título + cuerpo Markdown limpio).

### Función principal

```python
def generate_ai_report(
    title: str,               # "Análisis de salidas largas 2026"
    description: str,         # Breve descripción
    sections: list[dict],     # [{ heading: str, text: str }, ...]
    athlete_name: str,        # "Juan Panero"
    collected_data: dict,     # Datos recopilados en la conversación
) -> bytes                    # PDF binario
```

Se ejecuta en un thread pool (`asyncio.run_in_executor`) para no bloquear el event loop de FastAPI.

---

## 8. Modelo de datos

Tres tablas nuevas en PostgreSQL:

### `ai_chat_sessions`

| Columna | Tipo | Descripción |
|---|---|---|
| `id` | `int` PK | ID de la sesión |
| `user_id` | `int` FK→users | Usuario propietario |
| `target_user_id` | `int` FK→users (nullable) | Admin: usuario consultado |
| `is_active` | `bool` | Si la sesión está activa |
| `created_at` | `timestamptz` | Fecha de creación |
| `updated_at` | `timestamptz` | Último mensaje |

### `ai_chat_messages`

| Columna | Tipo | Descripción |
|---|---|---|
| `id` | `int` PK | ID del mensaje |
| `session_id` | `int` FK→ai_chat_sessions | Sesión padre |
| `role` | `varchar(20)` | `"user"` o `"assistant"` |
| `content` | `text` | Contenido del mensaje |
| `tokens_used` | `int` | Tokens consumidos por este turno |
| `report_id` | `int` FK→ai_reports (nullable) | Informe generado (si aplica) |
| `created_at` | `timestamptz` | Fecha de creación |

### `ai_reports`

| Columna | Tipo | Descripción |
|---|---|---|
| `id` | `int` PK | ID del informe |
| `user_id` | `int` FK→users | Usuario propietario de los datos |
| `session_id` | `int` FK→ai_chat_sessions (nullable) | Sesión que lo generó |
| `title` | `varchar(300)` | Título del informe |
| `description` | `text` (nullable) | Descripción breve |
| `filename` | `varchar(300)` | Nombre del archivo para descarga |
| `pdf_data` | `bytea` | Contenido binario del PDF |
| `created_at` | `timestamptz` | Fecha de generación |
| `expires_at` | `timestamptz` (nullable) | Fecha de expiración (TTL) |

**Relaciones:**
- `ChatSession.user_id` → `users.id` (CASCADE)
- `ChatSession.target_user_id` → `users.id` (SET NULL)
- `ChatMessage.session_id` → `ai_chat_sessions.id` (CASCADE)
- `ChatMessage.report_id` → `ai_reports.id` (SET NULL)
- `AiReport.user_id` → `users.id` (CASCADE)
- `AiReport.session_id` → `ai_chat_sessions.id` (SET NULL)

---

## 9. Endpoints API

Todos los endpoints están bajo el prefijo `/api/v1/ai-chat` con tag `ai-chat`.

### Envío de mensajes

```
POST /ai-chat/message
```

**Body:**
```json
{
  "message": "¿Cuáles son mis debilidades?",
  "session_id": null,
  "target_user_id": null
}
```

- `session_id`: Si es `null`, crea una nueva sesión. Si se proporciona, continúa la conversación existente.
- `target_user_id`: Solo admins. Permite consultar datos de otro usuario.

**Respuesta (200):**
```json
{
  "message": {
    "id": 42,
    "role": "assistant",
    "content": "He analizado tus datos y he detectado...",
    "report_id": null,
    "report_filename": null,
    "created_at": "2026-06-16T10:30:00Z"
  },
  "session_id": 7,
  "tokens_used_today": 2340,
  "daily_limit": 100000
}
```

Cuando se genera un PDF, `report_id` y `report_filename` tienen valor.

**Errores:**
- `429`: Límite diario alcanzado (solo atletas).
- `502`: Error de comunicación con DeepSeek.
- `403`: Atleta intentó usar `target_user_id`.

### Gestión de sesiones

```
GET  /ai-chat/sessions                      → Lista de sesiones del usuario
GET  /ai-chat/sessions/{id}/messages         → Mensajes de una sesión
DELETE /ai-chat/sessions/{id}                → Cierra una sesión
```

Las sesiones se listan ordenadas por `updated_at DESC`. Cada sesión incluye un `last_message` (preview del último mensaje del usuario, truncado a 100 caracteres).

### Informes IA

```
GET    /ai-chat/reports                      → Lista de informes del usuario
GET    /ai-chat/reports/user/{user_id}       → Admin: informes de un atleta
GET    /ai-chat/reports/{id}/download        → Descarga el PDF binario
DELETE /ai-chat/reports/{id}                 → Elimina un informe
```

La lista de informes excluye automáticamente los que han superado su `expires_at`.

### Token usage

```
GET /ai-chat/token-usage
```

Devuelve `{ used_today, daily_limit, is_admin }`. Los admins siempre ven `used_today: 0`.

### Limpieza (admin)

```
POST /ai-chat/cleanup
```

Elimina de la BD todos los informes cuyo `expires_at` haya pasado. Devuelve `{ deleted_count }`.

---

## 10. Rate limiting y tokens

### Mecanismo

El conteo de tokens se almacena en **Redis** con la clave:

```
ai_tokens:{user_id}:{YYYY-MM-DD}
```

Cada clave tiene un TTL de **48 horas** (para que se auto-elimine incluso si el cleanup no corre).

### Flujo

1. **Antes de procesar:** Se lee `GET ai_tokens:5:2026-06-16`. Si el valor es ≥ `AI_DAILY_TOKEN_LIMIT`, se devuelve HTTP 429.
2. **Después de procesar:** Se hace `INCRBY` con los `total_tokens` de la respuesta de DeepSeek (incluye tokens del prompt + respuesta).
3. **Admins:** El check se salta completamente (`is_admin` se detecta del payload JWT).

### Variables configurables

| Variable `.env` | Tipo | Default | Descripción |
|---|---|---|---|
| `AI_DAILY_TOKEN_LIMIT` | `int` | `100000` | Tokens máximos por usuario/día |

Cambiar el límite solo requiere editar esta variable en `.env` y reiniciar el backend.

---

## 11. Roles y permisos

### Atleta (role = `athlete`)

- Puede chatear con el Coach IA sobre **sus propios datos**.
- Tiene límite diario de tokens.
- Puede ver, descargar y eliminar **sus propios informes IA**.
- No puede usar `target_user_id`.

### Administrador (role = `admin`)

- **Sin límite de tokens** diarios.
- Puede usar `target_user_id` en `POST /message` para consultar datos de cualquier atleta.
- Puede listar informes IA de cualquier atleta via `GET /reports/user/{id}`.
- Puede descargar y eliminar informes de cualquier atleta.
- Puede ejecutar `POST /cleanup` para limpiar informes expirados.

Los controles de acceso se implementan con las dependencias `CurrentUser` y `AdminUser` de `core/deps.py`, las mismas que usa toda la plataforma.

---

## 12. Frontend — Chatbot flotante

### Componente: `AiChatBot.tsx`

Renderizado dentro de `AdminLayout.tsx`, visible en **todas las páginas** de la aplicación.

### Botón flotante

- Icono: `Bot` de Lucide (discreto, 48×48px).
- **Draggable:** Se puede arrastrar a cualquier posición de la pantalla mediante pointer events.
- Posición inicial: Esquina inferior derecha.
- Distingue drag de click: Solo abre el panel si el desplazamiento del puntero es <5px.

### Panel de chat

- Dimensiones: 380×560px, máx 100vh - 32px.
- Posición fija: Esquina inferior derecha (`fixed bottom-4 right-4`).
- Incluye:
  - **Header:** Icono, nombre "Coach IA", botones de nueva conversación y cerrar.
  - **Barra de uso de tokens:** Barra de progreso coloreada (verde → ámbar → rojo). Solo visible para atletas.
  - **Área de mensajes:** Scroll vertical con burbujas de chat.
  - **Sugerencias iniciales:** Tres botones con consultas predefinidas (debilidades, actividades, plan semanal).
  - **Input:** Textarea autoexpandible, envío con Enter (Shift+Enter para nueva línea).

### Gestión de mensajes

- Los mensajes del usuario se añaden inmediatamente como "pending" (optimistic UI).
- Mientras el backend responde, se muestra un indicador "Analizando…" con spinner.
- Los mensajes del asistente renderizan Markdown básico (headers, bold, listas, código inline).
- Si un mensaje tiene `report_id`, se muestra un botón "Descargar PDF".

### Vista de sesiones

- Botón `ChevronLeft` en el header → cambia a vista de sesiones.
- Lista de conversaciones anteriores ordenadas por fecha.
- Cada sesión muestra preview del último mensaje y timestamp.
- Botón de eliminar (icono papelera) por sesión.
- Botón "Nueva conversación" con icono `+`.

---

## 13. Frontend — Integración en Informes

### Sección en `ReportsPage.tsx`

Se añade una sección **"Informes IA"** al final de la página de informes, después de los informes de actividad. Incluye:

- Header con icono `Bot` y título.
- Texto explicativo: *"Informes generados por el Coach IA. Usa el chatbot para solicitar nuevos análisis."*
- Grid de cards (1/2/3 columnas responsivo) con cada informe:
  - Título con icono de IA.
  - Descripción (truncada a 2 líneas).
  - Fecha de generación.
  - Fecha de expiración (si aplica, en ámbar).
  - Botón "Descargar" y botón de eliminar.
- Estado vacío amigable cuando no hay informes.

### Admin

Cuando un admin selecciona un atleta en el selector de la parte superior de la página, la sección "Informes IA" muestra los informes de ese atleta (usa `GET /ai-chat/reports/user/{id}`).

---

## 14. Frontend — Widget de dashboard

### `AiReportsWidget.tsx`

Widget registrado en `widgetRegistry.tsx` con:

```typescript
{
  id: "ai-reports",
  label: "Informes IA",
  section: "ia",
  sectionLabel: "Coach IA",
  defaultSize: "half",
}
```

Muestra los **últimos 5 informes IA** con:
- Título y fecha.
- Botón de descarga directa.
- Texto "+N más en Informes" si hay más de 5.

El widget aparece en la sección "Coach IA" del panel de personalización del dashboard.

---

## 15. Configuración

### Variables de entorno (`.env`)

```env
# Obligatorio
DEEPSEEK_API_KEY=sk-xxxxxxxxxxxx

# Opcionales (con defaults)
DEEPSEEK_BASE_URL=https://api.deepseek.com     # URL base de la API
DEEPSEEK_MODEL=deepseek-v4-flash               # Modelo a usar
AI_DAILY_TOKEN_LIMIT=100000                     # Tokens/día por usuario
AI_REPORT_TTL_DAYS=0                            # 0 = no expiran
AI_MAX_CONTEXT_MESSAGES=20                      # Mensajes de contexto por sesión
```

### Settings en `config.py`

| Setting | Tipo | Default | Editable en .env |
|---|---|---|---|
| `DEEPSEEK_API_KEY` | `str` | `""` | Sí |
| `DEEPSEEK_BASE_URL` | `str` | `https://api.deepseek.com` | Sí |
| `DEEPSEEK_MODEL` | `str` | `deepseek-v4-flash` | Sí |
| `AI_DAILY_TOKEN_LIMIT` | `int` | `100_000` | Sí |
| `AI_REPORT_TTL_DAYS` | `int` | `0` | Sí |
| `AI_MAX_CONTEXT_MESSAGES` | `int` | `20` | Sí |

### TTL de informes

- `AI_REPORT_TTL_DAYS = 0` → Los informes nunca expiran.
- `AI_REPORT_TTL_DAYS = 7` → Los informes expiran 7 días después de su creación.
- `AI_REPORT_TTL_DAYS = 30` → Los informes expiran al mes.

La expiración se evalúa en:
1. `list_reports()`: Excluye informes expirados del listado.
2. `POST /cleanup`: Elimina físicamente los informes expirados de la BD.

---

## 16. Despliegue y migración

### Primera vez

1. Añadir las variables a `.env`:
   ```env
   DEEPSEEK_API_KEY=sk-tu-api-key-aqui
   ```

2. Generar y aplicar la migración Alembic:
   ```bash
   docker compose -f docker-compose.dev.yml exec backend \
     alembic revision --autogenerate -m "add ai_chat tables"
   docker compose -f docker-compose.dev.yml exec backend \
     alembic upgrade head
   ```

3. Reiniciar los servicios:
   ```bash
   docker compose -f docker-compose.dev.yml restart backend
   ```

### No se necesitan nuevas dependencias

Todas las librerías que usa el módulo ya estaban en `requirements.txt`:
- `httpx` — para llamadas a la API de DeepSeek.
- `fpdf2` + `matplotlib` — para generación de PDFs.
- `redis` — para conteo de tokens.

---

## 17. Walkthrough de la implementación

### Fase 1 — Análisis del proyecto

Antes de escribir una sola línea, se analizó en profundidad:

- **Documentación** (`docs/architecture.md`, `docs/api-reference.md`, `docs/frontend-widgets.md`): Para entender la filosofía del proyecto.
- **Patrones de módulos** (estructura router → service → repository, convenciones de nombres).
- **Módulo de informes existente** (`reports/`): Para reutilizar la estética visual y el patrón de generación de PDFs.
- **Frontend**: React 18 + TypeScript + TanStack Query + Zustand + shadcn/ui + Tailwind + Lucide.
- **Sistema de widgets**: `widgetRegistry.tsx` y cómo registrar nuevos widgets.
- **Layout**: `AdminLayout.tsx` como punto de inyección global.
- **Autenticación**: JWT con `CurrentUser` / `AdminUser` + auto-refresh.
- **Modelos de datos**: Todas las tablas de otros módulos que el agente necesita consultar.

### Fase 2 — Configuración (`config.py` + `.env.example`)

Se añadieron 6 variables nuevas a `Settings`:

```python
DEEPSEEK_API_KEY: str = ""
DEEPSEEK_BASE_URL: str = "https://api.deepseek.com"
DEEPSEEK_MODEL: str = "deepseek-v4-flash"
AI_DAILY_TOKEN_LIMIT: int = 100_000
AI_REPORT_TTL_DAYS: int = 0
AI_MAX_CONTEXT_MESSAGES: int = 20
```

Y sus equivalentes en `.env.example` para documentación.

### Fase 3 — Modelos de datos (`models.py`)

Se crearon 3 modelos SQLAlchemy siguiendo las convenciones existentes:

- **`ChatSession`**: Representa una conversación. `is_active` permite cerrar sesiones. `target_user_id` soporta el caso admin.
- **`ChatMessage`**: Mensajes individuales con `role` (user/assistant), `tokens_used` para auditoría, y `report_id` opcional.
- **`AiReport`**: PDF almacenado como `BYTEA` con `expires_at` para TTL configurable.

Se registró el import en `alembic/env.py`.

### Fase 4 — DTOs (`schemas.py`)

Pydantic models para todas las peticiones y respuestas:

- `ChatMessageRequest`: Input del usuario (message + session_id + target_user_id).
- `ChatMessageOut`: Mensaje serializado con report_id/filename opcionales.
- `ChatResponse`: Wrapper con session_id y datos de token usage.
- `AiReportOut`, `TokenUsageOut`, `ChatSessionOut`.

### Fase 5 — Repository (`repository.py`)

Capa de acceso a BD con operaciones atómicas:

- **Redis**: `get_tokens_used_today()`, `increment_tokens()` con clave daily y TTL 48h.
- **Sessions**: CRUD + `get_active_session()` para reanudar la última sesión.
- **Messages**: `add_message()` actualiza automáticamente `updated_at` de la sesión.
- **Reports**: CRUD + `delete_expired_reports()` para limpieza.

### Fase 6 — Acceso a datos (`data_access.py`)

8 funciones de solo lectura que consultan las tablas de otros módulos (sin dependencias circulares — importan directamente los modelos):

- Todas filtran por `user_id` (seguridad).
- Devuelven dicts JSON-serializables (no objetos ORM).
- Helpers `_ser_date()` y `_ser_float()` para normalización.

### Fase 7 — Prompts (`prompts.py`)

- **System prompt**: 60+ líneas en español definiendo la identidad del Coach IA, los datos disponibles, un glosario de métricas, los 3 tipos de respuesta con instrucciones detalladas, y reglas de comportamiento.
- **Tools**: 8 definiciones JSON Schema compatibles con el formato OpenAI function calling.

### Fase 8 — PDF Generator (`pdf_generator.py`)

- Clase `AiReportPDF` con header/footer coherente con `reports/utils.py`.
- 6 funciones de gráficas con matplotlib (misma paleta de colores que los informes existentes).
- Función `generate_ai_report()` que ensambla todo: gráficas automáticas + secciones de análisis del modelo.

### Fase 9 — Servicio (`service.py`)

Orquestador principal con la función `chat()`:

- Validación de rate limit.
- Gestión de sesiones (crear/reanudar).
- Construcción del contexto (system prompt + resumen del atleta + historial).
- Loop de tool calling (máx 6 rondas) con `_call_deepseek()` + `_execute_tool_call()`.
- Acumulación de datos en `collected_data` para la generación de PDFs.
- Persistencia de mensajes y actualización de contadores.
- Excepciones tipadas: `RateLimitExceeded`, `ExternalAPIError`.

### Fase 10 — Router (`router.py`)

10 endpoints bajo `/api/v1/ai-chat/`:

- `POST /message` — Principal: envía mensaje y recibe respuesta.
- CRUD de sessions y reports.
- Token usage y cleanup.
- Manejo de errores HTTP apropiados (429 rate limit, 502 API error, 403 forbidden).

Se registró el router en `main.py`.

### Fase 11 — Frontend: Hooks (`useAiChat.ts`)

8 hooks React Query:

- `useSendMessage()` — Mutation que invalida queries relacionados al completar.
- `useChatSessions()`, `useChatMessages()` — Queries de lectura.
- `useAiReports()` — Soporta `userId` param para vista admin.
- `useDownloadAiReport()` — Descarga vía fetch + blob + anchor click.
- `useTokenUsage()` — Auto-refetch cada 60 segundos.

### Fase 12 — Frontend: Chatbot (`AiChatBot.tsx`)

Componente complejo (~450 líneas) con:

- **`useDraggable` hook**: Pointer events para drag del FAB.
- **`renderMarkdown()`**: Parser ligero de Markdown a React elements (headers, bold, code, listas).
- **`ReportDownloadButton`**: Botón inline de descarga en mensajes con PDF.
- **`MessageBubble`**: Burbuja con estilo diferenciado usuario/asistente.
- **`SessionList`**: Vista de historial de conversaciones.
- **Componente principal**: Estado (open/view/sessionId/input/pending), lógica de envío optimista, auto-scroll, auto-focus.

### Fase 13 — Integración en Informes (`ReportsPage.tsx`)

Añadido `AiReportsSection` al final de la página:

- Imports del hook `useAiReports`, `useDeleteAiReport`, `useDownloadAiReport`.
- Grid responsivo de cards con info del informe, descarga y eliminación.
- Soporta vista admin via el selector de atleta existente.

### Fase 14 — Widget de dashboard

- Nuevo componente `AiReportsWidget.tsx` con los últimos 5 informes.
- Registrado en `widgetRegistry.tsx` en la nueva sección "Coach IA".
- Disponible en el panel de personalización del dashboard.

### Archivos creados (13)

| # | Archivo | Líneas |
|---|---|---|
| 1 | `backend/app/modules/ai_chat/__init__.py` | 0 |
| 2 | `backend/app/modules/ai_chat/models.py` | ~100 |
| 3 | `backend/app/modules/ai_chat/schemas.py` | ~60 |
| 4 | `backend/app/modules/ai_chat/repository.py` | ~190 |
| 5 | `backend/app/modules/ai_chat/data_access.py` | ~300 |
| 6 | `backend/app/modules/ai_chat/prompts.py` | ~240 |
| 7 | `backend/app/modules/ai_chat/pdf_generator.py` | ~290 |
| 8 | `backend/app/modules/ai_chat/service.py` | ~330 |
| 9 | `backend/app/modules/ai_chat/router.py` | ~240 |
| 10 | `frontend/src/modules/ai_chat/types.ts` | ~40 |
| 11 | `frontend/src/modules/ai_chat/hooks/useAiChat.ts` | ~140 |
| 12 | `frontend/src/modules/ai_chat/components/AiChatBot.tsx` | ~450 |
| 13 | `frontend/src/modules/dashboard/widgets/AiReportsWidget.tsx` | ~80 |

### Archivos modificados (7)

| # | Archivo | Cambio |
|---|---|---|
| 1 | `backend/app/core/config.py` | +6 settings |
| 2 | `backend/app/main.py` | +import y +include_router |
| 3 | `backend/alembic/env.py` | +import models |
| 4 | `project/.env.example` | +4 variables |
| 5 | `frontend/src/layouts/AdminLayout.tsx` | +import + `<AiChatBot />` |
| 6 | `frontend/src/modules/reports/pages/ReportsPage.tsx` | +imports + AiReportsSection |
| 7 | `frontend/src/modules/dashboard/widgetRegistry.tsx` | +import + entrada + sección |
