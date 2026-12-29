# ReCircular — Registro de progreso y criterios de aceptación

**Última actualización:** 2026-12-28  
**Fase actual:** Roadmap completo (**P00–P17**, Fases 0–6 cerradas en código y verificadas)  
**Dictamen final (P16 + P17):** **GO técnico** de plataforma completa (`AC-01`–`AC-18`, `AC-20`, `AC-21` y `AC-22` verificados; `AC-19` verificado localmente al 100 %; **33/33 tablas con RLS**, 0 hallazgos críticos abiertos) / **NO-GO operativo de expansión comercial/multi-barrio** hasta firmar acuerdos de Fase 0, provisionar proyecto Supabase productivo dedicado (`recircular-prod`), ejecutar CI remoto y medir demanda/costo por kg reales en piloto CABA.  
**Próximo paso recomendado:** Operar piloto CABA controlado tras acuerdos de Fase 0 y despliegue productivo con base dedicada.

---

## 1. Estado de fases y prompts

| Prompt | Fase | Descripción | Estado | Notas / Bloqueos |
|---|---|---|---|---|
| P00 | 0–1 | Inicialización, reglas, ADR y documentación base | `done` | Repo Git inicializado en `main`; `ROADMAP.md` refinado a v1.1 y movido a `docs/ROADMAP.md`; creados `AGENTS.md`, `docs/PROGRESS.md`, `docs/ARCHITECTURE.md`, `docs/adr/0001-stack.md`, `docs/adr/0002-pickup-flow-and-capacity.md`, `README.md` y `.gitignore`. |
| P01 | 1 | Scaffold Next.js, Tailwind, tests y CI | `done` | Next.js `16.5.3` + React `19.3.1` + TS `5.9.3` strict + Tailwind `4.3.5` + ESLint + Vitest + Playwright + `.github/workflows/ci.yml` + `/api/healthz` + layout 360px/teclado + manifest/offline. Desplegado y verificado en Vercel (`https://recircular-nu.vercel.app`). |
| P02 | 1 | Esquema PostgreSQL, PostGIS, `btree_gist` y RLS | `done` | Proyecto aislado `recircular-dev` (`sa-east-1`, Postgres 17) creado; 5 migraciones aplicadas (`01`–`05`); suite `supabase/tests/rls_and_constraints.sql` aprobada en vivo (`ALL_P02_RLS_AND_CONSTRAINT_TESTS_PASSED`); tipos regenerados en `src/types/database.ts`. |
| P03 | 1 | Auth SSR, perfiles, organizaciones y roles | `done` | `@supabase/ssr` + `src/proxy.ts`, `/ingresar` (login/registro/recuperación), `/auth/callback` (anti-open-redirect), `/auth/signout` (CSRF), `/perfil`, `/admin/organizaciones`, API `/api/v1/me`, `/organizations`, `/organizations/:id/members`, `/invitations/accept`, `/admin/organizations/:id/verify`, migraciones `06`–`07` y tests de roles/CSRF/RPC en vivo. |
| P04 | 2A | Publicaciones, fotos saneadas (EXIF) y privacidad | `done` | Migración `08` (`listing-photos` privado + RLS Storage + RPCs `create_listing_with_private_location`, `publish_listing`, `cancel_listing`), `sharp` EXIF `.rotate()` + WebP + borrado de crudo, grilla 500 m, `/api/v1/materials`, `/listings`, fotos y reportes, UI `/publicar`, `docs/openapi.yaml` y `docs/SECURITY.md`. |
| P05 | 2A | Mapa MapLibre y búsqueda espacial pública | `done` | Migración `09` (`search_public_listings` + índice parcial + `EXPLAIN ANALYZE` con `Index Scan` GiST en 6.18 ms sobre 500 filas), adaptador geocoder CABA (`GET /api/v1/geo/geocode`), `GET /api/v1/listings?lat=&lon=&radiusM=` con cursor estable y distancias en bandas de 100 m, MapLibre GL JS con clustering + atribución visible y lista accesible sin GPS en `/mapa`. |
| P06 | 2A | Composteras, capacidad y cobertura (barrios CABA) | `done` | Migración `10` (`create_compost_site_with_private_location`, `admin_verify_compost_site`, `upsert_organization_coverage`, `update_capacity_slot_safe` `FOR UPDATE`, `check_point_in_org_coverage` `ST_Covers`), polígonos CABA + GeoJSON validator, API `/compost-sites`, `/material-rules`, `/capacity-slots`, `/organizations/:id/coverage`, `/admin/compost-sites/:id/verify` y UI `/composteras`. |
| P07 | 2A | Motor de matching determinista | `done` | Migración `11` (`get_listing_matching_context` solo lectura `STABLE`, `ST_Covers` + distancias cuantizadas cada 100 m sobre `public_location`, acceso acotado a autor/org verificada/staff), motor en dos etapas (`filterEligibleCandidates` + `rankEligibleCandidates` determinista y explicable), `GET /api/v1/listings/:id/matches`, panel en `/mapa` y tests SQL/unit/API. |
| P08 | 2B | Reservas, asignaciones, retiros y concurrencia | `done` | Migración `12` (10 RPCs transaccionales con `Idempotency-Key` + `payload_hash` + advisory lock + orden consistente `listing -> slot -> request`, acceso temporal a `/meeting-point`, liberación única de `reserved_kg` y excepciones post-retiro), 11 endpoints `/pickup-requests/*` y `/pickups/*`, UI móvil de campo en `/mis-retiros` y pruebas reales de concurrencia en dos conexiones paralelas en `recircular-dev`. |
| P09 | 2B | Recepción, rechazo y trazabilidad MVP | `done` | Migración `13` (`receive_pickup` idempotente reconciliando `reserved_kg -> accepted_kg` sin consumir cupo con rechazos y `get_impact_metrics` sin doble conteo ni CO₂ sin respaldo), endpoints `POST /api/v1/pickups/:id/receive` y `GET /api/v1/impact`, panel de recepción en `/mis-retiros`, dashboard `/impacto` y tests SQL/API. |
| P10 | 2B | Alertas, outbox, cron, moderación y admin | `done` | Migraciones `14` y `15` (`claim_outbox_batch` con `SKIP LOCKED` + recuperación de locks vencidos, `complete_outbox_item` con backoff exponencial/dead-letter, `moderate_abuse_report`, `consume_rate_limit` y resolución de recursión RLS entre `listings`/`pickups`), logger redactado, adaptador mock de correo sin direcciones/fotos privadas, `POST /api/v1/jobs/dispatch`, `/api/v1/notifications`, `/api/v1/admin/reports` y panel `/admin/moderacion`. |
| P11 | 2C | Release candidate MVP y preparación piloto CABA | `done` | Auditoría completa `AC-01`..`AC-19`, cero secretos en cliente, 0 hallazgos `anon` en Security Advisors, regresión RLS 15 migraciones aprobada en `recircular-dev`, E2E ampliado (14/14 en 360px y desktop), creados `docs/PILOT.md` y `docs/OPERATIONS.md` con dictamen Go técnico / No-Go operativo explícito. |
| P12 | 3 | Recurrencias y logística cooperativa | `done` | Migración `16` (`recurring_pickups`, `recurring_pickup_private_locations`, `recurring_occurrences`, `routes`, `route_stops`, 7 RPCs con RLS y `SKIP LOCKED`), heurística opcional `suggestRouteStopOrder`, 6 endpoints `/recurring-pickups/*` y `/routes/*`, integración con `/api/v1/jobs/dispatch`, panel `/rutas` y pruebas en vivo de 2 workers concurrentes (`AC-21`). |
| P13 | 4 | Trazabilidad de compost y lotes | `done` | Migraciones `17` y `18` (`compost_batches`, `compost_batch_inputs`, `compost_measurements`, `compost_distributions` con RLS y triggers append-only, 6 RPCs transaccionales/idempotentes con bloqueo `FOR UPDATE` y `get_compost_site_mass_balance`), 6 endpoints `/api/v1/compost-batches/*` incluyendo exportación CSV sanitizada, panel operador `/lotes` y pruebas en vivo de concurrencia (`AC-20` y `AC-14`). |
| P14 | 5 | IA supervisada (feature flag) | `done` | Feature flag apagado por defecto (`AI_ASSIST_ENABLED=false` / `NEXT_PUBLIC_AI_ASSIST_ENABLED=false`), adaptador opcional `runSupervisedAiTriage` con minimización de datos (solo fotos `sanitized/*.webp`), consentimiento explícito, timeout, validación de esquema, fallback manual, rate limit persistente (`POST /api/v1/ai/triage`), panel opcional en `/publicar`, harness de evaluación (`evaluateTriageDataset`) y `docs/AI_GOVERNANCE.md` (`AC-22`). |
| P15 | 5 | Optimización de rutas e impacto | `done` | Adaptador de matriz de viaje `LocalUrbanGridMatrixProvider` (estrictamente `public_grid_only`, cero domicilios privados), optimizador acotado greedy + 2-opt (`POST /api/v1/routes/:id/optimize`, `autoApplied: false`, fallback manual), comparador reproducible manual vs. propuesta (`compareManualVsProposedRoutes`, sin beneficios no medidos), exportación agregada CSV/JSON institucional (`GET /api/v1/impact/export`, `co2AvoidedKg: null`) integrada en `/impacto` y `docs/ROUTING_AND_IMPACT.md`. |
| P16 | 6 | Sostenibilidad, hardening y expansión | `done` | Feature flags comerciales apagados por defecto (`src/lib/features/flags.ts`, sin cobros reales ni cobro a vecinos/recuperadores), ámbitos multi-ciudad/organización (`src/lib/geo/city-scopes.ts`), exportación de derechos del usuario (`GET /api/v1/me/data-export`) y documento `docs/SUSTAINABILITY_AND_EXPANSION.md` (SLA realista, onboarding de barrios, presupuesto, deudas y dictamen Go/No-Go). |
| P17 | Todas | Revisión crítica aplicada a cada fase | `done` | Revisión crítica integral aplicada a Fases 1–6 (18 migraciones): **33/33 tablas `public` con RLS**, solo 2 RPCs públicas de solo lectura (`search_public_listings`, `check_point_in_org_coverage`) accesibles a `anon`, 0 archivos `.env` versionados, 0 `user_metadata` en auth, 0 `@ts-ignore`/`as any`, 0 secretos en cliente, 0 hallazgos críticos abiertos. |

