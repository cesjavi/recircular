# ReCircular — Registro de progreso y criterios de aceptación

**Última actualización:** 2026-12-28  
**Fase actual:** Fase 1 / P02 (PostgreSQL, PostGIS y RLS) — En progreso (pendiente ejecución contra DB Supabase dev aislada)  
**Próximo paso recomendado:** Conectar un proyecto Supabase remoto exclusivo de desarrollo (`DATABASE_URL` / `npx supabase link`) o instalar Docker para ejecutar migraciones y `supabase/tests/rls_and_constraints.sql`; luego avanzar a **P03 — Auth, perfiles y organizaciones**.

---

## 1. Estado de fases y prompts

| Prompt | Fase | Descripción | Estado | Notas / Bloqueos |
|---|---|---|---|---|
| P00 | 0–1 | Inicialización, reglas, ADR y documentación base | `done` | Repo Git inicializado en `main`; `ROADMAP.md` refinado a v1.1 y movido a `docs/ROADMAP.md`; creados `AGENTS.md`, `docs/PROGRESS.md`, `docs/ARCHITECTURE.md`, `docs/adr/0001-stack.md`, `docs/adr/0002-pickup-flow-and-capacity.md`, `README.md` y `.gitignore`. |
| P01 | 1 | Scaffold Next.js, Tailwind, tests y CI | `done` | Next.js `16.5.3` + React `19.3.1` + TS `5.9.3` strict + Tailwind `4.3.5` + ESLint + Vitest + Playwright + `.github/workflows/ci.yml` + `/api/healthz` + layout 360px/teclado + manifest/offline. Desplegado y verificado en Vercel (`https://recircular-nu.vercel.app`). |
| P02 | 1 | Esquema PostgreSQL, PostGIS, `btree_gist` y RLS | `in_progress` | Migraciones SQL MVP (`20261228190000`–`190300`), `supabase/config.toml`, `supabase/seed.sql`, `supabase/tests/rls_and_constraints.sql`, `src/types/database.ts` y guardas estáticas creados. **Bloqueo de entorno:** sin Docker ni `DATABASE_URL` de Supabase dev configurados, por lo que las migraciones y pruebas RLS SQL aún no se ejecutaron contra PostgreSQL real. |
| P03 | 1 | Auth SSR, perfiles, organizaciones y roles | `pending` | Depende de P01 y P02. |
| P04 | 2A | Publicaciones, fotos saneadas (EXIF) y privacidad | `pending` | Depende de P02 y P03. |
| P05 | 2A | Mapa MapLibre y búsqueda espacial pública | `pending` | Depende de P04 y proveedor/estilo de mapas configurable. |
| P06 | 2A | Composteras, capacidad y cobertura (barrios CABA) | `pending` | Depende de P02, P03 y dataset GeoJSON de barrios/comunas CABA. |
| P07 | 2A | Motor de matching determinista | `pending` | Depende de P04 y P06. |
| P08 | 2B | Reservas, asignaciones, retiros y concurrencia | `pending` | Depende de P07; requiere DB real para tests de concurrencia. |
| P09 | 2B | Recepción, rechazo y trazabilidad MVP | `pending` | Depende de P08. |
| P10 | 2B | Alertas, outbox, cron, moderación y admin | `pending` | Depende de P08 y P09. |
| P11 | 2C | Release candidate MVP y preparación piloto CABA | `pending` | Requiere AC-01 a AC-19 verificados y acuerdos reales de Fase 0. |
| P12 | 3 | Recurrencias y logística cooperativa | `pending` | Post-MVP. |
| P13 | 4 | Trazabilidad de compost y lotes | `pending` | Post-MVP. |
| P14 | 5 | IA supervisada (feature flag) | `pending` | Post-MVP. |
| P15 | 5 | Optimización de rutas e impacto | `pending` | Post-MVP. |
| P16 | 6 | Sostenibilidad, hardening y expansión | `pending` | Post-MVP. |
| P17 | Todas | Revisión crítica aplicada a cada fase | `pending` | Ejecutar al cierre de cada fase antes de integrar. |

---

## 2. Matriz de criterios de aceptación (AC-01 a AC-22)

Estados permitidos: `pending` | `in_progress` | `verified` | `blocked`.  
Regla: ningún criterio puede pasar a `verified` sin evidencia reproducible ejecutada.

