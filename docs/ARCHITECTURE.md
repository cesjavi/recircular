# ReCircular — Arquitectura técnica

**Versión:** 1.0 · 28/12/2026  
**Ámbito:** MVP operativo y base evolutiva (Fases 1–6)  
**Referencias:** [ROADMAP.md](ROADMAP.md), [ADR-0001](adr/0001-stack.md), [ADR-0002](adr/0002-pickup-flow-and-capacity.md)

---

## 1. Visión arquitectónica

ReCircular se construye como un **monolito modular** en Next.js (App Router) desplegado en Vercel, respaldado por **Supabase** (Auth, PostgreSQL con PostGIS + `btree_gist`, Storage privado y funciones RPC transaccionales).

```mermaid
flowchart TD
  U[Vecinos y comercios] --> W[Next.js App Router PWA]
  C[Cooperativas y recuperadores] --> W
  H[Composteras y huertas] --> W
  M[Moderadores y admin] --> W

  W --> AUTH[Supabase Auth SSR]
  W --> API[Route Handlers /api/v1]
  W --> MAP[MapLibre GL JS + proveedor de tiles]

  API --> SVC[Dominio y validación Zod]
  SVC --> DB[(PostgreSQL + PostGIS + btree_gist + RLS)]
  SVC --> RPC[RPCs transaccionales SQL]
  SVC --> ST[Supabase Storage privado]
  RPC --> DB

  DB --> EV[Eventos append-only + notificaciones in-app + outbox]
  SCHED[Cron / Scheduler autenticado] --> JOB[/api/v1/jobs/dispatch]
  JOB --> EV
  JOB --> EXT[Adaptador Email / Notificaciones externas]
```

### Principios de diseño
1. **Un solo monolito modular primero:** evitar microservicios, colas distribuidas externas o infraestructura adicional hasta tener cuellos de botella medidos.
2. **Defensa en profundidad:** las validaciones viven en UI, Route Handlers (Zod + autorización de dominio) y en PostgreSQL (constraints, RPCs transaccionales y RLS). La base de datos nunca confía en el navegador.
3. **Privacidad por separación estructural:** los datos de ubicación exacta y notas privadas se alojan en tablas separadas con RLS estricto, jamás mezclados en DTOs públicos.
4. **Proveedores sustituibles detrás de interfaces:** mapas/geocodificación, correo transaccional y almacenamiento se consumen vía adaptadores (`src/lib/` y `src/server/`) con mocks locales para tests.

---

## 2. Estructura objetivo del repositorio

```text
recircular/
  src/
    app/
      (public)/          # Portada, mapa público, detalle sanitizado, fallback offline
      (auth)/            # Login, registro, callback, recuperación
      (dashboard)/       # Publicar, mis retiros (UX campo), panel cooperativa, panel compostera, moderación
      api/
        healthz/         # Chequeo de salud sin secretos
        v1/              # Contrato REST JSON versionado
    components/          # UI reutilizable accesible (mobile-first 360px + teclado)
    features/            # Módulos de dominio en UI/estado
      auth/
      organizations/
      listings/
      map/
      matching/
      pickups/
      compost/           # Fase 4
      moderation/
      notifications/
    lib/
      supabase/          # Clientes SSR browser/server y helper server-only controlado
      geo/               # Grilla pública determinista, validaciones WGS84, adaptador geocoder
      validation/        # Esquemas Zod y DTOs compartidos
      permissions/       # Guardas de UI (no reemplazan autorización de servidor/RLS)
      observability/     # Logs estructurados sin PII + requestId
    server/
      services/          # Casos de uso y orquestación
      repositories/      # Acceso a DB/RPC tipado
      jobs/              # Dispatcher de outbox y vencimientos
    types/               # Tipos generados de DB y contratos internos
  supabase/
    migrations/          # SQL versionado (tablas, PostGIS, constraints, RPC, RLS)
    seed.sql             # Solo datos sintéticos
    tests/               # Pruebas negativas y positivas de RLS/constraints
  tests/
    integration/         # API, concurrencia, idempotencia
    e2e/                 # Playwright (flujos clave, 360px, teclado)
  docs/
    ROADMAP.md
    PROGRESS.md
    ARCHITECTURE.md
    adr/
```

---

## 3. Modelo de datos, seguridad y privacidad

