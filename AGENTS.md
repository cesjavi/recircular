# AGENTS.md — Reglas de ingeniería y operación para ReCircular

Este documento define las reglas obligatorias para cualquier agente o desarrollador que trabaje en este repositorio. Ante cualquier duda de alcance o arquitectura, consultar [docs/ROADMAP.md](docs/ROADMAP.md), [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) y los ADR en `docs/adr/`.

---

## 1. Stack y estándares obligatorios

- **Frontend / Fullstack:** Next.js (App Router), React, TypeScript en modo estricto (`strict: true`, sin `any` ni `@ts-ignore` sin justificación documentada), Tailwind CSS y componentes accesibles (WCAG AA, usable a 360 px y navegación completa por teclado).
- **Backend y contrato:** Route Handlers versionados bajo `/api/v1/*`, validación de entrada con Zod, DTOs explícitos separados de los registros SQL y formato uniforme de error `{ error: { code, message, requestId } }` sin exponer errores SQL ni PII.
- **Base de datos y geodatos:** Supabase PostgreSQL con extensiones `postgis` y `btree_gist`. Todo cambio de esquema, índice, constraint, función RPC o política RLS vive en migraciones SQL versionadas bajo `supabase/migrations/`. Regenerar tipos tras cada cambio de esquema.
- **Unidades y tiempos:** fechas en `timestamptz` (UTC en DB, render en `America/Argentina/Buenos_Aires`), pesos en `numeric(12,3)` (kg), distancias en metros, coordenadas WGS84 (`SRID 4326`) en orden `lon/lat`.
- **Reproducibilidad:** fijar versiones compatibles en `package.json`, versionar el lockfile y no asumir herramientas globales no verificadas.

## 2. Principios de producto no negociables

- **Prioridad a orgánicos separados en origen:** el piloto CABA se enfoca primero en orgánicos limpios aptos para compostaje. Rechazar o derivar a revisión orgánicos mezclados, carne, pescado, lácteos, aceites, residuos sanitarios, excrementos o químicos.
- **No reemplazar circuitos existentes:** trabajar con cooperativas y recuperadores urbanos bajo incorporación voluntaria, cobertura acordada y verificación real. La app coordina recursos y no presupone habilitación legal ni sanitaria.
- **Sin afirmaciones sin evidencia:** no estimar CO₂ evitado ni publicar acuerdos institucionales sin metodología y respaldo verificados. Nunca borrar rechazos para mejorar métricas; distinguir siempre peso estimado vs. medido y retirado vs. aceptado.
- **IA nunca certifica:** cualquier uso futuro de IA (Fase 5) es asistido, detrás de feature flag y con revisión humana obligatoria.

## 3. Seguridad, autorización y privacidad

- **RLS obligatorio:** toda tabla expuesta debe tener Row Level Security habilitada, grants mínimos y pruebas positivas y negativas (incluyendo acceso directo a APIs de Supabase con sesiones anónimas y usuarios de distintas organizaciones).
- **Nunca confiar en datos del cliente:** `role`, `org_id`, `user_id` y estado de verificación se derivan siempre desde la sesión autenticada y las tablas de DB (`platform_roles`, `organization_members`, `organizations`). No usar `user_metadata` editable por el usuario para autorización.
- **Verificación estricta:** una organización no verificada no puede aceptar retiros operativos de orgánicos ni operar como sitio receptor habilitado. Prohibir autoasignación de rol privilegiado y autoverificación.
- **Privacidad de domicilios y anti-triangulación:**
  - Guardar dirección, notas de retiro y coordenadas exactas únicamente en tablas privadas (`listing_private_locations`, `compost_site_private_locations`) con acceso restringido a intervinientes autorizados durante la ventana operativa.
  - Derivar en servidor `public_location` mediante grilla determinista configurable (p. ej. 500 m).
  - Las consultas públicas (`GET /api/v1/listings`) deben filtrar (`ST_DWithin`) y ordenar (`ST_Distance`) **exclusivamente sobre `public_location`**, jamás sobre `precise_location`.
- **Imágenes y Storage:** bucket privado, validación real de tipo (magic bytes), tamaño y dimensiones, re-codificación respetando orientación EXIF antes de eliminar metadatos y borrado del archivo crudo antes de exponer cualquier versión. Nunca loguear URLs firmadas.
- **CSRF y secretos:** verificar `Origin`/`Referer` en mutaciones autenticadas por cookie. Prohibido enviar `SUPABASE_SERVICE_ROLE_KEY` al cliente o versionar `.env.local`, tokens o credenciales reales. Usar `.env.example` sin valores reales.
- **Funciones SQL privilegiadas:** fijar `search_path`, usar referencias calificadas de esquema, revocar `EXECUTE` por defecto y comprobar identidad/permisos explícitamente.

## 4. Transacciones, concurrencia e idempotencia

- **Mutaciones críticas en RPC transaccional:** reserva/aceptación de retiro, liberación por cancelación/vencimiento y recepción en compostera deben ejecutarse en una única transacción en PostgreSQL con bloqueo consistente de publicación y slot, validando permisos, vigencia y capacidad (`reserved_kg + accepted_kg <= max_kg`).
- **Idempotencia obligatoria:** las mutaciones críticas exigen `Idempotency-Key` acotada a `(actor_id, operation, key)` con `payload_hash`. Misma clave + mismo payload devuelve el resultado original; misma clave + payload distinto responde `409 Conflict`.
- **Eventos y notificaciones coherentes:** escribir cambio de estado, evento append-only, notificación in-app y registro `outbox` (para envíos externos) dentro de la misma transacción.
- **Vencimientos seguros:** evaluar vencimientos de forma *lazy* en lecturas y transacciones críticas (`expires_at > now()`), además del barrido periódico autenticado.

## 5. Pruebas, cambios y disciplina de trabajo

- **Tests obligatorios:** cada funcionalidad debe incluir pruebas positivas y negativas (permisos cruzados, estados inválidos, entradas malformadas y concurrencia cuando aplique). Usar únicamente datos sintéticos en seeds y tests (nunca domicilios ni datos personales reales).
- **Prohibido inventar evidencia:** nunca declarar que un test, migración, build o criterio `AC-*` pasa si no se ejecutó realmente en el entorno disponible. Si existe un bloqueo de entorno (p. ej. sin DB accesible), documentar el bloqueo exacto y el comando pendiente.
- **Sin cambios destructivos sin aprobación:** no ejecutar migraciones destructivas, borrado de datos, cambios de producción ni alta de integraciones externas/pagas sin aprobación explícita del usuario.
- **Flujo secuencial por fase:** avanzar de a un prompt (`P00` → `P01` → ...), actualizar [docs/PROGRESS.md](docs/PROGRESS.md) al cierre de cada paso y aplicar revisión crítica (`P17`) antes de dar por cerrada una fase.
- **No adelantar alcance:** no implementar módulos funcionales ni tablas post-MVP fuera de su fase salvo justificación documentada en un ADR.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