| ID | Criterio | Fase / Prompt | Estado | Evidencia verificada |
|---|---|---|---|---|
| AC-01 | Usuario inicia/cierra sesión y no accede a datos privados de otros usuarios. | P03 | `pending` | — |
| AC-02 | Organización no verificada no puede aceptar un retiro operativo de orgánicos ni recibirlo como sitio habilitado. | P03 / P06 | `pending` | — |
| AC-03 | Vecino publica material permitido con ventana y ubicación; orgánicos mezclados o no admitidos se rechazan o envían a revisión. | P04 | `pending` | — |
| AC-04 | Consulta pública jamás devuelve dirección, EXIF, coordenada original ni notas privadas. | P02 / P04 / P05 / P07 | `in_progress` | Tablas privadas separadas (`listing_private_locations`, `compost_site_private_locations`), grants revocados a `anon`, `private.snap_to_public_grid` y pruebas SQL escritas en P02. **Pendiente ejecución contra PostgreSQL real** y capa API/EXIF en P04–P05. |
| AC-05 | Búsqueda por radio y cobertura devuelve casos esperados, incluidos bordes; filtros y paginación funcionan. | P05 / P06 / P07 | `pending` | — |
| AC-06 | Foto falsa por extensión, sobredimensionada o de otro usuario es rechazada; objeto listo no contiene EXIF. | P04 | `pending` | — |
| AC-07 | Sitio sin cupo, fuera de cobertura o material incompatible no aparece como match elegible. | P06 / P07 | `pending` | — |
| AC-08 | Con dos solicitudes concurrentes para una publicación, solo una reserva activa se confirma. | P08 | `pending` | — |
| AC-09 | Dos publicaciones reservando el mismo cupo simultáneamente no exceden capacidad. | P08 | `pending` | — |
| AC-10 | Repetir mutación con igual clave no duplica retiro/evento; misma clave con payload distinto da 409. | P08 / P09 | `pending` | — |
| AC-11 | Cancelación o vencimiento libera reserva una sola vez; después de retiro requiere resolución de excepción. | P08 / P10 | `pending` | — |
| AC-12 | Solo recuperador asignado registra retiro; solo operador autorizado registra recepción. | P08 / P09 | `pending` | — |
| AC-13 | Recepción parcial registra aceptado y rechazado; datos coherentes y diferencias con peso estimado visibles. | P09 | `pending` | — |
| AC-14 | Dashboard cuenta kg aceptados una vez y no confunde estimados con medidos. | P09 / P13 | `pending` | — |
| AC-15 | Notificaciones se entregan eventualmente sin duplicación lógica; fallo externo no rompe la transacción. | P10 | `pending` | — |
| AC-16 | Moderación oculta publicación; auditoría registra actor, acción y motivo. | P10 | `pending` | — |
| AC-17 | PWA usable a 360 px y con teclado; lista alternativa al mapa; estados offline claros. | P01 / P05 | `in_progress` | P01 verificado con Vitest + Playwright (`mobile-360` y `desktop-chromium`): 0 desborde horizontal en 6 rutas, skip-link por teclado, alternancia Lista/Mapa, manifest válido y `/offline` + banner `navigator.onLine`. Pendiente mapa MapLibre real en P05. |
| AC-18 | Pruebas negativas RLS y Storage pasan incluso si se llaman APIs de Supabase directamente. | P02 / P03 / P06 / P08 / P10 | `in_progress` | RLS habilitada en el 100% de las tablas MVP (verificado estáticamente) y suite `supabase/tests/rls_and_constraints.sql` escrita (anónimo, vecino cruzado, org pendiente, autoverificación, alteración directa de `reserved_kg`). **Pendiente ejecución contra PostgreSQL real** (sin DB accesible aún). |
| AC-19 | Build, lint, typecheck, unit/integration/E2E y migraciones reproducibles en CI con entornos aislados. | P01 / P02 / P11 | `in_progress` | P01 verificado localmente (`npm run lint`, `typecheck`, `test` 10/10, `build`, `test:e2e` 10/10) y workflow `.github/workflows/ci.yml` creado. Pendiente corrida remota en GitHub Actions y etapas DB/RLS/integración en P02–P11. |
| AC-20 | Lote no consume más kg de los aceptados; distribución no excede salida medida. | P13 (Fase 4) | `pending` | — |
| AC-21 | Generación recurrente no duplica publicaciones al reintentar; rutas respetan ventanas. | P12 (Fase 3) | `pending` | — |
| AC-22 | Propuesta IA no cambia categoría automáticamente ni autoriza material; revisión humana y opción manual. | P14 (Fase 5) | `pending` | — |