---

## 2. Matriz de criterios de aceptación (AC-01 a AC-22)

Estados permitidos: `pending` | `in_progress` | `verified` | `blocked`.  
Regla: ningún criterio puede pasar a `verified` sin evidencia reproducible ejecutada.

| ID | Criterio | Fase / Prompt | Estado | Evidencia verificada |
|---|---|---|---|---|
| AC-01 | Usuario inicia/cierra sesión y no accede a datos privados de otros usuarios. | P03 | `verified` | Auth SSR (`@supabase/ssr`, `src/proxy.ts`, `/ingresar`, `/auth/callback`, `/auth/signout`), `/api/v1/me` protegido (`401` anónimo, CSRF `403`), aislamiento RLS entre usuarios probado en vivo en `recircular-dev` y en tests de endpoints `src/app/api/v1/auth-orgs.test.ts`. |
| AC-02 | Organización no verificada no puede aceptar un retiro operativo de orgánicos ni recibirlo como sitio habilitado. | P03 / P06 | `verified` | Verificado en P02, P03 y P06: organizaciones y composteras nacen `pending`, autoverificación bloqueada (Zod + RLS + trigger + RPC solo `admin`), sitios bajo org pendiente no pueden verificarse ni abrir cupos operativos (`403 SITE_OR_ORG_NOT_VERIFIED`), y `pickup_requests` de org pendiente bloqueado por RLS en `recircular-dev`. |
| AC-03 | Vecino publica material permitido con ventana y ubicación; orgánicos mezclados o no admitidos se rechazan o envían a revisión. | P04 | `verified` | Validado en Zod, `POST /api/v1/listings`, RPC `create_listing_with_private_location` y trigger SQL `enforce_listing_material_rules` (pruebas en `src/app/api/v1/listings.test.ts` y live SQL en `recircular-dev`). |
| AC-04 | Consulta pública jamás devuelve dirección, EXIF, coordenada original ni notas privadas. | P02 / P04 / P05 / P07 | `verified` | Verificado en DB/RLS (`recircular-dev`), API `/listings` (búsqueda espacial y `ST_Distance` estrictamente sobre `public_location` con distancias en bandas de 100 m, sin `address`/`pickupNotes`/`preciseLocation`), saneamiento EXIF (`sharp`) y guarda de cero secretos en componentes cliente. |
| AC-05 | Búsqueda por radio y cobertura devuelve casos esperados, incluidos bordes; filtros y paginación funcionan. | P05 / P06 / P07 | `verified` | Verificado en vivo en `recircular-dev`: búsqueda por radio `ST_DWithin` + cursor estable + `EXPLAIN ANALYZE` GiST (6.18 ms) en P05, y predicado `check_point_in_org_coverage` (`ST_Covers`) validando punto interior, **borde exacto** y exterior sobre `MultiPolygon` en P06 (`ALL_P06_COMPOST_SITES_AND_COVERAGE_SQL_TESTS_PASSED`). |
| AC-06 | Foto falsa por extensión, sobredimensionada o de otro usuario es rechazada; objeto listo no contiene EXIF. | P04 | `verified` | Verificado con `sharp` real en `src/lib/media/sanitize-image.test.ts` (JPEG con EXIF+orientación 6 → WebP sin EXIF/XMP/IPTC, HTML/PDF falsificados y >10 MB rechazados) y `src/app/api/v1/listings.test.ts` (upload ajeno `403`, archivo manipulado `422` con borrado de crudo, saneador no disponible `503` oculto) + bucket privado `listing-photos` verificado en `recircular-dev`. |
| AC-07 | Sitio sin cupo, fuera de cobertura o material incompatible no aparece como match elegible. | P06 / P07 | `verified` | Verificado en P06 y P07: `get_listing_matching_context` en `recircular-dev` (`ALL_P07_MATCHING_SQL_TESTS_PASSED` + Test 11 en `supabase/tests/rls_and_constraints.sql`), `src/features/matching/engine.test.ts` (11/11: material incompatible, tope por entrega, sin cupo, caso de borde exacto, fuera de cobertura, sitio/org pendiente, publicación vencida, ventana sin solapamiento, desempate determinista y pesos configurables) y `src/app/api/v1/listings-matches.test.ts` (6/6: `401`/`403`/`404`/`200`, `reserved: false`, cero datos privados). |
| AC-08 | Con dos solicitudes concurrentes para una publicación, solo una reserva activa se confirma. | P08 | `verified` | Verificado en vivo en `recircular-dev` con **dos conexiones PostgreSQL paralelas simultáneas** ejecutando `accept_pickup_request` sobre la misma publicación: conexión 1 confirmó 1 único `pickup` (`reserved_kg = 8`), conexión 2 recibió `CONFLICT_REQUEST_STATE` (`409 Conflict`), y la solicitud competidora pasó automáticamente a `rejected` (`ALL_AC08_AC09_AC10_AC11_LIVE_CONCURRENCY_TESTS_PASSED`). |
| AC-09 | Dos publicaciones reservando el mismo cupo simultáneamente no exceden capacidad. | P08 | `verified` | Verificado en vivo en `recircular-dev` con **dos conexiones PostgreSQL paralelas simultáneas** compitiendo por un slot de `20 kg` con dos publicaciones de `12 kg` cada una: solo una se confirmó (`reserved_kg = 12 <= 20`), la segunda recibió `CONFLICT_SLOT_CAPACITY` (`409 Conflict`) gracias al bloqueo `FOR UPDATE` en orden `listing -> slot -> request`. |
| AC-10 | Repetir mutación con igual clave no duplica retiro/evento; misma clave con payload distinto da 409. | P08 / P09 | `verified` | Verificado en vivo en `recircular-dev` (`ALL_P08_LIFECYCLE_AND_IDEMPOTENCY_SQL_TESTS_PASSED`, `ALL_AC08_AC09_AC10_AC11_LIVE_CONCURRENCY_TESTS_PASSED`), `src/lib/http/idempotency.test.ts` y `src/app/api/v1/pickups.test.ts`: `lookup_idempotency` con `pg_advisory_xact_lock`, replay idempotente (`replayed: true`) sin duplicar retiros/eventos/outbox, y conflicto `23505` → `409 Conflict` ante `payload_hash` distinto. |
| AC-11 | Cancelación o vencimiento libera reserva una sola vez; después de retiro requiere resolución de excepción. | P08 / P10 | `verified` | Verificado en vivo en `recircular-dev`: `cancel_pickup` libera `reserved_kg` exactamente una vez y devuelve el listing a `published` solo si sigue vigente (o `expired` si venció), segundo intento falla sin doble liberación, cancelación ordinaria tras `collected` es rechazada (`422`), `report_pickup_exception` tras `collected` cierra el lote (`closed`) con auditoría y revoca acceso a `meeting-point`, y `expire_stale_records` libera reservas vencidas. |
| AC-12 | Solo recuperador asignado registra retiro; solo operador autorizado registra recepción. | P08 / P09 | `verified` | Verificado en vivo en `recircular-dev` y en tests API (`pickups.test.ts`, `receptions-impact.test.ts`): `collect_pickup` restringido exclusivamente a `assigned_user_id` (`42501`/`403`) y `receive_pickup` restringido exclusivamente a `owner`/`operator` activo de la compostera verificada receptora (`ALL_P09_RECEPTION_AND_IMPACT_SQL_TESTS_PASSED`). |
| AC-13 | Recepción parcial registra aceptado y rechazado; datos coherentes y diferencias con peso estimado visibles. | P09 | `verified` | Verificado en vivo en `recircular-dev` (`ALL_P09_RECEPTION_AND_IMPACT_SQL_TESTS_PASSED`) y `receptions-impact.test.ts`: recepción parcial y rechazo total validan `accepted + rejected = received`, exigen motivo, exponen `deltaFromCollectedKg`/`deltaFromEstimatedKg`, reconcilian `reserved_kg -> accepted_kg` sin consumir cupo con rechazado, bloquean exceso de capacidad (`CAPACITY_EXCEEDED_REQUIRES_INCIDENT`) y garantizan inmutabilidad append-only de `receptions`. |
| AC-14 | Dashboard cuenta kg aceptados una vez y no confunde estimados con medidos. | P09 / P13 | `verified` | Verificado en vivo en `recircular-dev`: `get_impact_metrics` (P09) cuenta cada recepción una sola vez y separa estimados vs. medidos con `co2AvoidedKg: null`; `get_compost_site_mass_balance` (P13) reporta estrictamente separados `organicAcceptedKg` / `organicAllocatedToBatchesKg` de `compostProducedKg` y `compostDistributedKg`, reflejado en `/impacto`, `/lotes` y CSV exportado. |
| AC-15 | Notificaciones se entregan eventualmente sin duplicación lógica; fallo externo no rompe la transacción. | P10 | `verified` | Verificado en vivo en `recircular-dev` (dos workers concurrentes con `claim_outbox_batch` `FOR UPDATE SKIP LOCKED` reclamando lotes disjuntos sin solape, `dedupe_key` único, backoff exponencial y recuperación de locks vencidos; `ALL_P10_OUTBOX_MODERATION_RATELIMIT_SQL_TESTS_PASSED`) y en `dispatcher.test.ts` + `jobs-and-moderation.test.ts` (fallo de proveedor externo reprogramado sin romper el lote y correo sanitizado sin direcciones ni URLs firmadas). |
| AC-16 | Moderación oculta publicación; auditoría registra actor, acción y motivo. | P10 | `verified` | Verificado en vivo en `recircular-dev` (`moderate_abuse_report` restringido a `moderator`/`admin`, oculta `listings.status = 'hidden'` y `listing_photos`, desaparece de `search_public_listings` y registra `events` con actor y motivo) y en `jobs-and-moderation.test.ts` (`403` usuario común, `200` moderador) + panel `/admin/moderacion`. |
| AC-17 | PWA usable a 360 px y con teclado; lista alternativa al mapa; estados offline claros. | P01 / P05 | `verified` | Verificado con Vitest + Playwright (`mobile-360` 360×780 y `desktop-chromium` 1280×800): 0 desborde horizontal en las 6 rutas, skip-link por teclado, alternancia accesible Lista / Mapa con MapLibre GL JS (sin requerir GPS y con atribución visible), manifest válido y `/offline` + banner `navigator.onLine`. |
| AC-18 | Pruebas negativas RLS y Storage pasan incluso si se llaman APIs de Supabase directamente. | P02 / P03 / P06 / P08 / P10 | `verified` | Verificado de punta a punta en vivo en `recircular-dev` a través de las 15 migraciones: suite `supabase/tests/rls_and_constraints.sql` (Tests 1–11), suites P08–P10 en vivo (`authenticated` bloqueado en `claim_outbox_batch`/`expire_stale_records`, usuario común bloqueado en `moderate_abuse_report`, no-operador bloqueado en `receive_pickup`, no-asignado bloqueado en `collect_pickup`, bucket privado `listing-photos`, corrección de recursión RLS en Migración 15) y Security Advisors con **0 hallazgos `anon`** en nuestras RPCs. |
| AC-19 | Build, lint, typecheck, unit/integration/E2E y migraciones reproducibles en CI con entornos aislados. | P01 / P02 / P11 | `in_progress` | Suite local completa verificada para RC MVP (`npm run lint`, `typecheck`, `test` 95/95, `build` 58 rutas, `test:e2e` 14/14 en `mobile-360` y `desktop-chromium`), 15 migraciones aplicadas en `recircular-dev`, concurrencia real en 2 conexiones (reservas + outbox) y runbooks `docs/PILOT.md` + `docs/OPERATIONS.md`. Único pendiente externo para cerrar 100%: ejecución remota del workflow `.github/workflows/ci.yml` al conectar repositorio Git remoto y proyecto Supabase productivo dedicado. |
| AC-20 | Lote no consume más kg de los aceptados; distribución no excede salida medida. | P13 (Fase 4) | `verified` | Verificado en vivo en `recircular-dev` (`ALL_P13_COMPOST_BATCHES_SQL_TESTS_PASSED` + prueba paralela real de 2 conexiones simultáneas compitiendo por un lote de `8 kg` con dos entregas de `5 kg`: conexión A confirmó `5 kg`, conexión B recibió `22023 DISTRIBUTION_EXCEEDS_OUTPUT`), bloqueo de sobre-asignación por recepción (`RECEPTION_ALLOCATION_EXCEEDED`), correcciones auditadas con motivo obligatorio (`AUDIT_REASON_REQUIRED`), inmutabilidad append-only y tests API `compost-batches.test.ts`. |
| AC-21 | Generación recurrente no duplica publicaciones al reintentar; rutas respetan ventanas. | P12 (Fase 3) | `verified` | Verificado en vivo en `recircular-dev` (`ALL_P12_RECURRING_AND_ROUTES_SQL_TESTS_PASSED` + ejecución paralela real de 2 workers `generate_recurring_occurrences_batch` generando ocurrencias distintas por `UNIQUE (recurring_id, scheduled_for)` y `SKIP LOCKED` sin duplicados; limpieza completa de fixtures temporales), validación de zona horaria/pausa/capacidad `max_load_kg`/ventana operativa/confirmación del recuperador, heurística opcional `heuristic.test.ts` y API `recurring-and-routes.test.ts`. |
| AC-22 | Propuesta IA no cambia categoría automáticamente ni autoriza material; revisión humana y opción manual. | P14 (Fase 5) | `verified` | Verificado en `src/server/ai/triage-and-eval.test.ts` (garantías `autoApplied=false`, `autoAuthorized=false`, `userBlocked=false`, `humanReviewRequired=true`, abstención ante contaminantes, degradación `fallback_manual` en crash/timeout/esquema malformado y harness de evaluación con matriz de confusión + 0 falsos aceptados críticos), `src/app/api/v1/ai-triage.test.ts` (flag apagado `503`, rate limit `429`, foto no saneada `422`) y `src/features/listings/ai-triage-panel.test.tsx` (la UI jamás muta la categoría sin clic manual explícito). |

