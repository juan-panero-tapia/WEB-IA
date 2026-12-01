# Módulo: Academy

Base de conocimiento para atletas. Los admins crean y publican artículos en Markdown organizados en categorías jerárquicas; los atletas los leen filtrados por categoría o mediante búsqueda. También pueden importar publicaciones públicas de Instagram para convertirlas en carruseles internos con PDF descargable. El ciclo de vida del contenido pasa por `draft → published` con la posibilidad de revertir a borrador.

---

## Índice

1. [Visión general](#1-visión-general)
2. [Modelo de contenido](#2-modelo-de-contenido)
3. [Arquitectura del módulo](#3-arquitectura-del-módulo)
4. [Modelos de base de datos](#4-modelos-de-base-de-datos)
5. [Endpoints](#5-endpoints)
6. [Frontend](#6-frontend)
7. [Decisiones de diseño](#7-decisiones-de-diseño)

---

## 1. Visión general

La Academy sirve a dos perfiles de usuario con vistas distintas:

- **Atleta** — navega artículos publicados, filtra por categoría, busca por texto. Solo ve contenido con `status = "published"`.
- **Admin** — gestiona categorías, crea/edita/publica/despublica artículos. Ve todos los artículos incluyendo borradores (con badge visual).

No hay sistema de permisos granular por artículo en esta fase — cuando se implemente el módulo de permisos (sprint 18) se añadirá la capacidad de restringir categorías por atleta.

---

## 2. Modelo de contenido

### Categorías

Las categorías son jerárquicas con **un nivel de profundidad recomendado** (raíz → subcategoría). El campo `parent_id` admite jerarquías más profundas pero el frontend solo renderiza dos niveles en el sidebar.

Ejemplos:
```
Fisiología
├── HRV
├── VO2max
└── Umbrales
Nutrición
├── Hidratación
└── Carga de carbohidratos
Entrenamiento
└── Periodización
```

### Artículos

Cada artículo tiene:
- **`title`** — título visible
- **`slug`** — identificador URL-safe único, autogenerado a partir del título en el frontend
- **`body`** — contenido en Markdown (se renderiza en el frontend con un renderer básico)
- **`category_id`** — categoría asignada (opcional)
- **`tags`** — array de strings almacenado en JSONB; sirven como metadatos adicionales y se muestran en el listado y el artículo
- **`status`** — `draft` (solo admins) o `published` (visible a todos)
- **`source_info`** — referencia de la fuente (URL, libro, autor); se muestra en italic bajo el título
- **`published_at`** — se registra automáticamente al llamar a `POST /academy/articles/{id}/publish`

---

## 3. Arquitectura del módulo

```
backend/app/modules/academy/
├── __init__.py
├── models.py       — AcademyCategory, AcademyArticle
├── schemas.py      — CategoryIn, CategoryOut, ArticleIn, ArticleUpdateIn,
│                     ArticleOut, ArticleSummaryOut
├── repository.py   — CRUD de categorías y artículos con búsqueda full-text ilike
├── service.py      — validación de slugs únicos, serialización, lógica publish/unpublish
└── router.py       — 11 endpoints FastAPI bajo /academy
```

```
frontend/src/modules/academy/
├── types.ts
├── hooks/
│   └── useAcademy.ts          — TanStack Query hooks
└── pages/
    ├── AcademyPage.tsx         — /academy: browse con sidebar de categorías + búsqueda
    ├── ArticlePage.tsx         — /academy/:articleId: lectura con renderer Markdown
    └── AcademyAdminPage.tsx    — /academy/admin: gestión de artículos y categorías (admin)
```

---

## 4. Modelos de base de datos

### `academy_categories`

| Columna | Tipo | Notas |
|---|---|---|
| `id` | int PK | |
| `name` | varchar(100) | Nombre visible |
| `slug` | varchar(120) | URL-safe, único — `[a-z0-9-]` |
| `parent_id` | int FK(self) nullable | SET NULL en cascada |
| `description` | text nullable | |
| `order` | int | Default 0; menor = primero en la lista |
| `created_at` | timestamptz | |

**Índices:** `slug` (unique), `parent_id`.

### `academy_articles`

| Columna | Tipo | Notas |
|---|---|---|
| `id` | int PK | |
| `title` | varchar(300) | |
| `slug` | varchar(320) | URL-safe, único — `[a-z0-9-]` |
| `body` | text | Contenido Markdown |
| `category_id` | int FK(academy_categories) nullable | SET NULL si se borra la categoría |
| `tags` | jsonb | `["tag1", "tag2"]` |
| `status` | varchar(20) | `draft` \| `published` |
| `source_info` | varchar(500) nullable | Fuente de referencia |
| `author_id` | int FK(users) nullable | SET NULL si se borra el usuario |
| `published_at` | timestamptz nullable | Se registra al publicar |
| `created_at` | timestamptz | |
| `updated_at` | timestamptz | Auto-actualizado |

**Índices:** `slug` (unique), `category_id`, `status`.

**Migración:** `0013_create_academy_tables.py`

---

## 5. Endpoints

11 endpoints bajo el prefijo `/academy`. Ver detalle en [`docs/api-reference.md` → Sección 7](../api-reference.md#7-academy).

| Categoría | Endpoints | Auth |
|---|---|---|
| Categorías (read) | `GET /academy/categories` | Cualquier rol |
| Categorías (write) | `POST, PUT /academy/categories` · `DELETE /academy/categories/{id}` | `admin` |
| Artículos (read) | `GET /academy/articles` · `GET /academy/articles/{id}` | Cualquier rol (atletas: solo `published`) |
| Artículos (write) | `POST /academy/articles` · `PUT /academy/articles/{id}` · `DELETE /academy/articles/{id}` | `admin` |
| Instagram (write) | `POST /academy/instagram-posts/import` · `POST /academy/instagram-posts` · `PUT /academy/instagram-posts/{id}` · `DELETE /academy/instagram-posts/{id}` | `admin` |
| Publicación | `POST /academy/articles/{id}/publish` · `POST /academy/articles/{id}/unpublish` | `admin` |

---

## 6. Frontend

### Rutas

| Ruta | Componente | Acceso |
|---|---|---|
| `/academy` | `AcademyPage` | Cualquier rol autenticado |
| `/academy/:articleId` | `ArticlePage` | Cualquier rol autenticado |
| `/academy/admin` | `AcademyAdminPage` | Cualquier rol (la página hace guardia por rol internamente) |

**Nota de enrutamiento:** React Router v6 resuelve `/academy/admin` como ruta estática antes de `/academy/:articleId` (los segmentos fijos tienen prioridad), por lo que no hay conflicto aunque la ruta admin esté declarada después.

### `AcademyPage` (`/academy`)

- Sidebar izquierdo con árbol de categorías (raíz + subcategorías)
- Área principal con listado de artículos en cards
- Campo de búsqueda con debounce (300 ms)
- Los admins ven un badge "Borrador" en artículos no publicados
- Botón "Gestionar contenido" visible solo para admins (navega a `/academy/admin`)

### `ArticlePage` (`/academy/:articleId`)

- Breadcrumb de vuelta a `/academy`
- Header del artículo: categoría, tags, fecha, fuente
- Cuerpo renderizado con un renderer Markdown básico (headings, párrafos, listas ul/ol, `---`)
- Botones de admin: **Editar** (navega a `/academy/admin?edit=<id>`) y **Publicar / Volver a borrador**

### `AcademyAdminPage` (`/academy/admin`)

Dos pestañas:

**Artículos:**
- Formulario inline para crear/editar artículos (textarea Markdown con fuente monospace)
- Lista de todos los artículos con acciones: Publicar / A borrador · Editar · ×
- El parámetro `?edit=<id>` abre el formulario de edición directamente (usado desde `ArticlePage`)
- Los slugs se auto-generan a partir del título (con normalización de acentos y caracteres especiales)

**Instagram:**
- Importación automática desde una URL pública de Instagram
- El backend intenta resolver caption, imágenes del carrusel y genera un PDF descargable
- Tras importar, el borrador queda abierto en el formulario para revisar título, notas y publicación

**Categorías:**
- Formulario inline para crear/editar categorías
- Lista de categorías con nombre, slug, padre y descripción
- Acciones: Editar · ×

### Hooks (`useAcademy.ts`)

| Hook | Descripción |
|---|---|
| `useCategories` | Lista todas las categorías |
| `useCreateCategory` | Mutation: crear categoría |
| `useUpdateCategory` | Mutation: actualizar categoría |
| `useDeleteCategory` | Mutation: eliminar categoría |
| `useArticles(opts)` | Lista artículos con filtros opcionales (status, category_id, search, page, per_page) |
| `useArticle(id)` | Artículo completo por ID (incluye body) |
| `useCreateArticle` | Mutation: crear artículo (queda en draft) |
| `useUpdateArticle` | Mutation: actualizar campos de un artículo |
| `usePublishArticle` | Mutation: publicar artículo |
| `useUnpublishArticle` | Mutation: revertir artículo a draft |
| `useDeleteArticle` | Mutation: eliminar artículo |

---

## 7. Decisiones de diseño

**Markdown renderizado en cliente, no en servidor.** El backend almacena el Markdown en crudo. El renderer del frontend es deliberadamente simple (headings, párrafos, listas) para evitar dependencias pesadas. Si en fases futuras se necesita soporte completo de Markdown (tablas, código, imágenes), se puede sustituir por `react-markdown` sin cambiar el backend.

**Sin body en el listado.** `GET /academy/articles` devuelve `ArticleSummary` sin el campo `body` para mantener la respuesta ligera cuando hay muchos artículos. El cuerpo solo se descarga al abrir el artículo (`GET /academy/articles/{id}`).

**Slugs únicos gestionados por el cliente.** El frontend auto-genera el slug a partir del título (slugify) pero permite edición manual. La validación de unicidad la hace el backend (`409 Conflict` si ya existe). Esta elección simplifica el backend y da al admin control total sobre las URLs.

**Ciclo draft → published sin estados intermedios.** No hay `pending_review` ni aprobación multi-nivel en esta fase. El admin es el autor y el publicador. Si en el futuro se añaden redactores, se puede añadir el estado `pending_review` sin romper la API (el campo `status` es un `varchar` libre validado con `Literal` en Pydantic).