---

## 3. Bitácora de ejecución

### 2026-12-28 — P02: Esquema MVP PostgreSQL, PostGIS, `btree_gist` y RLS (autoría completa; pendiente ejecución en DB real)
- **Qué se realizó:**
  - Configuración base en `supabase/config.toml` y 4 migraciones SQL versionadas en `supabase/migrations/`:
    - `20261228190000_01_extensions_and_types.sql`: extensiones `pgcrypto`, `postgis`, `btree_gist`, esquema `private` y enums del dominio MVP.
    - `20261228190100_02_core_tables_and_constraints.sql`: 24 tablas MVP (incluyendo `platform_roles`, `organization_invitations`, separación `listing_private_locations` / `compost_site_private_locations`, `site_capacity_slots` con `EXCLUDE USING gist` anti-solapamiento y `reserved_kg + accepted_kg <= max_kg`, índices únicos parciales de reserva/retiro activo, `rate_limit_buckets`, triggers anti-autoverificación, validación de orgánicos admitidos e inmutabilidad append-only de `events` y `receptions`). Sin tablas post-MVP.
    - `20261228190200_03_materials_catalog.sql`: catálogo de referencia (orgánicos admitidos, materiales prohibidos deshabilitados, secos y objetos).
    - `20261228190300_04_security_helpers_and_rls.sql`: helpers `SECURITY DEFINER` con `SET search_path` fijo y `REVOKE ALL FROM PUBLIC`, `private.snap_to_public_grid(500m)`, protección contra alteración directa de `reserved_kg`/`accepted_kg`, grants mínimos por tabla/columna y RLS habilitada con políticas positivas/negativas en las 24 tablas de `public`.
  - Seed 100% sintético (`supabase/seed.sql`) y suite transaccional de tests SQL (`supabase/tests/rls_and_constraints.sql`) con `ROLLBACK` final.
  - Tipos TypeScript sincronizados (`src/types/database.ts`), script `scripts/db-types.mjs` (`npm run db:types`), comando `npm run db:test:rls` y guardas estáticas (`src/lib/supabase/schema-migrations.test.ts`).
- **Qué se verificó (evidencia real ejecutada):**
  - `npm run lint`: pasó (0 errores, 0 advertencias).
  - `npm run typecheck`: pasó (0 errores).
  - `npm run test`: 5 archivos, 14/14 tests aprobados (incluidas las 4 guardas estáticas sobre migraciones SQL).
  - `npm run build`: compilación Next.js 16.5.3 exitosa.
  - Disponibilidad de `psql` en esta estación Windows (verificado).
- **Qué NO se pudo verificar (bloqueo de entorno documentado):**
  - **No existe Docker instalado ni proyecto Supabase remoto (`DATABASE_URL`) conectado en esta estación.** Por lo tanto, NO se ejecutaron aún las migraciones desde cero, el seed ni `supabase/tests/rls_and_constraints.sql` contra PostgreSQL real; **AC-04 y AC-18 NO se marcan como verificados**.
- **Comandos pendientes en cuanto haya una DB Supabase dev aislada:**
  1. Aplicar migraciones: `npx supabase link --project-ref <DEV_REF>` y `npx supabase db push` (o vía `psql "$DATABASE_URL"` en orden `01`→`04`).
  2. Ejecutar tests SQL/RLS: `npm run db:test:rls` (o `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/rls_and_constraints.sql`).
  3. Regenerar tipos desde DB real: `npm run db:types`.