---

## 3. Bitácora de ejecución

### 2026-12-28 — P16 + P17: Sostenibilidad, hardening, expansión y revisión crítica final (cierre del roadmap)
- **Qué se realizó:**
  - Feature flags comerciales desactivados por defecto (`FEATURE_ORG_SUBSCRIPTIONS_ENABLED=false`, `FEATURE_AGGREGATED_REPORTS_ENABLED=false`, `FEATURE_SERVICE_COORDINATION_ENABLED=false`) y guarda dura `evaluateActorBillingPolicy` en `src/lib/features/flags.ts` garantizando acceso básico permanentemente gratuito a vecinos, recuperadores urbanos y organizaciones comunitarias (`realPaymentsIntegrated: false`).
  - Diseño de ámbitos por organización y ciudad (`src/lib/geo/city-scopes.ts`, `ar-caba` activo y `ar-gba-norte` inactivo como plantilla de expansión sin duplicación de tablas ni filtración entre ámbitos).
  - Endpoint `GET /api/v1/me/data-export` (`src/app/api/v1/me/data-export/route.ts`) para ejercicio de derechos de acceso/portabilidad del usuario autenticado con `Cache-Control: no-store` y política explícita de retención/anonimización.
  - Redacción de `docs/SUSTAINABILITY_AND_EXPANSION.md` (sostenibilidad, presupuesto estimado piloto, SLA realista 99,0 %, soporte, puerta de onboarding de nuevos barrios, retención/Ley 25.326, deudas externas y dictamen Go técnico / No-Go operativo de expansión) y actualización de `docs/openapi.yaml` y `docs/ROADMAP.md`.