### Separación de identidad y autorización
- **Usuarios (`profiles`):** 1:1 con `auth.users`, sin exponer email públicamente.
- **Roles de plataforma (`platform_roles`):** `moderator` y `admin` gestionados en tabla protegida, nunca editables por el propio usuario ni derivados de `user_metadata`.
- **Organizaciones (`organizations`, `organization_members`, `organization_invitations`):**
  - Toda organización nace sin verificación (`pending`); la verificación es una acción administrativa auditada.
  - Invitaciones por email con `token_hash` y vencimiento para invitar miembros antes de que creen cuenta.
  - Ninguna organización no verificada puede aceptar retiros de orgánicos ni habilitar cupos como sitio receptor.

### Privacidad espacial y anti-triangulación
- Al crear/editar una publicación o sitio:
  - La dirección exacta, notas de retiro y punto exacto (`precise_location`) se almacenan en `listing_private_locations` / `compost_site_private_locations`.
  - El servidor calcula `public_location` mediante una **grilla determinista** (celdas de ~500 m, configurable) y la almacena en `listings` / `compost_sites`.
- En `GET /api/v1/listings`:
  - `ST_DWithin` y `ST_Distance` se ejecutan **exclusivamente sobre `public_location`**. Nunca se filtra ni se ordena contra `precise_location` en consultas públicas, evitando triangulación por ajuste de radio.
- El acceso a `GET /api/v1/pickups/:id/meeting-point` se concede únicamente a los intervinientes autorizados de un retiro activo.

### Imágenes y Storage privado
- Carga en dos pasos: solicitud de URL firmada acotada (`POST /listings/:id/photos`) + validación y saneamiento (`POST .../complete`).
- En el paso `complete`: verificación real de tipo (magic bytes), límite de tamaño/dimensiones, re-codificación respetando orientación EXIF para eliminar todo metadato y borrado del objeto crudo original. Si el saneamiento falla, la foto queda no visible públicamente.

### Seguridad de API
- Validación de `Origin`/`Referer` en mutaciones con sesión por cookie (CSRF).
- Rate limiting persistente mediante tabla/RPC liviana en PostgreSQL en MVP (migrable a Upstash Redis si la carga medida lo requiere).
- Sin `SUPABASE_SERVICE_ROLE_KEY` en el cliente; uso acotado en servidor únicamente para tareas internas controladas (p. ej. jobs y verificación administrativa cuando corresponda) preservando RLS en operaciones normales.

---

## 4. Transacciones, capacidad y asincronía

Ver detalle completo en [ADR-0002](adr/0002-pickup-flow-and-capacity.md):

- **Capacidad sin solapamientos:** `site_capacity_slots` usa `EXCLUDE USING gist (site_id WITH =, tstzrange(start_at, end_at) WITH &&)` (vía `btree_gist`) y `CHECK (reserved_kg >= 0 AND accepted_kg >= 0 AND reserved_kg + accepted_kg <= max_kg)`.
- **Reserva atómica:** RPC transaccional que bloquea publicación + slot, revalida verificación/membresía/reglas/vigencia/cupo, fija `reserved_kg` en la solicitud y el retiro, incrementa `site_capacity_slots.reserved_kg` y escribe evento + notificación in-app + `outbox`.
- **Idempotencia:** tabla `idempotency_records` con `UNIQUE(actor_id, operation, key)` y comparación de `payload_hash` (`409` ante payload divergente).
- **Notificaciones y vencimientos independientes del plan de cron:**
  - Notificaciones in-app se insertan dentro de la misma transacción DB (disponibles de inmediato sin esperar cron).
  - Vencimientos se evalúan también de forma *lazy* en lecturas y transacciones críticas (`expires_at > now()`).
  - `/api/v1/jobs/dispatch` (autenticado con `CRON_SECRET`) procesa lotes pequeños de barrido de vencimientos y envíos externos del `outbox` con backoff y recuperación de locks vencidos.

---

## 5. Límites de alcance del MVP

- **Incluido en MVP Piloto CABA:** circuito de orgánicos separados en origen de punta a punta, cobertura por selección de barrios/comunas oficiales de CABA (o GeoJSON validado) como `MultiPolygon`, UX móvil liviana de campo para recuperadores, mapa + lista accesible, moderación e indicadores sin doble conteo.
- **Diferido a post-piloto / fases posteriores:** operación completa de reciclables secos (`dry`) y objetos (`reuse`), borradores offline en Service Worker, editor GIS libre de polígonos, recurrencias y rutas (Fase 3), lotes/maduración/distribución de compost (Fase 4), IA asistida (Fase 5) y módulos comerciales (Fase 6).
- **Excluido explícitamente:** app nativa, pagos/tokenización, sensores IoT, blockchain y optimización de rutas antes de validar operación real.