### 2026-12-28 — P01: Scaffold, layout accesible y CI
- **Qué se realizó:**
  - Scaffold Next.js `16.5.3` (App Router) + React `19.3.1` + TypeScript `5.9.3` (`strict: true`) + Tailwind CSS `4.3.5` + Zod `4.6.7`, con versiones exactas fijadas en `package.json` y `package-lock.json`.
  - Estructura modular del roadmap (`src/app/(public)`, `(auth)`, `(dashboard)`, `api/healthz`, `src/components`, `src/features`, `src/lib`, `src/types`, `tests/e2e`, `public/`).
  - Layout responsive y accesible con navegación **Inicio**, **Mapa**, **Publicar**, **Mis retiros** y **Perfil**, skip-link de teclado, barra inferior móvil 360 px, identidad visual enfocada en compostaje sin datos ficticios presentados como reales, manifest PWA (`public/manifest.webmanifest` + iconos SVG locales), banner offline y página `/offline`.
  - `.env.example` sin credenciales y validación Zod separada para cliente (`src/lib/env/public.ts`) y servidor (`src/lib/env/server.ts`, sin exponer secretos).
  - Endpoint `GET /api/healthz` con `Cache-Control: no-store` y `X-Request-Id` validado, sin detalles internos ni secretos.
  - Workflow CI en `.github/workflows/ci.yml` (`npm ci`, `lint`, `typecheck`, `test`, `build`).
- **Qué se verificó (evidencia real ejecutada):**
  - `npm run lint`: pasó (0 errores, 0 advertencias).
  - `npm run typecheck`: pasó (0 errores).
  - `npm run test`: 4 archivos, 10/10 tests aprobados.
  - `npm run build`: compilación Turbopack y prerender de 9 rutas exitosos.
  - `npm run test:e2e`: 10/10 tests Playwright aprobados en `mobile-360` (360×780) y `desktop-chromium` (1280×800), cubriendo `/api/healthz`, `/manifest.webmanifest`, cero desborde horizontal en las 6 rutas, foco de teclado en skip-link y alternancia Lista/Mapa.
  - Despliegue en Vercel (`cesjavis-projects/recircular`, primer deploy asignado por Vercel a `https://recircular-nu.vercel.app`, futuros `vercel deploy` irán a preview): verificado `GET /` (`HTTP 200`) y `GET /api/healthz` (`HTTP 200`, `Cache-Control: no-store, max-age=0`, sin secretos).
- **Qué NO se pudo verificar todavía:**
  - Ejecución remota del workflow de GitHub Actions (sin remoto Git configurado aún).
  - Migraciones, PostGIS, RLS y pruebas de integración (corresponden a P02).
- **Siguientes pasos:**
  1. Definir entorno Supabase aislado de desarrollo (proyecto Supabase remoto sin Docker, o instalar Docker Desktop) y avanzar a **P02 — PostgreSQL, PostGIS y RLS**.

### 2026-12-28 — P00: Inicialización y reglas del agente
- **Qué se realizó:**
  - Inspección inicial del workspace (`d:\sistemas\reciclar`): contenía únicamente `ROADMAP.md` y no era un repositorio Git.
  - Verificación de herramientas locales: `git` 2.55.0, `node` v24.18.0 y `npm` 11.16.0 disponibles; `docker` y `supabase` CLI **no encontrados**.
  - Inicialización de Git (`git init -b main`) y creación de `.gitignore` base.
  - Revisión y actualización de `ROADMAP.md` a versión 1.1, movido a `docs/ROADMAP.md` (con precisiones de flujo trilateral, `platform_roles`, `organization_invitations`, reconciliación de slots con `reserved_kg` + `accepted_kg` + `btree_gist`, anti-triangulación sobre `public_location`, notificaciones in-app en transacción, rate limiting en Postgres y foco de piloto CABA en orgánicos + barrios/comunas).
  - Creación de `AGENTS.md`, `docs/PROGRESS.md`, `docs/ARCHITECTURE.md`, `docs/adr/0001-stack.md`, `docs/adr/0002-pickup-flow-and-capacity.md` y `README.md`.
- **Qué se verificó:**
  - Presencia y versiones de `git`, `node` y `npm`.
  - Integridad de la estructura documental creada.
- **Qué NO se pudo verificar:**
  - Ejecución de build, lint, typecheck, migraciones SQL o tests (no existe scaffold ni base de datos conectada en P00).
  - Disponibilidad de entorno Docker/Supabase local (no instalado en esta estación Windows).
- **Siguientes pasos:**
  1. Revisar el diff de P00 y realizar el commit inicial si el usuario lo aprueba.
  2. Ejecutar **P01 — Scaffold y CI** (Next.js App Router, TypeScript strict, Tailwind, Vitest, Playwright, `/api/healthz`, CI).
  3. Antes de **P02**, definir credenciales de un proyecto Supabase remoto de desarrollo aislado (o instalar Docker Desktop) para poder ejecutar y probar migraciones y RLS reales.