- **Qué se verificó (auditoría P17 en vivo y local):**
  - Auditoría SQL en vivo sobre las 18 migraciones en `recircular-dev`: **33/33 tablas `public` con RLS activo (`rls_disabled_tables = 0`)**, únicamente 2 RPCs públicas de solo lectura (`search_public_listings`, `check_point_in_org_coverage`) con `EXECUTE` a `anon`, y 0 hallazgos de seguridad en nuestras tablas/RPCs en Security Advisors.
  - Auditoría estática: 0 archivos `.env` versionados, 0 usos de `user_metadata` para auth, 0 `@ts-ignore`/`as any`, 0 secretos en componentes cliente.
  - `npm run lint` (0 errores/0 warnings), `npm run typecheck` (0), `npm run test` (32 archivos, 139/139 incluyendo `flags-and-scopes.test.ts` y `me-data-export.test.ts`), `npm run build` (76 rutas + Proxy) y `npm run test:e2e` (14/14 incluyendo `/api/v1/me/data-export`).
- **Siguientes pasos:**
  1. Desplegar versión completa (P13–P16) a Vercel producción y verificar endpoints en vivo.

### 2026-12-28 — P15: Optimización de rutas e impacto (cierre de Fase 5)
- **Qué se realizó:**
  - Adaptador de matriz de viaje `src/server/routing/matrix-adapter.ts` (`LocalUrbanGridMatrixProvider`) con esquema estricto `approximateWaypointSchema.strict()` que impide pasar domicilios privados o PII a proveedores de routing.
  - Optimizador acotado `src/server/routing/optimizer.ts` (`optimizeCooperativeRoute`, greedy por ventanas + 2-opt local) validando disponibilidad del recuperador, capacidad `maxLoadKg`, cobertura y ventanas horarias, con degradación `fallback_manual` ante caída del proveedor, `autoApplied: false` y `decisionTrace`.
  - Comparador reproducible `src/server/routing/benchmark.ts` (`compareManualVsProposedRoutes`) reportando km, tiempo, cumplimiento horario, tasa de rechazos y costo/kg sobre datasets sintéticos/autorizados con `realWorldBenefitClaimed: false`.
  - Endpoints `POST /api/v1/routes/:id/optimize` y `GET /api/v1/impact/export?format=csv|json` (exportación agregada y reporte institucional con `co2AvoidedKg: null` / `co2MethodologyStatus: "not_validated_omitted"`), integrados en `/impacto`, más `docs/ROUTING_AND_IMPACT.md` y `docs/openapi.yaml`.
- **Qué se verificó (evidencia real ejecutada):**
  - `npm run lint` (0 errores/0 warnings), `npm run typecheck` (0), `npm run test` (30 archivos, 134/134 incluyendo `routing-and-benchmark.test.ts` y `impact-export-and-optimize.test.ts`), `npm run build` (75 rutas + Proxy) y `npm run test:e2e` (14/14 incluyendo `/api/v1/impact/export`).
- **Siguientes pasos:**
  1. Avanzar a **P16 — Sostenibilidad, hardening y expansión** (Fase 6) y aplicar revisión crítica **P17** final.

### 2026-12-28 — P14: IA supervisada detrás de feature flag (Fase 5)
- **Qué se realizó:**
  - Feature flags desactivados por defecto en `src/lib/env/public.ts`, `src/lib/env/server.ts` y `.env.example` (`NEXT_PUBLIC_AI_ASSIST_ENABLED=false`, `AI_ASSIST_ENABLED=false`, `AI_PROVIDER=disabled`, `AI_TIMEOUT_MS=4000`, `AI_MAX_IMAGE_BYTES=2097152`), sin proveedores externos pagos habilitados.
  - Adaptador supervisado en `src/server/ai/triage-adapter.ts` (`runSupervisedAiTriage`, `MockAiTriageProvider`, `aiTriageRequestSchema`, `aiProviderRawOutputSchema`) exigiendo consentimiento explícito (`consentGranted: true`), solo fotos saneadas sin EXIF (`sanitized/*.webp`), cero PII/domicilios, abstención por baja confianza o contaminantes, timeout estricto y degradación `fallback_manual`.
  - Harness de evaluación reproducible en `src/server/ai/evaluation.ts` (`evaluateTriageDataset`) calculando matriz de confusión, falsos aceptados/rechazos por clase, `criticalContaminantFalseAccepts`, `contaminantWarningRecall`, tasa de abstención y exactitud cubierta etiquetada por scope (sin inventar accuracy).
  - Endpoint `POST /api/v1/ai/triage` (`src/app/api/v1/ai/triage/route.ts`) con CSRF, autenticación, rate limit persistente (`consume_rate_limit`), validación de `listing_photos.moderation_status = 'ready'` y filtrado contra catálogo habilitado.
  - Componente opcional `src/features/listings/ai-triage-panel.tsx` integrado en `/publicar` (invisible cuando el flag está apagado; nunca cambia la categoría hasta confirmación humana explícita) y gobernanza documentada en `docs/AI_GOVERNANCE.md` + `docs/openapi.yaml`.
- **Qué se verificó (evidencia real ejecutada):**
  - `npm run lint` (0 errores/0 warnings), `npm run typecheck` (0), `npm run test` (28 archivos, 126/126 incluyendo `triage-and-eval.test.ts`, `ai-triage.test.ts` y `ai-triage-panel.test.tsx`), `npm run build` (73 rutas + Proxy) y `npm run test:e2e` (14/14 incluyendo `/api/v1/ai/triage`).
- **Siguientes pasos:**
  1. Avanzar a **P15 — Optimización de rutas e impacto** (Fase 5).

### 2026-12-28 — Despliegue Producción P12 + P13: Trazabilidad de compost y lotes (Fase 4)
- **Qué se realizó:**
  - Despliegue a producción en Vercel (`https://recircular-nu.vercel.app`, build `dpl_351YtVyZJ79EcRrQM3cVFRBGTRQy`) de P12, verificado en vivo (`/rutas` → `200`, `/api/v1/routes` y `/api/v1/recurring-pickups` → `401`).
  - Migraciones `20261229060000_17_phase4_compost_batches.sql` y `20261229061000_18_fix_p13_idempotency_cast.sql` aplicadas en `recircular-dev`: tablas `compost_batches` (`CHECK total_distributed_kg <= COALESCE(output_kg, 0)`), `compost_batch_inputs`, `compost_measurements` y `compost_distributions` (las tres con triggers append-only y RLS estricto por organización del sitio receptor), y 6 RPCs (`create_compost_batch`, `allocate_reception_to_batch` con bloqueo `reception -> batch` e idempotencia, `record_compost_measurement` sin automatizar decisiones sanitarias, `update_compost_batch_state` con corrección auditada obligatoria, `record_compost_distribution` con bloqueo `FOR UPDATE` e idempotencia, y `get_compost_site_mass_balance`).
  - Regeneración de tipos `src/types/database.ts`, esquemas Zod + DTOs + constructor CSV con neutralización de formula-injection (`src/lib/validation/compost-batches.ts`), 6 endpoints `/api/v1/compost-batches/*` (incluyendo exportación CSV autorizada `/export`) y panel operador `/lotes` (`src/features/compost/batches-workspace.tsx`, enlazado desde `/composteras`).
