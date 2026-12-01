# MÃ³dulo: AI Chat (Coach IA)

Chatbot de inteligencia artificial integrado como botÃ³n flotante en toda la aplicaciÃ³n. Conecta con la API de DeepSeek (compatible con OpenAI) para ofrecer anÃ¡lisis personalizado, detecciÃ³n de debilidades, planes de entrenamiento y generaciÃ³n de informes PDF ad-hoc.

**Stack IA:** DeepSeek API (model `deepseek-v4-flash`) via `httpx` Â· Function calling para lectura de datos Â· `fpdf2` + `matplotlib` para PDFs.

---

## Ãndice

1. [VisiÃ³n general](#1-visiÃ³n-general)
2. [Arquitectura del mÃ³dulo](#2-arquitectura-del-mÃ³dulo)
3. [Flujo de una conversaciÃ³n](#3-flujo-de-una-conversaciÃ³n)
4. [Tipos de respuesta](#4-tipos-de-respuesta)
5. [System prompt y herramientas](#5-system-prompt-y-herramientas)
6. [Capa de acceso a datos](#6-capa-de-acceso-a-datos)
7. [GeneraciÃ³n de PDFs](#7-generaciÃ³n-de-pdfs)
8. [Modelo de datos](#8-modelo-de-datos)
9. [Endpoints API](#9-endpoints-api)
10. [Rate limiting y tokens](#10-rate-limiting-y-tokens)
11. [Roles y permisos](#11-roles-y-permisos)
12. [Frontend â€” Chatbot flotante](#12-frontend--chatbot-flotante)
13. [Frontend â€” IntegraciÃ³n en Informes](#13-frontend--integraciÃ³n-en-informes)
14. [Frontend â€” Widget de dashboard](#14-frontend--widget-de-dashboard)
15. [ConfiguraciÃ³n](#15-configuraciÃ³n)
16. [Despliegue y migraciÃ³n](#16-despliegue-y-migraciÃ³n)
17. [Walkthrough de la implementaciÃ³n](#17-walkthrough-de-la-implementaciÃ³n)

---

## 1. VisiÃ³n general

El Coach IA actÃºa como un entrenador personal virtual. El usuario interactÃºa con Ã©l mediante un chat flotante disponible en todas las pÃ¡ginas de la aplicaciÃ³n. El agente puede:

- Consultar todos los datos del usuario logueado (actividades, fitness, sueÃ±o, peso, wellness, tests de esfuerzo) a travÃ©s de un wrapper interno de solo lectura sobre la API de datos.
- Responder preguntas sobre rendimiento, debilidades y tendencias.
- Generar informes PDF con grÃ¡ficas y anÃ¡lisis textual que se almacenan en la base de datos.
- Proponer planes de entrenamiento personalizados basados en los datos reales.

El contexto de la conversaciÃ³n se mantiene por sesiÃ³n: el usuario puede hacer referencia a respuestas anteriores (ej. "Dame un plan para cubrir esa debilidad").

```
  â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”         â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”         â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
  â”‚   Frontend   â”‚  POST   â”‚    Backend    â”‚  HTTPS  â”‚   DeepSeek   â”‚
  â”‚  (AiChatBot) â”‚â”€â”€â”€â”€â”€â”€â”€â”€â–ºâ”‚  ai_chat/     â”‚â”€â”€â”€â”€â”€â”€â”€â”€â–ºâ”‚     API      â”‚
  â”‚              â”‚â—„â”€â”€â”€â”€â”€â”€â”€â”€â”‚  service.py   â”‚â—„â”€â”€â”€â”€â”€â”€â”€â”€â”‚              â”‚
  â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜  JSON    â””â”€â”€â”€â”€â”€â”€â”¬â”€â”€â”€â”€â”€â”€â”€â”˜  JSON    â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜
                                  â”‚
                    â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”¼â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
                    â–¼             â–¼             â–¼
              â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â” â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â” â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
              â”‚PostgreSQLâ”‚ â”‚  Redis   â”‚ â”‚ fpdf2 +  â”‚
              â”‚(sessions,â”‚ â”‚(token    â”‚ â”‚matplotlibâ”‚
              â”‚messages, â”‚ â”‚ counters)â”‚ â”‚(PDF gen) â”‚
              â”‚reports)  â”‚ â”‚          â”‚ â”‚          â”‚
              â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜ â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜ â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜
```

---

## 2. Arquitectura del mÃ³dulo

### Backend (`backend/app/modules/ai_chat/`)

```
ai_chat/
â”œâ”€â”€ __init__.py            â€” MÃ³dulo Python vacÃ­o
â”œâ”€â”€ models.py              â€” 3 modelos SQLAlchemy: ChatSession, ChatMessage, AiReport
â”œâ”€â”€ schemas.py             â€” DTOs Pydantic para request/response
â”œâ”€â”€ repository.py          â€” CRUD de BD (sessions, messages, reports) + tokens Redis
â”œâ”€â”€ data_access.py         â€” 8 funciones de solo lectura para consultar datos del usuario
â”œâ”€â”€ prompts.py             â€” System prompt en espaÃ±ol + 8 definiciones de herramientas
â”œâ”€â”€ pdf_generator.py       â€” Clase AiReportPDF + 6 generadores de grÃ¡ficas + builder
â”œâ”€â”€ service.py             â€” Orquestador: conversaciÃ³n, DeepSeek API, function calling loop
â””â”€â”€ router.py              â€” 10 endpoints FastAPI bajo /api/v1/ai-chat/*
```

Sigue la misma convenciÃ³n modular del resto de la plataforma:

```
router.py  â†’  service.py  â†’  repository.py / data_access.py
                  â”‚
                  â”œâ”€â”€  prompts.py (system prompt + tools)
                  â””â”€â”€  pdf_generator.py (cuando se pide un informe)
```

### Frontend (`frontend/src/modules/ai_chat/`)

```
ai_chat/
â”œâ”€â”€ types.ts                   â€” Interfaces TypeScript (ChatMessage, ChatSession, etc.)
â”œâ”€â”€ hooks/
â”‚   â””â”€â”€ useAiChat.ts           â€” 8 hooks React Query + 1 hook de descarga
â””â”€â”€ components/
    â””â”€â”€ AiChatBot.tsx          â€” BotÃ³n flotante draggable + panel de chat completo
```

### IntegraciÃ³n en otros mÃ³dulos

| Archivo modificado | Cambio |
|---|---|
| `layouts/AdminLayout.tsx` | `<AiChatBot />` al final del layout â†’ visible en todas las pÃ¡ginas |
| `modules/reports/pages/ReportsPage.tsx` | SecciÃ³n "Informes IA" con listado, descarga y eliminaciÃ³n |
| `modules/dashboard/widgets/AiReportsWidget.tsx` | Widget registrado en el dashboard |
| `modules/dashboard/widgetRegistry.tsx` | Entrada `ai-reports` en la secciÃ³n "Coach IA" |

---

## 3. Flujo de una conversaciÃ³n

```
  Usuario escribe mensaje
        â”‚
        â–¼
  POST /ai-chat/message  { message, session_id?, target_user_id? }
        â”‚
        â–¼
  â”Œâ”€ Rate limit check (Redis) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
  â”‚  Si tokens_hoy >= AI_DAILY_TOKEN_LIMIT â†’ HTTP 429              â”‚
  â”‚  Administradores: sin lÃ­mite (bypass total)                    â”‚
  â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜
        â”‚
        â–¼
  â”Œâ”€ Session management â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
  â”‚  Si session_id â†’ cargar sesiÃ³n existente (validar ownership)   â”‚
  â”‚  Si no â†’ crear nueva ChatSession                               â”‚
  â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜
        â”‚
        â–¼
  Guardar ChatMessage(role="user") en BD
        â”‚
        â–¼
  Cargar historial (Ãºltimos AI_MAX_CONTEXT_MESSAGES mensajes)
        â”‚
        â–¼
  Obtener resumen del usuario (get_user_summary) para contexto
        â”‚
        â–¼
  Construir array de mensajes:
    [0] system_prompt + contexto del atleta
    [1..N] historial de la sesiÃ³n
        â”‚
        â–¼
  â”Œâ”€ Tool calling loop (mÃ¡x MAX_TOOL_ROUNDS = 6 rondas) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
  â”‚                                                                 â”‚
  â”‚  Llamar a DeepSeek API con messages + tools                    â”‚
  â”‚       â”‚                                                         â”‚
  â”‚       â–¼                                                         â”‚
  â”‚  Â¿La respuesta incluye tool_calls?                             â”‚
  â”‚       â”‚                                                         â”‚
  â”‚    SÃ­ â†’ Para cada tool_call:                                   â”‚
  â”‚       â”‚   Ejecutar _execute_tool_call()                        â”‚
  â”‚       â”‚   AÃ±adir resultado como message role="tool"            â”‚
  â”‚       â”‚   Acumular datos en collected_data{}                   â”‚
  â”‚       â”‚   Volver al inicio del loop                            â”‚
  â”‚       â”‚                                                         â”‚
  â”‚    No â†’ Respuesta final del modelo                             â”‚
  â”‚       â”‚                                                         â”‚
  â””â”€â”€â”€â”€â”€â”€â”€â”¼â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜
          â”‚
          â–¼
  Incrementar token counter en Redis
  Guardar ChatMessage(role="assistant") en BD
  Hacer commit
          â”‚
          â–¼
  Devolver ChatResponse {
    message: { id, role, content, report_id?, report_filename? },
    session_id,
    tokens_used_today,
    daily_limit
  }
```

### Tool calling en detalle

El modelo DeepSeek soporta function calling (compatible OpenAI). El backend define 8 herramientas en `prompts.py`. Cuando el modelo decide que necesita datos, responde con un `tool_calls` array en lugar de texto. El backend:

1. Ejecuta cada funciÃ³n solicitada (ej. `get_activities` con los argumentos que el modelo eligiÃ³).
2. Devuelve el resultado como un mensaje con `role: "tool"`.
3. ReenvÃ­a todo al modelo para que continÃºe razonando o genere la respuesta final.

Este ciclo se repite hasta que el modelo responde con texto (sin herramientas) o se alcanzan 6 rondas.

**Caso especial â€” `generate_pdf_report`:** Cuando el modelo llama a esta herramienta, el backend:
1. Ejecuta `generate_ai_report()` en un thread pool (sincrÃ³nico, matplotlib).
2. Almacena el PDF en la tabla `ai_reports` como `BYTEA`.
3. Devuelve `report_id` y `filename` al modelo.
4. El modelo genera una respuesta textual mencionando el PDF.
5. El frontend muestra un botÃ³n de descarga junto al mensaje.

---

## 4. Tipos de respuesta

### 4.1 Informe ad-hoc (PDF)

**Trigger:** El usuario pide un anÃ¡lisis, informe o documento descargable.

**Ejemplo:** *"Quiero que me hagas un anÃ¡lisis de todas mis salidas de mÃ¡s de 2 horas de este aÃ±o y que me des informaciÃ³n relevante sobre el pulso, la eficiencia y otras mÃ©tricas."*

**Comportamiento:**
1. El modelo llama a `get_activities(days=365, min_duration_hours=2)` para obtener los datos.
2. Analiza las actividades y detecta patrones.
3. Llama a `generate_pdf_report` con tÃ­tulo, descripciÃ³n y secciones de anÃ¡lisis.
4. El backend genera el PDF con grÃ¡ficas automÃ¡ticas (TSS, potencia, PMC, FC, eficiencia) y lo almacena en BD.
5. El mensaje de respuesta incluye `report_id` y `report_filename`.
6. El frontend muestra un botÃ³n "Descargar PDF".
7. El informe aparece en la secciÃ³n Informes > Informes IA y en el widget del dashboard.

### 4.2 OpiniÃ³n / AnÃ¡lisis de debilidades

**Trigger:** El usuario pide una opiniÃ³n, busca debilidades o pide un diagnÃ³stico.

**Ejemplo:** *"Â¿CuÃ¡les son mis debilidades?"*

**Comportamiento:**
1. El modelo llama a mÃºltiples herramientas: `get_activities`, `get_fitness_data`, `get_sleep_data`, `get_weight_history`, `get_wellness_data`.
2. Analiza los datos buscando patrones negativos:
   - SueÃ±o insuficiente o mala calidad (SpO2 bajo, poco profundo).
   - CaÃ­da de CTL (pÃ©rdida de fitness).
   - EF bajo (mala eficiencia aerÃ³bica).
   - Entrenamientos demasiado monotemÃ¡ticos.
   - RelaciÃ³n sueÃ±o â†’ rendimiento al dÃ­a siguiente.
   - Peso â†’ impacto en W/kg.
3. Responde con las debilidades detectadas, explicaciones y sugerencias concretas en Markdown.

### 4.3 Plan de entrenamiento

**Trigger:** El usuario pide un plan de entrenamiento.

**Ejemplo:** *"Dame un plan de entrenamiento para una semana de vacaciones con poco tiempo y limitaciÃ³n de equipo."*

**Comportamiento:**
1. El modelo recupera fitness actual (`get_fitness_data`), actividades recientes (`get_activities`) y sueÃ±o (`get_sleep_data`).
2. EvalÃºa el estado de forma (CTL, TSB, tendencia).
3. Propone un plan personalizado con:
   - Tipo de sesiÃ³n (endurance, tempo, intervalos, recuperaciÃ³n).
   - DuraciÃ³n estimada.
   - Intensidad objetivo (zona o IF).
   - Objetivo fisiolÃ³gico de cada sesiÃ³n.
   - DÃ­as de descanso.
4. Adapta el plan a las restricciones mencionadas.

### ConversaciÃ³n contextual

Gracias al historial de sesiÃ³n (`AI_MAX_CONTEXT_MESSAGES = 20` mensajes), el usuario puede encadenar consultas:

```
Usuario: "Â¿CuÃ¡les son mis debilidades?"
Coach:   "He detectado estas debilidades: 1. SueÃ±o insuficiente..."

Usuario: "Dime un plan para cubrir mi debilidad"
Coach:   "BasÃ¡ndome en la debilidad de sueÃ±o y eficiencia que identifiquÃ©..."
```

---

## 5. System prompt y herramientas

### System prompt (`prompts.py`)

El system prompt define:

- **Identidad:** "Coach IA", entrenador personal de ciclismo experto.
- **Idioma:** Siempre en espaÃ±ol, tono cercano pero profesional.
- **Datos disponibles:** Listado de las 7+1 funciones que puede usar.
- **Glosario:** Definiciones de CTL, ATL, TSB, TSS, IF, NP, FTP, EF, kJ, HRV.
- **Tipos de respuesta:** Instrucciones especÃ­ficas para cada tipo (informe, opiniÃ³n, plan).
- **Reglas:** Siempre usar funciones antes de responder, no inventar datos, formato Markdown.
- **Contexto dinÃ¡mico:** Se inyecta un resumen del atleta (`get_user_summary`) al final del system prompt con datos reales (perfil, CTL actual, total de actividades, etc.).

### Herramientas (tools)

8 herramientas definidas como objetos JSON Schema:

| Herramienta | ParÃ¡metros | Devuelve |
|---|---|---|
| `get_athlete_profile` | (ninguno) | Nombre, edad, peso, grasa corporal |
| `get_activities` | `days`, `min_duration_hours`, `activity_type`, `limit` | Lista de actividades con todas las mÃ©tricas |
| `get_fitness_data` | `days` | Series diarias de CTL, ATL, TSB, HRV, FC reposo |
| `get_sleep_data` | `days` | Registros de sueÃ±o con fases, score, SpO2 |
| `get_weight_history` | `days` | Historial de peso, grasa, mÃºsculo, IMC |
| `get_wellness_data` | `days` | Comentarios de entrenamiento + factores de rendimiento |
| `get_stress_tests` | `limit` | Tests de esfuerzo con anÃ¡lisis |
| `generate_pdf_report` | `title`, `description`, `sections[]` | `{ report_id, filename }` |

Las herramientas de lectura (1â€“7) ejecutan funciones en `data_access.py`. La herramienta de escritura (8) ejecuta `pdf_generator.py` + `repository.create_report()`.

---

## 6. Capa de acceso a datos

`data_access.py` contiene funciones async de **solo lectura** que consultan las tablas de otros mÃ³dulos. Cada funciÃ³n:

- Recibe `db: AsyncSession` y `user_id: int` â†’ nunca accede a datos de otros usuarios.
- Aplica filtros de fecha (parÃ¡metro `days` â†’ calcula fecha mÃ­nima).
- Devuelve listas/dicts serializables como JSON (sin objetos SQLAlchemy).
- Convierte tipos `Numeric` a `float`, `date` a ISO string.

```python
# Tablas consultadas por cada funciÃ³n:

get_athlete_profile()   â†’ athlete_profiles + weight_entries (Ãºltimo peso)
get_activities()        â†’ activity_records (filtros: dÃ­as, duraciÃ³n, tipo)
get_fitness_data()      â†’ wellness_records (CTL, ATL, TSB, HRV, FC reposo)
get_sleep_data()        â†’ sleep_records (fases, score, SpO2, FC nocturna)
get_weight_history()    â†’ weight_entries (peso, grasa, mÃºsculo, IMC)
get_wellness_data()     â†’ training_comments + performance_factors
get_stress_tests()      â†’ stress_tests (nombre, tipo, anÃ¡lisis)
get_user_summary()      â†’ Combina profile + counts + Ãºltimo form record
```

**Seguridad:** Todas las funciones filtran obligatoriamente por `user_id`. No existe ninguna funciÃ³n que devuelva datos cruzados entre usuarios. El `user_id` lo inyecta el servicio, no el modelo de IA.

---

## 7. GeneraciÃ³n de PDFs

`pdf_generator.py` usa el mismo stack que el mÃ³dulo de informes existente (`fpdf2` + `matplotlib` con backend `Agg`). La estÃ©tica visual es coherente con los informes de la plataforma.

### Clase `AiReportPDF`

Hereda de `FPDF`. Define header y footer con el branding de la plataforma:

- **Header:** "Performance Platform â€” Coach IA", lÃ­nea azul, tÃ­tulo del informe, nombre del atleta.
- **Footer:** Fecha de generaciÃ³n UTC, nÃºmero de pÃ¡gina.
- **Paleta:** Usa los mismos colores que `reports/utils.py` (primary blue, teal, amber, green, red).

### GrÃ¡ficas automÃ¡ticas

El generador selecciona automÃ¡ticamente quÃ© grÃ¡ficas incluir segÃºn los datos que se han recopilado durante la conversaciÃ³n (`collected_data`):

| FunciÃ³n | GrÃ¡fica | Datos requeridos |
|---|---|---|
| `_chart_activities_tss()` | Barras de TSS por actividad | `collected_data["activities"]` |
| `_chart_activities_power()` | LÃ­nea de potencia media + NP | `collected_data["activities"]` |
| `_chart_heart_rate()` | LÃ­nea de FC media por actividad | `collected_data["activities"]` |
| `_chart_efficiency()` | LÃ­nea de EF por actividad | `collected_data["activities"]` |
| `_chart_fitness_pmc()` | PMC (CTL + ATL + TSB barras) | `collected_data["fitness_data"]` |
| `_chart_sleep()` | Barras apiladas de fases de sueÃ±o | `collected_data["sleep_data"]` |

Cada funciÃ³n devuelve `bytes | None` (None si hay <2 puntos de datos). Las grÃ¡ficas se renderizan como PNG a 150 DPI y se incrustan en el PDF.

### Estructura del PDF

1. **Portada/header** con tÃ­tulo e informaciÃ³n del atleta.
2. **SecciÃ³n "GrÃ¡ficas"**: Todas las grÃ¡ficas relevantes con subtÃ­tulo.
3. **SecciÃ³n "AnÃ¡lisis"**: Las secciones textuales que escribiÃ³ el modelo (tÃ­tulo + cuerpo Markdown limpio).

### FunciÃ³n principal

```python
def generate_ai_report(
    title: str,               # "AnÃ¡lisis de salidas largas 2026"
    description: str,         # Breve descripciÃ³n
    sections: list[dict],     # [{ heading: str, text: str }, ...]
    athlete_name: str,        # "Juan Panero"
    collected_data: dict,     # Datos recopilados en la conversaciÃ³n
) -> bytes                    # PDF binario
```

Se ejecuta en un thread pool (`asyncio.run_in_executor`) para no bloquear el event loop de FastAPI.

---

## 8. Modelo de datos

Tres tablas nuevas en PostgreSQL:

### `ai_chat_sessions`

| Columna | Tipo | DescripciÃ³n |
|---|---|---|
| `id` | `int` PK | ID de la sesiÃ³n |
| `user_id` | `int` FKâ†’users | Usuario propietario |
| `target_user_id` | `int` FKâ†’users (nullable) | Admin: usuario consultado |
| `is_active` | `bool` | Si la sesiÃ³n estÃ¡ activa |
| `created_at` | `timestamptz` | Fecha de creaciÃ³n |
| `updated_at` | `timestamptz` | Ãšltimo mensaje |

### `ai_chat_messages`

| Columna | Tipo | DescripciÃ³n |
|---|---|---|
| `id` | `int` PK | ID del mensaje |
| `session_id` | `int` FKâ†’ai_chat_sessions | SesiÃ³n padre |
| `role` | `varchar(20)` | `"user"` o `"assistant"` |
| `content` | `text` | Contenido del mensaje |
| `tokens_used` | `int` | Tokens consumidos por este turno |
| `report_id` | `int` FKâ†’ai_reports (nullable) | Informe generado (si aplica) |
| `created_at` | `timestamptz` | Fecha de creaciÃ³n |

### `ai_reports`

| Columna | Tipo | DescripciÃ³n |
|---|---|---|
| `id` | `int` PK | ID del informe |
| `user_id` | `int` FKâ†’users | Usuario propietario de los datos |
| `session_id` | `int` FKâ†’ai_chat_sessions (nullable) | SesiÃ³n que lo generÃ³ |
| `title` | `varchar(300)` | TÃ­tulo del informe |
| `description` | `text` (nullable) | DescripciÃ³n breve |
| `filename` | `varchar(300)` | Nombre del archivo para descarga |
| `pdf_data` | `bytea` | Contenido binario del PDF |
| `created_at` | `timestamptz` | Fecha de generaciÃ³n |
| `expires_at` | `timestamptz` (nullable) | Fecha de expiraciÃ³n (TTL) |

**Relaciones:**
- `ChatSession.user_id` â†’ `users.id` (CASCADE)
- `ChatSession.target_user_id` â†’ `users.id` (SET NULL)
- `ChatMessage.session_id` â†’ `ai_chat_sessions.id` (CASCADE)
- `ChatMessage.report_id` â†’ `ai_reports.id` (SET NULL)
- `AiReport.user_id` â†’ `users.id` (CASCADE)
- `AiReport.session_id` â†’ `ai_chat_sessions.id` (SET NULL)

---

## 9. Endpoints API

Todos los endpoints estÃ¡n bajo el prefijo `/api/v1/ai-chat` con tag `ai-chat`.

### EnvÃ­o de mensajes

```
POST /ai-chat/message
```

**Body:**
```json
{
  "message": "Â¿CuÃ¡les son mis debilidades?",
  "session_id": null,
  "target_user_id": null
}
```

- `session_id`: Si es `null`, crea una nueva sesiÃ³n. Si se proporciona, continÃºa la conversaciÃ³n existente.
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
- `429`: LÃ­mite diario alcanzado (solo atletas).
- `502`: Error de comunicaciÃ³n con DeepSeek.
- `403`: Atleta intentÃ³ usar `target_user_id`.

### GestiÃ³n de sesiones

```
GET  /ai-chat/sessions                      â†’ Lista de sesiones del usuario
GET  /ai-chat/sessions/{id}/messages         â†’ Mensajes de una sesiÃ³n
DELETE /ai-chat/sessions/{id}                â†’ Cierra una sesiÃ³n
```

Las sesiones se listan ordenadas por `updated_at DESC`. Cada sesiÃ³n incluye un `last_message` (preview del Ãºltimo mensaje del usuario, truncado a 100 caracteres).

### Informes IA

```
GET    /ai-chat/reports                      â†’ Lista de informes del usuario
GET    /ai-chat/reports/user/{user_id}       â†’ Admin: informes de un atleta
GET    /ai-chat/reports/{id}/download        â†’ Descarga el PDF binario
DELETE /ai-chat/reports/{id}                 â†’ Elimina un informe
```

La lista de informes excluye automÃ¡ticamente los que han superado su `expires_at`.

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

1. **Antes de procesar:** Se lee `GET ai_tokens:5:2026-06-16`. Si el valor es â‰¥ `AI_DAILY_TOKEN_LIMIT`, se devuelve HTTP 429.
2. **DespuÃ©s de procesar:** Se hace `INCRBY` con los `total_tokens` de la respuesta de DeepSeek (incluye tokens del prompt + respuesta).
3. **Admins:** El check se salta completamente (`is_admin` se detecta del payload JWT).

### Variables configurables

| Variable `.env` | Tipo | Default | DescripciÃ³n |
|---|---|---|---|
| `AI_DAILY_TOKEN_LIMIT` | `int` | `100000` | Tokens mÃ¡ximos por usuario/dÃ­a |

Cambiar el lÃ­mite solo requiere editar esta variable en `.env` y reiniciar el backend.

---

## 11. Roles y permisos

### Atleta (role = `athlete`)

- Puede chatear con el Coach IA sobre **sus propios datos**.
- Tiene lÃ­mite diario de tokens.
- Puede ver, descargar y eliminar **sus propios informes IA**.
- No puede usar `target_user_id`.

### Administrador (role = `admin`)

- **Sin lÃ­mite de tokens** diarios.
- Puede usar `target_user_id` en `POST /message` para consultar datos de cualquier atleta.
- Puede listar informes IA de cualquier atleta via `GET /reports/user/{id}`.
- Puede descargar y eliminar informes de cualquier atleta.
- Puede ejecutar `POST /cleanup` para limpiar informes expirados.

Los controles de acceso se implementan con las dependencias `CurrentUser` y `AdminUser` de `core/deps.py`, las mismas que usa toda la plataforma.

---

## 12. Frontend â€” Chatbot flotante

### Componente: `AiChatBot.tsx`

Renderizado dentro de `AdminLayout.tsx`, visible en **todas las pÃ¡ginas** de la aplicaciÃ³n.

### BotÃ³n flotante

- Icono: `Bot` de Lucide (discreto, 48Ã—48px).
- **Draggable:** Se puede arrastrar a cualquier posiciÃ³n de la pantalla mediante pointer events.
- PosiciÃ³n inicial: Esquina inferior derecha.
- Distingue drag de click: Solo abre el panel si el desplazamiento del puntero es <5px.

### Panel de chat

- Dimensiones: 380Ã—560px, mÃ¡x 100vh - 32px.
- PosiciÃ³n fija: Esquina inferior derecha (`fixed bottom-4 right-4`).
- Incluye:
  - **Header:** Icono, nombre "Coach IA", botones de nueva conversaciÃ³n y cerrar.
  - **Barra de uso de tokens:** Barra de progreso coloreada (verde â†’ Ã¡mbar â†’ rojo). Solo visible para atletas.
  - **Ãrea de mensajes:** Scroll vertical con burbujas de chat.
  - **Sugerencias iniciales:** Tres botones con consultas predefinidas (debilidades, actividades, plan semanal).
  - **Input:** Textarea autoexpandible, envÃ­o con Enter (Shift+Enter para nueva lÃ­nea).

### GestiÃ³n de mensajes

- Los mensajes del usuario se aÃ±aden inmediatamente como "pending" (optimistic UI).
- Mientras el backend responde, se muestra un indicador "Analizandoâ€¦" con spinner.
- Los mensajes del asistente renderizan Markdown bÃ¡sico (headers, bold, listas, cÃ³digo inline).
- Si un mensaje tiene `report_id`, se muestra un botÃ³n "Descargar PDF".

### Vista de sesiones

- BotÃ³n `ChevronLeft` en el header â†’ cambia a vista de sesiones.
- Lista de conversaciones anteriores ordenadas por fecha.
- Cada sesiÃ³n muestra preview del Ãºltimo mensaje y timestamp.
- BotÃ³n de eliminar (icono papelera) por sesiÃ³n.
- BotÃ³n "Nueva conversaciÃ³n" con icono `+`.

---

## 13. Frontend â€” IntegraciÃ³n en Informes

### SecciÃ³n en `ReportsPage.tsx`

Se aÃ±ade una secciÃ³n **"Informes IA"** al final de la pÃ¡gina de informes, despuÃ©s de los informes de actividad. Incluye:

- Header con icono `Bot` y tÃ­tulo.
- Texto explicativo: *"Informes generados por el Coach IA. Usa el chatbot para solicitar nuevos anÃ¡lisis."*
- Grid de cards (1/2/3 columnas responsivo) con cada informe:
  - TÃ­tulo con icono de IA.
  - DescripciÃ³n (truncada a 2 lÃ­neas).
  - Fecha de generaciÃ³n.
  - Fecha de expiraciÃ³n (si aplica, en Ã¡mbar).
  - BotÃ³n "Descargar" y botÃ³n de eliminar.
- Estado vacÃ­o amigable cuando no hay informes.

### Admin

Cuando un admin selecciona un atleta en el selector de la parte superior de la pÃ¡gina, la secciÃ³n "Informes IA" muestra los informes de ese atleta (usa `GET /ai-chat/reports/user/{id}`).

---

## 14. Frontend â€” Widget de dashboard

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

Muestra los **Ãºltimos 5 informes IA** con:
- TÃ­tulo y fecha.
- BotÃ³n de descarga directa.
- Texto "+N mÃ¡s en Informes" si hay mÃ¡s de 5.

El widget aparece en la secciÃ³n "Coach IA" del panel de personalizaciÃ³n del dashboard.

---

## 15. ConfiguraciÃ³n

### Variables de entorno (`.env`)

```env
# Obligatorio
DEEPSEEK_API_KEY=sk-xxxxxxxxxxxx

# Opcionales (con defaults)
DEEPSEEK_BASE_URL=https://api.deepseek.com     # URL base de la API
DEEPSEEK_MODEL=deepseek-v4-flash               # Modelo a usar
AI_DAILY_TOKEN_LIMIT=100000                     # Tokens/dÃ­a por usuario
AI_REPORT_TTL_DAYS=0                            # 0 = no expiran
AI_MAX_CONTEXT_MESSAGES=20                      # Mensajes de contexto por sesiÃ³n
```

### Settings en `config.py`

| Setting | Tipo | Default | Editable en .env |
|---|---|---|---|
| `DEEPSEEK_API_KEY` | `str` | `""` | SÃ­ |
| `DEEPSEEK_BASE_URL` | `str` | `https://api.deepseek.com` | SÃ­ |
| `DEEPSEEK_MODEL` | `str` | `deepseek-v4-flash` | SÃ­ |
| `AI_DAILY_TOKEN_LIMIT` | `int` | `100_000` | SÃ­ |
| `AI_REPORT_TTL_DAYS` | `int` | `0` | SÃ­ |
| `AI_MAX_CONTEXT_MESSAGES` | `int` | `20` | SÃ­ |

### TTL de informes

- `AI_REPORT_TTL_DAYS = 0` â†’ Los informes nunca expiran.
- `AI_REPORT_TTL_DAYS = 7` â†’ Los informes expiran 7 dÃ­as despuÃ©s de su creaciÃ³n.
- `AI_REPORT_TTL_DAYS = 30` â†’ Los informes expiran al mes.

La expiraciÃ³n se evalÃºa en:
1. `list_reports()`: Excluye informes expirados del listado.
2. `POST /cleanup`: Elimina fÃ­sicamente los informes expirados de la BD.

---

## 16. Despliegue y migraciÃ³n

### Primera vez

1. AÃ±adir las variables a `.env`:
   ```env
   DEEPSEEK_API_KEY=sk-tu-api-key-aqui
   ```

2. Desde `project/`, generar y aplicar la migraciÃ³n Alembic:
   ```bash
   podman-compose exec backend \
     alembic revision --autogenerate -m "add ai_chat tables"
   podman-compose exec backend \
     alembic upgrade head
   ```

3. Reiniciar los servicios:
   ```bash
   podman-compose restart backend
   ```

### No se necesitan nuevas dependencias

Todas las librerÃ­as que usa el mÃ³dulo ya estaban en `requirements.txt`:
- `httpx` â€” para llamadas a la API de DeepSeek.
- `fpdf2` + `matplotlib` â€” para generaciÃ³n de PDFs.
- `redis` â€” para conteo de tokens.

---

## 17. Walkthrough de la implementaciÃ³n

### Fase 1 â€” AnÃ¡lisis del proyecto

Antes de escribir una sola lÃ­nea, se analizÃ³ en profundidad:

- **DocumentaciÃ³n** (`docs/architecture.md`, `docs/api-reference.md`, `docs/frontend-widgets.md`): Para entender la filosofÃ­a del proyecto ahora centralizada en `docs/`.
- **Patrones de mÃ³dulos** (estructura router â†’ service â†’ repository, convenciones de nombres).
- **MÃ³dulo de informes existente** (`reports/`): Para reutilizar la estÃ©tica visual y el patrÃ³n de generaciÃ³n de PDFs.
- **Frontend**: React 18 + TypeScript + TanStack Query + Zustand + shadcn/ui + Tailwind + Lucide.
- **Sistema de widgets**: `widgetRegistry.tsx` y cÃ³mo registrar nuevos widgets.
- **Layout**: `AdminLayout.tsx` como punto de inyecciÃ³n global.
- **AutenticaciÃ³n**: JWT con `CurrentUser` / `AdminUser` + auto-refresh.
- **Modelos de datos**: Todas las tablas de otros mÃ³dulos que el agente necesita consultar.

### Fase 2 â€” ConfiguraciÃ³n (`config.py` + `.env.example`)

Se aÃ±adieron 6 variables nuevas a `Settings`:

```python
DEEPSEEK_API_KEY: str = ""
DEEPSEEK_BASE_URL: str = "https://api.deepseek.com"
DEEPSEEK_MODEL: str = "deepseek-v4-flash"
AI_DAILY_TOKEN_LIMIT: int = 100_000
AI_REPORT_TTL_DAYS: int = 0
AI_MAX_CONTEXT_MESSAGES: int = 20
```

Y sus equivalentes en `.env.example` para documentaciÃ³n.

### Fase 3 â€” Modelos de datos (`models.py`)

Se crearon 3 modelos SQLAlchemy siguiendo las convenciones existentes:

- **`ChatSession`**: Representa una conversaciÃ³n. `is_active` permite cerrar sesiones. `target_user_id` soporta el caso admin.
- **`ChatMessage`**: Mensajes individuales con `role` (user/assistant), `tokens_used` para auditorÃ­a, y `report_id` opcional.
- **`AiReport`**: PDF almacenado como `BYTEA` con `expires_at` para TTL configurable.

Se registrÃ³ el import en `alembic/env.py`.

### Fase 4 â€” DTOs (`schemas.py`)

Pydantic models para todas las peticiones y respuestas:

- `ChatMessageRequest`: Input del usuario (message + session_id + target_user_id).
- `ChatMessageOut`: Mensaje serializado con report_id/filename opcionales.
- `ChatResponse`: Wrapper con session_id y datos de token usage.
- `AiReportOut`, `TokenUsageOut`, `ChatSessionOut`.

### Fase 5 â€” Repository (`repository.py`)

Capa de acceso a BD con operaciones atÃ³micas:

- **Redis**: `get_tokens_used_today()`, `increment_tokens()` con clave daily y TTL 48h.
- **Sessions**: CRUD + `get_active_session()` para reanudar la Ãºltima sesiÃ³n.
- **Messages**: `add_message()` actualiza automÃ¡ticamente `updated_at` de la sesiÃ³n.
- **Reports**: CRUD + `delete_expired_reports()` para limpieza.

### Fase 6 â€” Acceso a datos (`data_access.py`)

8 funciones de solo lectura que consultan las tablas de otros mÃ³dulos (sin dependencias circulares â€” importan directamente los modelos):

- Todas filtran por `user_id` (seguridad).
- Devuelven dicts JSON-serializables (no objetos ORM).
- Helpers `_ser_date()` y `_ser_float()` para normalizaciÃ³n.

### Fase 7 â€” Prompts (`prompts.py`)

- **System prompt**: 60+ lÃ­neas en espaÃ±ol definiendo la identidad del Coach IA, los datos disponibles, un glosario de mÃ©tricas, los 3 tipos de respuesta con instrucciones detalladas, y reglas de comportamiento.
- **Tools**: 8 definiciones JSON Schema compatibles con el formato OpenAI function calling.

### Fase 8 â€” PDF Generator (`pdf_generator.py`)

- Clase `AiReportPDF` con header/footer coherente con `reports/utils.py`.
- 6 funciones de grÃ¡ficas con matplotlib (misma paleta de colores que los informes existentes).
- FunciÃ³n `generate_ai_report()` que ensambla todo: grÃ¡ficas automÃ¡ticas + secciones de anÃ¡lisis del modelo.

### Fase 9 â€” Servicio (`service.py`)

Orquestador principal con la funciÃ³n `chat()`:

- ValidaciÃ³n de rate limit.
- GestiÃ³n de sesiones (crear/reanudar).
- ConstrucciÃ³n del contexto (system prompt + resumen del atleta + historial).
- Loop de tool calling (mÃ¡x 6 rondas) con `_call_deepseek()` + `_execute_tool_call()`.
- AcumulaciÃ³n de datos en `collected_data` para la generaciÃ³n de PDFs.
- Persistencia de mensajes y actualizaciÃ³n de contadores.
- Excepciones tipadas: `RateLimitExceeded`, `ExternalAPIError`.

### Fase 10 â€” Router (`router.py`)

10 endpoints bajo `/api/v1/ai-chat/`:

- `POST /message` â€” Principal: envÃ­a mensaje y recibe respuesta.
- CRUD de sessions y reports.
- Token usage y cleanup.
- Manejo de errores HTTP apropiados (429 rate limit, 502 API error, 403 forbidden).

Se registrÃ³ el router en `main.py`.

### Fase 11 â€” Frontend: Hooks (`useAiChat.ts`)

8 hooks React Query:

- `useSendMessage()` â€” Mutation que invalida queries relacionados al completar.
- `useChatSessions()`, `useChatMessages()` â€” Queries de lectura.
- `useAiReports()` â€” Soporta `userId` param para vista admin.
- `useDownloadAiReport()` â€” Descarga vÃ­a fetch + blob + anchor click.
- `useTokenUsage()` â€” Auto-refetch cada 60 segundos.

### Fase 12 â€” Frontend: Chatbot (`AiChatBot.tsx`)

Componente complejo (~450 lÃ­neas) con:

- **`useDraggable` hook**: Pointer events para drag del FAB.
- **`renderMarkdown()`**: Parser ligero de Markdown a React elements (headers, bold, code, listas).
- **`ReportDownloadButton`**: BotÃ³n inline de descarga en mensajes con PDF.
- **`MessageBubble`**: Burbuja con estilo diferenciado usuario/asistente.
- **`SessionList`**: Vista de historial de conversaciones.
- **Componente principal**: Estado (open/view/sessionId/input/pending), lÃ³gica de envÃ­o optimista, auto-scroll, auto-focus.

### Fase 13 â€” IntegraciÃ³n en Informes (`ReportsPage.tsx`)

AÃ±adido `AiReportsSection` al final de la pÃ¡gina:

- Imports del hook `useAiReports`, `useDeleteAiReport`, `useDownloadAiReport`.
- Grid responsivo de cards con info del informe, descarga y eliminaciÃ³n.
- Soporta vista admin via el selector de atleta existente.

### Fase 14 â€” Widget de dashboard

- Nuevo componente `AiReportsWidget.tsx` con los Ãºltimos 5 informes.
- Registrado en `widgetRegistry.tsx` en la nueva secciÃ³n "Coach IA".
- Disponible en el panel de personalizaciÃ³n del dashboard.

### Archivos creados (13)

| # | Archivo | LÃ­neas |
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
| 7 | `frontend/src/modules/dashboard/widgetRegistry.tsx` | +import + entrada + secciÃ³n |