- **Qué se verificó (evidencia real ejecutada):**
  - Live SQL en `recircular-dev` (`ROLLBACK`): `ALL_P13_COMPOST_BATCHES_SQL_TESTS_PASSED` (bloqueo de no-operador, asignación idempotente y bloqueo de sobre-asignación de recepción, mediciones sin cambio automático de estado, corrección de `output_kg` bloqueada sin motivo y aprobada con motivo auditado, bloqueo de sobre-distribución, bloqueo de reducción bajo distribuido, balance de masa separado, aislamiento RLS cruzado e inmutabilidad append-only).
  - **Concurrencia real en 2 conexiones paralelas** sobre `recircular-dev` en lote de `8 kg` con dos entregas simultáneas de `5 kg`: conexión A confirmó `5 kg` (`CONN_A_SUCCEEDED`), conexión B falló con `22023 DISTRIBUTION_EXCEEDS_OUTPUT` (fixtures temporales limpiadas).
  - Security Advisors: **0 hallazgos `anon`** en las 6 nuevas RPCs de P13.
  - `npm run lint` (0 errores/0 warnings), `npm run typecheck` (0), `npm run test` (25 archivos, 117/117), `npm run build` (72 rutas + Proxy) y `npm run test:e2e` (14/14 incluyendo `/lotes`, `/api/v1/compost-batches` y `/api/v1/compost-batches/export`).
- **Siguientes pasos:**
  1. Confirmar si desplegamos P13 a producción y/o avanzamos a **P14 — IA supervisada detrás de feature flag** (Fase 5).

### 2026-12-28 — Despliegue Producción RC MVP + P12: Recurrencias y logística cooperativa (Fase 3)
- **Qué se realizó:**
  - Despliegue a producción en Vercel (`https://recircular-nu.vercel.app`, build `dpl_CMEwnrKnBxqt5H4eoaJSigb7XKRM`) del Release Candidate MVP (P07–P11) con verificación en vivo de rutas públicas (`/api/healthz`, `/api/v1/materials`, `/api/v1/listings`, `/mapa`, `/impacto`, `/mis-retiros`, `/admin/moderacion`) y bloqueo en rutas privadas (`/api/v1/pickups`, `/api/v1/notifications`, `/api/v1/impact` → `401`; `/api/v1/jobs/dispatch` → `503` sin `CRON_SECRET`).
  - Migración `20261229050000_16_phase3_recurring_and_routes.sql` aplicada en `recircular-dev`: tablas `recurring_pickups`, `recurring_pickup_private_locations`, `recurring_occurrences` (`UNIQUE (recurring_id, scheduled_for)`), `routes` (con `max_load_kg >= planned_load_kg` y `collector_availability_confirmed`) y `route_stops` (con `UNIQUE (route_id, stop_order) DEFERRABLE`), RLS estricto y 7 RPCs (`create_recurring_pickup`, `update_recurring_pickup_state`, `generate_recurring_occurrences_batch` exclusivo `service_role` con `FOR UPDATE SKIP LOCKED`, `create_cooperative_route`, `add_route_stop`, `reorder_route_stops`, `confirm_route_availability`).
  - Regeneración de tipos `src/types/database.ts`, esquemas Zod + DTOs (`src/lib/validation/routes.ts`), heurística opcional no intrusiva (`src/features/routes/heuristic.ts`, `advisoryOnly: true`), 6 endpoints `/api/v1/recurring-pickups/*` y `/api/v1/routes/*`, integración por lotes en `src/server/jobs/dispatcher.ts` y `/api/v1/jobs/dispatch`, y panel coordinador/recuperador `/rutas` (`src/features/routes/routes-workspace.tsx`, enlazado desde `/mis-retiros`).
- **Qué se verificó (evidencia real ejecutada):**
  - Live SQL en `recircular-dev` (`ROLLBACK`): `ALL_P12_RECURRING_AND_ROUTES_SQL_TESTS_PASSED` (programación en zona local + UTC, cambio de zona/ventana, pausa/reanudación, bloqueo de `authenticated` en generador batch, reintentos sin duplicados, exceso de `max_load_kg`, confirmación exclusiva del recuperador y aislamiento RLS entre cooperativas).
  - Prueba real de 2 workers concurrentes (`generate_recurring_occurrences_batch`) en `recircular-dev` verificando ocurrencias con `scheduled_for` distintos y cero publicaciones duplicadas (fixtures temporales eliminadas al finalizar).
  - Security Advisors: **0 hallazgos `anon`** en las 7 nuevas RPCs de P12.
  - `npm run lint`, `npm run typecheck`, `npm run test` (110/110), `npm run build` y `npm run test:e2e` (14/14 incluyendo `/rutas`, `/api/v1/routes` y `/api/v1/recurring-pickups`).
- **Siguientes pasos:**
  1. Confirmar si desplegamos P12 a producción y/o avanzamos a **P13 — Trazabilidad de compost y lotes** (Fase 4).

### 2026-12-28 — P11 + P17: Release Candidate MVP y preparación del piloto CABA
- **Qué se realizó:**
  - Auditoría estática y de seguridad completa (P17): 0 archivos `.env` reales trackeados, 0 usos de `user_metadata` para autorización, 0 `@ts-ignore`/`as any`, 0 referencias a secretos de servidor en componentes `"use client"`, 0 hallazgos `anon` sobre nuestras RPCs en Supabase Security Advisors y 0 advertencias `auth_rls_initplan` en Performance Advisors.
  - Ampliación de pruebas E2E (`tests/e2e/smoke.spec.ts`) cubriendo las 9 rutas MVP en `mobile-360` y `desktop-chromium`, bloqueo de rutas administrativas `/admin/organizaciones` y `/admin/moderacion`, y rechazo anónimo en `/api/v1/pickups`, `/api/v1/impact`, `/api/v1/admin/reports` y `/api/v1/jobs/dispatch`.
  - Redacción de `docs/PILOT.md` (preparación Fase 0, verificación, admisión/rechazos, capacitación de recuperadores, privacidad, costos/metas propuestas y dictamen Go/No-Go) y `docs/OPERATIONS.md` (entornos aislados Vercel/Supabase, backups/restore, rollback, schedulers compatibles, smoke tests y runbook de incidentes).
- **Qué se verificó (evidencia real ejecutada):**
  - Regresión RLS en vivo en `recircular-dev` (`ROLLBACK`) tras las 15 migraciones: `P11_FULL_RLS_REGRESSION_AUDIT_PASSED`.
  - `npm run lint` (0), `npm run typecheck` (0), `npm run test` (22 archivos, 95/95), `npm run build` (58 rutas + Proxy) y `npm run test:e2e` (14/14 en `mobile-360` y `desktop-chromium`).
- **Riesgos abiertos / bloqueos para apertura pública (NO-GO operativo):**
  1. Acuerdos escritos reales de Fase 0 con cooperativa y compostera receptora.
  2. Creación de proyecto Supabase de producción dedicado (`recircular-prod`) y prueba de restore en staging.
  3. Ejecución remota de `.github/workflows/ci.yml` cuando se configure remoto Git.

### 2026-12-28 — P10: Alertas, outbox, cron, moderación y admin (cierre de Fase 2B)
- **Qué se realizó:**
  - Migración `20261229040000_14_outbox_moderation_and_ratelimit_rpcs.sql` aplicada en `recircular-dev`: `claim_outbox_batch` (`FOR UPDATE SKIP LOCKED` + recuperación de locks vencidos, exclusivo `service_role`), `complete_outbox_item` (backoff exponencial + dead-letter tras 5 intentos, exclusivo `service_role`), `moderate_abuse_report` (exclusivo `moderator`/`admin`, ocultamiento de publicación y fotos + auditoría en `events`) y `consume_rate_limit` (ventana persistente en PostgreSQL aislada a `auth.uid()`).
  - Migración `20261229041500_15_break_rls_recursion_helpers.sql` aplicada en `recircular-dev`: corrección crítica detectada por la prueba en vivo de P10 — rompió el ciclo de recursión RLS (`42P17`) entre `listings`, `listing_photos`, `pickup_requests` y `pickups` para usuarios autenticados mediante helpers `plpgsql SECURITY DEFINER` en el esquema `private`.
  - Logger estructurado con redacción recursiva de secretos/PII/URLs firmadas (`src/lib/observability/logger.ts`), adaptador mock de correo con sanitización estricta (`src/server/notifications/email-adapter.ts`) y dispatcher acotado por lote y tiempo (`src/server/jobs/dispatcher.ts`).
  - Endpoints API v1: `POST /api/v1/jobs/dispatch` (protegido por `CRON_SECRET` con `timingSafeEqual`), `GET /api/v1/notifications`, `POST /api/v1/notifications/:id/read`, `GET /api/v1/admin/reports` y `POST /api/v1/admin/reports/:id/resolve`, más panel restringido `/admin/moderacion` (`src/features/moderation/admin-moderation-panel.tsx`).
- **Qué se verificó (evidencia real ejecutada):**
  - Live SQL en `recircular-dev`: `ALL_P10_OUTBOX_MODERATION_RATELIMIT_SQL_TESTS_PASSED` (bloqueo de `authenticated` en RPCs de outbox/cron, backoff, recuperación de lock vencido, dedupe único, ocultamiento auditado que desaparece de `search_public_listings` como `authenticated`, y rate limit persistente) + **dos workers concurrentes en conexiones paralelas** reclamando lotes disjuntos (`W1: [1,2]`, `W2: [3,4]`).
  - Security Advisors: **0 hallazgos `anon`** en nuestras RPCs.
  - `npm run lint` (0 errores/warnings), `npm run typecheck` (0 errores), `npm run test` (22 archivos, 95/95), `npm run build` (58 rutas + Proxy) y `npm run test:e2e` (10/10 en `mobile-360` y `desktop-chromium`).
- **Siguientes pasos:**
  1. Avanzar a **P11 — Release candidate MVP y preparación piloto CABA** (auditoría AC-01..AC-19, `docs/PILOT.md`, `docs/OPERATIONS.md`, revisión crítica P17 y dictamen go/no-go).

### 2026-12-28 — P09: Recepción, rechazo y trazabilidad MVP (Fase 2B)
- **Qué se realizó:**
  - Migración `20261229030000_13_reception_and_impact_rpcs.sql` aplicada en `recircular-dev`: `public.receive_pickup` (recepción transaccional idempotente exclusiva del operador de compostera verificada, validando suma `accepted + rejected = received`, motivo obligatorio en parcial/rechazo, bloqueo de exceso de capacidad sin falsear datos, reconciliación `reserved_kg -> accepted_kg`, inmutabilidad append-only y escritura de `events`/`notifications`/`outbox`) y `public.get_impact_metrics` (sin doble conteo, separando peso estimado vs. medido, denominadores explícitos y `co2AvoidedKg: null`).
  - Endpoints `POST /api/v1/pickups/:id/receive` y `GET /api/v1/impact`, esquemas Zod (`src/lib/validation/receptions.ts`), contrato OpenAPI actualizado (`docs/openapi.yaml`) y tests (`src/app/api/v1/receptions-impact.test.ts`).
  - Panel de recepción en compostera dentro de `/mis-retiros` (con comparación visible estimado vs. retirado) y dashboard accesible `/impacto` (`src/features/impact/impact-dashboard.tsx`).
- **Qué se verificó (evidencia real ejecutada):**
  - Live SQL en `recircular-dev` (`ROLLBACK`): `ALL_P09_RECEPTION_AND_IMPACT_SQL_TESTS_PASSED` (bloqueo de no-operador, exceso de capacidad rechazado sin corromper saldos, recepción parcial con reconciliación exacta `reserved=0 / accepted=9`, rechazo total inmutable, bloqueo de `DELETE` en `receptions`, replay idempotente, bloqueo de duplicados y métricas `get_impact_metrics` con `co2AvoidedKg = NULL`).
  - Security Advisors: **0 hallazgos `anon`** en nuestras RPCs.
  - `npm run lint` (0 errores/warnings), `npm run typecheck` (0 errores), `npm run test` (20 archivos, 88/88), `npm run build` (52 rutas + Proxy) y `npm run test:e2e` (10/10 en `mobile-360` y `desktop-chromium`).
- **Siguientes pasos:**
  1. Avanzar a **P10 — Alertas, outbox, cron, moderación y admin** (`POST /api/v1/jobs/dispatch`, `/api/v1/notifications`, `/api/v1/admin/reports`, rate limiting persistente Postgres y panel de moderación).

### 2026-12-28 — P08: Reservas, asignaciones, retiros y concurrencia (Fase 2B)
- **Qué se realizó:**
  - Migración `20261229020000_12_pickup_lifecycle_rpcs.sql` aplicada en `recircular-dev`: hardening del trigger `prevent_direct_slot_balance_tampering` (mantiene bloqueo directo de `anon`/`authenticated` y exige flag transaccional local `recircular.allow_slot_balance_mutation` en RPCs autorizadas), helpers de idempotencia transaccional (`private.lookup_idempotency` con `pg_advisory_xact_lock` + `private.save_idempotency`) y 10 RPCs transaccionales (`create_pickup_request`, `accept_pickup_request`, `reject_pickup_request`, `cancel_pickup_request`, `assign_pickup_collector`, `get_pickup_meeting_point`, `collect_pickup`, `cancel_pickup`, `report_pickup_exception`, `expire_stale_records`) escribiendo cambios de estado, `events`, `notifications` y `outbox` en una sola transacción.
  - Helper `Idempotency-Key` + hash canónico SHA-256 (`src/lib/http/idempotency.ts`), esquemas Zod y DTOs (`src/lib/validation/pickups.ts`).
  - 11 endpoints API v1: `/api/v1/pickup-requests`, `/accept`, `/reject`, `/cancel`, `/api/v1/pickups`, `/[id]`, `/meeting-point`, `/assign`, `/collect`, `/cancel`, `/exception` + contrato actualizado en `docs/openapi.yaml`.
  - Interfaz móvil de campo optimizada para 1–2 toques en `/mis-retiros` (`src/features/pickups/pickups-workspace.tsx`), separando peso estimado de peso retirado/medido y cargando `/meeting-point` bajo demanda sin caché.
- **Qué se verificó (evidencia real ejecutada):**
  - Live SQL en `recircular-dev` (`ROLLBACK`): `ALL_P08_LIFECYCLE_AND_IDEMPOTENCY_SQL_TESTS_PASSED`.
  - **Concurrencia real en dos conexiones PostgreSQL paralelas** sobre `recircular-dev`: `ALL_AC08_AC09_AC10_AC11_LIVE_CONCURRENCY_TESTS_PASSED` (solo una reserva activa para la misma publicación, sin exceder `max_kg` en un slot compartido de 20 kg con dos lotes de 12 kg, liberación única en cancelación, bloqueo de cancelación tras `collected` y limpieza completa de fixtures temporales).
  - Security Advisors: **0 hallazgos `anon`** en las 10 nuevas RPCs.
  - `npm run lint` (0 errores/warnings), `npm run typecheck` (0 errores), `npm run test` (19 archivos, 84/84), `npm run build` (49 rutas + Proxy) y `npm run test:e2e` (10/10 en `mobile-360` y `desktop-chromium`).
- **Siguientes pasos:**
  1. Avanzar a **P09 — Recepción, rechazo y trazabilidad MVP** (`POST /api/v1/pickups/:id/receive`, reconciliación `reserved_kg -> accepted_kg`, `GET /api/v1/impact` y panel de trazabilidad).

### 2026-12-28 — P07: Motor de matching determinista (cierre de Fase 2A)
- **Qué se realizó:**
  - Migración `20261229010000_11_matching_candidates_rpc.sql` aplicada en `recircular-dev`: RPC `STABLE` `public.get_listing_matching_context(p_listing_id, p_max_distance_m)` con `REVOKE ALL ... FROM PUBLIC, anon`, control explícito de identidad (autor, miembro de organización verificada o staff), evaluación espacial `ST_Covers` y distancias cuantizadas cada 100 m estrictamente sobre `public_location` (cero acceso a tablas privadas ni exposición de organizaciones pendientes).
  - Motor de matching en dos etapas separadas (`src/features/matching/engine.ts`): `filterEligibleCandidates` (elegibilidad dura: vigencia lazy, orgánico separado en origen, cobertura verificada, sitio/org verificados, regla por material y tope por entrega, solapamiento horario positivo, `availableKg >= estimatedKg`) y `rankEligibleCandidates` (ranking determinista explicable por distancia aproximada, disponibilidad y margen de cupo con cadena completa de desempate y pesos configurables).
  - Endpoint `GET /api/v1/listings/:id/matches` (`src/app/api/v1/listings/[id]/matches/route.ts`) de solo lectura (`reserved: false`, `Cache-Control: no-store`), contrato OpenAPI actualizado (`docs/openapi.yaml`) y consulta interactiva "Ver sitios compatibles" en `/mapa`.
  - Pruebas agregadas: `src/features/matching/engine.test.ts` (11 casos), `src/app/api/v1/listings-matches.test.ts` (6 casos) y Test 11 en `supabase/tests/rls_and_constraints.sql`.
- **Qué se verificó (evidencia real ejecutada):**
  - Live SQL en `recircular-dev` (`ROLLBACK`): `ALL_P07_MATCHING_SQL_TESTS_PASSED` y Security Advisors con **0 hallazgos `anon`** en nuestras RPCs.
  - `npm run lint` (0 errores/warnings), `npm run typecheck` (0 errores), `npm run test` (17 archivos, 76/76 aprobados), `npm run build` (38 rutas + Proxy) y `npm run test:e2e` (10/10 en `mobile-360` y `desktop-chromium`).
- **Siguientes pasos:**
  1. Avanzar a **P08 — Reservas, asignaciones, retiros y concurrencia** (Fase 2B), incluyendo RPC transaccional, `Idempotency-Key` y tests de concurrencia en conexiones reales.

### 2026-12-28 — P06: Composteras, capacidad y red de cooperativas + Preview en Vercel
- **Qué se realizó:**
  - Migración `20261229000000_10_compost_sites_and_coverage_rpcs.sql` aplicada en `recircular-dev`: `create_compost_site_with_private_location` (grilla 500 m, `pending`), `admin_verify_compost_site` (solo `admin`, exige org verificada, auditoría + notificación), `upsert_organization_coverage` (`MultiPolygon` validado con `ST_IsValid`), `update_capacity_slot_safe` (`FOR UPDATE`, impide reducir `max_kg` bajo `reserved_kg + accepted_kg`) y `check_point_in_org_coverage` (`ST_Covers` con bordes).
  - Polígonos de referencia de 15 barrios de CABA + validador GeoJSON (`src/lib/geo/caba-barrios.ts`), esquemas Zod y DTOs (`src/lib/validation/compost-sites.ts`).
  - Endpoints API v1: `GET/POST /api/v1/compost-sites`, `GET/PATCH /api/v1/compost-sites/:id`, `GET/PUT /api/v1/compost-sites/:id/material-rules`, `GET/POST /api/v1/compost-sites/:id/capacity-slots`, `PATCH /api/v1/compost-sites/:id/capacity-slots/:slotId`, `GET/PUT /api/v1/organizations/:id/coverage` y `POST /api/v1/admin/compost-sites/:id/verify`.
  - Panel y directorio accesible `/composteras` (`src/features/compost/compost-sites-workspace.tsx`, enlazado desde `/perfil`), sin organizaciones reales sin acuerdos.
  - Configuración de `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (`recircular-dev`) en Vercel **Preview** (sin Service Role en cliente ni tocar producción).
- **Qué se verificó (evidencia real ejecutada):**
  - Live SQL en `recircular-dev` (`ROLLBACK`): `ALL_P06_COMPOST_SITES_AND_COVERAGE_SQL_TESTS_PASSED` y Test 10 incorporado y verificado en `supabase/tests/rls_and_constraints.sql` (`TEST_10_IN_RLS_SUITE_PASSED`), cubriendo alta de compostera pendiente, cobertura `MultiPolygon` interior/borde exacto/exterior (`ST_Covers`), rechazo de polígono auto-intersectado, aislamiento cruzado, verificación admin y bloqueo de reducción de `max_kg` bajo `reserved_kg + accepted_kg`.
  - Supabase Security Advisors: **0 hallazgos** de ejecución `anon` en las 4 RPCs nuevas de P06 (`REVOKE ALL ... FROM PUBLIC, anon` verificado).
  - Tests locales: `npm run lint` (0 errores/warnings), `npm run typecheck` (0 errores), `npm run test` (15 archivos, 59/59 aprobados), `npm run build` (37 rutas + Proxy) y `npm run test:e2e` (10/10 en `mobile-360` y `desktop-chromium`).
  - Despliegue Preview en Vercel (`https://recircular-1g0cesu36-cesjavis-projects.vercel.app`, inspector `https://vercel.com/cesjavis-projects/recircular/HwrsoPUfFeH1QouhZWkTNh3VXkUT`) conectado a `recircular-dev` con variables públicas en entorno `Preview` y verificado en vivo mediante `vercel curl` (`/api/healthz`, `/api/v1/materials`, `/api/v1/listings`, `/api/v1/compost-sites` y rutas SSR `/`, `/mapa`, `/composteras`, `/publicar`, `/ingresar`, `/perfil`).
- **Siguientes pasos:**
  1. Avanzar a **P07 — Motor de matching** (`GET /api/v1/listings/:id/matches`).

### 2026-12-28 — P05: Mapa MapLibre y búsqueda espacial pública
- **Qué se realizó:**
  - Instalación fijada de `maplibre-gl@6.23.1`.
  - Migración `20261228230000_09_spatial_search_rpc.sql` aplicada en `recircular-dev`: índice parcial `listings_published_material_expires_idx` y función `SECURITY INVOKER` `public.search_public_listings` operando estrictamente sobre `public_location` (`ST_DWithin` / `ST_Distance`), con distancias devueltas cuantizadas cada 100 m y paginación estable por cursor `(cursor_distance_m, id)`.
  - Adaptador de geocodificación (`src/lib/geo/geocoder.ts`) con 15 centroides públicos de barrios/comunas de CABA (sin domicilios particulares ni dependencia obligatoria de GPS) y endpoint `GET /api/v1/geo/geocode`.
  - Extensión de `GET /api/v1/listings` con parámetros `lat`, `lon`, `radiusM` (`100..10000`), `stream`, `material`, `limit` (`1..100`) y cursor opaco base64url.
  - Componente `src/features/map/maplibre-canvas.tsx` (clustering GeoJSON, estilo configurable vía `NEXT_PUBLIC_MAP_STYLE_URL` o lienzo base local sin tiles comunitarios, atribución visible y degradación segura sin WebGL) integrado en `/mapa` junto a lista accesible con filtros y reintento ante error.
- **Qué se verificó (evidencia real ejecutada):**
  - Live SQL en `recircular-dev` como `anon` (`ROLLBACK`): `ALL_P05_SPATIAL_POSTGIS_TESTS_PASSED` (bordes de radio 2000 m, exclusión de lejanos/expirados/otra corriente, paginación estable de 2 páginas sin solapes, cuantización a múltiplos de 100 m, rechazo de radio > 10 km).
  - `EXPLAIN (ANALYZE, BUFFERS)` en 500 filas sintéticas: `Index Scan using listings_public_location_gist_idx`, tiempo total **6.18 ms**.
  - Tests Vitest (geocoder, validación espacial `/listings`, UI `/mapa` con estados de error y guarda de cero secretos de servidor en componentes `"use client"`) + Playwright (`mobile-360` y `desktop-chromium`) + `lint`, `typecheck` y `build`.
- **Siguientes pasos:**
  1. Avanzar a **P06 — Composteras, capacidad y red de cooperativas** (Fase 2A).

### 2026-12-28 — P04: Publicaciones, fotos privadas sin EXIF y privacidad
- **Qué se realizó:**
  - Migración `20261228220000_08_storage_and_listings_rpcs.sql` aplicada en `recircular-dev`: bucket privado `listing-photos` (`public = false`, 10 MB, jpeg/png/webp), políticas RLS en `storage.objects` (`raw/{uid}/{listingId}/{photoId}` y `sanitized/{listingId}/{photoId}.webp`), y RPCs transaccionales `create_listing_with_private_location`, `publish_listing` y `cancel_listing`.
  - Módulos de privacidad y media: `src/lib/geo/public-grid.ts` (grilla determinista 500 m + parser PostGIS), `src/lib/media/sanitize-image.ts` (`sharp@0.35.6`, detección real por magic bytes, orientación EXIF `.rotate()`, re-codificación WebP sin metadatos EXIF/XMP/IPTC) y `src/lib/supabase/storage-admin.ts` (cliente acotado al servidor sin exponer ni loguear URLs firmadas).
  - Endpoints API v1: `GET /api/v1/materials`, `GET/POST /api/v1/listings`, `GET/PATCH /api/v1/listings/:id`, `POST /api/v1/listings/:id/publish`, `POST /api/v1/listings/:id/cancel`, `POST /api/v1/listings/:id/photos`, `POST /api/v1/listings/:id/photos/:photoId/complete` y `POST /api/v1/listings/:id/report`.
  - UI accesible de publicación en `/publicar` (`src/features/listings/publish-listing-form.tsx`) con reglas diferenciadas para orgánicos separados en origen vs. objetos en vía pública.
  - Documentación: `docs/openapi.yaml` y `docs/SECURITY.md`.
- **Qué se verificó (evidencia real ejecutada):**
  - Live SQL en `recircular-dev` (`ROLLBACK`): `ALL_P04_LISTINGS_AND_STORAGE_SQL_TESTS_PASSED` (bucket privado `listing-photos`, creación de borrador con grilla 500 m, publicación, rechazo de material prohibido y cancelación).
  - Tests binarios reales con `sharp` (`src/lib/media/sanitize-image.test.ts`), grilla espacial (`src/lib/geo/public-grid.test.ts`) y API completa (`src/app/api/v1/listings.test.ts`): orgánico prohibido, sin peso, callejero, ventanas inválidas, foto manipulada, upload ajeno, EXIF eliminado, expiración, autor vs. tercero, saneador no disponible y reportes de abuso.
  - `npm run lint`, `npm run typecheck`, `npm run test`, `npm run build` y `npm run test:e2e` aprobados.
- **Siguientes pasos:**
  1. Avanzar a **P05 — Mapa y búsqueda espacial** (MapLibre GL JS + búsqueda PostGIS `ST_DWithin` estrictamente sobre `public_location`).

### 2026-12-28 — P03: Auth SSR, perfiles, organizaciones y roles
- **Qué se realizó:**
  - Integración de `@supabase/supabase-js` `2.121.0` y `@supabase/ssr` `0.12.7` con clientes SSR/Browser/Bearer (`src/lib/supabase/client.ts`, `server.ts`, `proxy.ts`) y `src/proxy.ts` para refresco seguro de sesión.
  - Migraciones `20261228210000_06_auth_profile_trigger_and_admin_rpcs.sql` y `20261228211500_07_revoke_anon_rpc_execute.sql` aplicadas en `recircular-dev`: trigger `on_auth_user_created`, RPC `public.admin_verify_organization` (solo `admin`, con auditoría en `events` y notificación in-app al `owner`), RPC `public.accept_organization_invitation` (validación por email real + `token_hash` SHA-256) y revocación explícita de `EXECUTE` a `anon`.
  - Capa HTTP segura: validación CSRF/Origin (`src/lib/http/csrf.ts`), anti-open-redirect (`safeRedirectPath`), mapeo seguro de errores SQL sin PII (`src/lib/http/responses.ts`), autorización derivada de DB (`src/lib/http/auth.ts`, nunca `user_metadata`), guardas separadas de UI (`src/lib/permissions/index.ts`) y esquemas Zod estrictos + DTOs (`src/lib/validation/auth-orgs.ts`).
  - Endpoints: `/auth/callback`, `/auth/signout`, `GET/PATCH /api/v1/me`, `GET/POST /api/v1/organizations`, `GET/PATCH /api/v1/organizations/:id`, `GET/POST /api/v1/organizations/:id/members`, `PATCH /api/v1/organizations/:id/members/:userId`, `POST /api/v1/organizations/invitations/accept`, `GET /api/v1/admin/organizations`, `POST /api/v1/admin/organizations/:id/verify`.
  - UI responsive y accesible en `/ingresar`, `/perfil` y `/admin/organizaciones` (sin emails externos reales configurados).
- **Qué se verificó (evidencia real ejecutada):**
  - Tests SQL en vivo sobre `recircular-dev` (`ROLLBACK`): `ALL_P03_AUTH_AND_ORG_RPC_TESTS_PASSED` (auto-creación de perfil, bloqueo de `owner`/`moderator` en `admin_verify_organization`, aprobación de `admin` con evento en `events`, bloqueo de robo de token de invitación por otro email y aceptación válida por email coincidente).
  - Tests unitarios y de matriz de roles (`src/lib/http/csrf.test.ts`, `src/lib/validation/auth-orgs.test.ts`, `src/app/api/v1/auth-orgs.test.ts`): anónimo, miembro de otra org, propietario, coordinador, operador, moderador, administrador y ataque CSRF.
  - `npm run lint`, `npm run typecheck`, `npm run test`, `npm run build` y `npm run test:e2e` (mobile 360px + desktop) aprobados.
- **Siguientes pasos:**
  1. Revisar Fase 1 (P00–P03) con criterio **P17** y/o desplegar preview actualizado en Vercel.
  2. Avanzar a **P04 — Publicaciones, fotos y privacidad** (Fase 2A).

### 2026-12-28 — P02: Esquema MVP PostgreSQL, PostGIS, `btree_gist` y RLS (verificado en `recircular-dev`)
- **Qué se realizó:**
  - Creación del proyecto Supabase gratuito y aislado `recircular-dev` (`sa-east-1`, PostgreSQL 17) y aplicación de 5 migraciones versionadas (`01` a `05`):
    - `20261228190000_01_extensions_and_types.sql`: extensiones `pgcrypto`, `postgis`, `btree_gist` (actualizado con `WITH SCHEMA extensions` para futuros entornos limpios), esquema `private` y enums MVP.
    - `20261228190100_02_core_tables_and_constraints.sql`: 24 tablas MVP, índices GiST, `EXCLUDE USING gist` anti-solapamiento en slots, `reserved_kg + accepted_kg <= max_kg`, índices únicos parciales de reserva/retiro activo, triggers de materiales prohibidos/orgánicos, anti-autoverificación e inmutabilidad append-only de `events` y `receptions`. Sin tablas post-MVP.
    - `20261228190200_03_materials_catalog.sql`: catálogo inicial de materiales.
    - `20261228190300_04_security_helpers_and_rls.sql`: helpers `SECURITY DEFINER` con `search_path` fijo, `private.snap_to_public_grid(500m)`, grants mínimos y RLS en las 24 tablas.
    - `20261228200000_05_harden_triggers_rls_and_perf.sql`: corrección crítica detectada por Test 6a (`current_user` dentro de triggers `SECURITY DEFINER` devolvía el owner `postgres` en vez del rol `authenticated`; corregido con `SECURITY INVOKER` en `prevent_direct_slot_balance_tampering` y `current_setting('role', true)` en `prevent_non_admin_verification_change`), traslado de `btree_gist` a `extensions`, eliminación de políticas múltiples permisivas y optimización `(SELECT auth.uid())` en RLS.
  - Regeneración de tipos reales desde `recircular-dev` en `src/types/database.ts` y configuración local (ignorada por Git) de `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` en `.env.local`.
- **Qué se verificó (evidencia real ejecutada):**
  - Suite SQL `supabase/tests/rls_and_constraints.sql` ejecutada en `recircular-dev` (con `ROLLBACK`): **`ALL_P02_RLS_AND_CONSTRAINT_TESTS_PASSED`** (materiales prohibidos, orgánico sin peso, solapamiento `btree_gist`, exceso de cupo, doble reserva aceptada, polígono inválido, cuantización de grilla 500 m, acceso anónimo bloqueado, aislamiento entre vecinos, bloqueo de autoasignación en `platform_roles`, bloqueo de autoverificación por INSERT y UPDATE, gate de organización pendiente, acceso autorizado del recuperador asignado y bloqueo de alteración directa de `reserved_kg`).
  - Supabase Performance Advisors: **0 advertencias** `auth_rls_initplan` (bajó de 29 a 0) y **0 advertencias** `multiple_permissive_policies` (bajó de 2 a 0).
  - Supabase Security Advisors: **0 hallazgos** en nuestras 24 tablas, funciones `private.*` y políticas RLS (solo 3 avisos `INFO` esperados por diseño en tablas internas sin políticas para clientes: `idempotency_records`, `outbox`, `rate_limit_buckets`; nota: en `recircular-dev` persisten avisos de `postgis` instalado en `public` —no relocalizable una vez creado—, ya corregido en `01` con `WITH SCHEMA extensions` para staging y producción).
  - `npm run lint`: pasó (0 errores, 0 advertencias).
  - `npm run typecheck`: pasó (0 errores contra los tipos generados reales).
  - `npm run test`: 5 archivos, 14/14 tests aprobados.
  - `npm run build`: compilación Next.js 16.5.3 exitosa.
- **Siguientes pasos:**
  1. Avanzar a **P03 — Auth, perfiles y organizaciones** (integrando `@supabase/ssr` contra `recircular-dev`, flujo login/registro/callback/recuperación, `/api/v1/me`, `/api/v1/organizations`, `/api/v1/admin/organizations` y tests negativos).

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
