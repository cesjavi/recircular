# ReCircular — Manual de operaciones, seguridad y despliegue (P11)

Este runbook cubre la operación reproducible de ReCircular en entornos aislados (`dev` / `staging` / `production`) sobre **Vercel** y **Supabase PostgreSQL + PostGIS**.

---

## 1. Separación estricta de entornos

| Entorno | Base Supabase | Variables Vercel | Datos permitidos |
|---|---|---|---|
| Local / Dev | Proyecto aislado `recircular-dev` (o local con Docker) | `.env.local` (ignorado por Git) | Solo sintéticos (`supabase/seed.sql`) |
| Staging | Proyecto aislado `recircular-staging` (crear antes del piloto) | Entorno `Preview` | Solo sintéticos / simulacro |
| Production | Proyecto dedicado `recircular-prod` (crear solo tras aprobación Go) | Entorno `Production` | Datos reales bajo acuerdos de piloto |

> **Regla estricta:** nunca versionar `.env.local`, nunca exponer `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`, `DATABASE_URL` ni `EMAIL_PROVIDER_API_KEY` con prefijo `NEXT_PUBLIC_`.

## 2. Variables de entorno y setup de producción

### Cliente (`NEXT_PUBLIC_*`)
- `NEXT_PUBLIC_APP_URL`: URL canónica del entorno (p. ej. `https://recircular.example`).
- `NEXT_PUBLIC_SUPABASE_URL`: URL del proyecto Supabase del entorno.
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`: clave pública publishable del entorno.
- `NEXT_PUBLIC_MAP_STYLE_URL` (opcional): estilo MapLibre autorizado; si se omite usa OpenFreeMap (`liberty`) con fallback local a polígonos de barrios CABA.

### Servidor (solo en Server / Vercel Encrypted Secrets)
- `SUPABASE_SERVICE_ROLE_KEY`: requerido solo para saneamiento de fotos (`storage-admin.ts`) y endpoint interno `/api/v1/jobs/dispatch`.
- `CRON_SECRET`: secreto aleatorio ≥ 32 bytes para autenticar `POST /api/v1/jobs/dispatch` vía `Authorization: Bearer <CRON_SECRET>`.
- `DATABASE_URL`: solo para ejecutar migraciones y pruebas SQL en CI/staging.
- `EMAIL_PROVIDER_API_KEY` y `EMAIL_FROM`: opcionales; en MVP se usa `MockEmailProvider` por defecto.

### Supabase Auth
- Configurar en **Authentication → URL Configuration**:
  - **Site URL:** URL canónica del entorno.
  - **Redirect URLs:** `<APP_URL>/auth/callback`.

## 3. Migraciones, Backups, Restore y Rollback

### Aplicar migraciones en un entorno nuevo
1. Ejecutar en orden alfabético las 15 migraciones en `supabase/migrations/20261228190000_01_*.sql` … `20261229041500_15_*.sql`.
2. Ejecutar la suite no destructiva (`ROLLBACK`):
   ```bash
   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/rls_and_constraints.sql
   ```
3. Verificar **Supabase Security & Performance Advisors**: 0 advertencias `anon` sobre funciones `SECURITY DEFINER` propias y 0 alertas `auth_rls_initplan`.

### Backups y prueba de Restore (antes del piloto)
- Habilitar backups diarios (o PITR según plan Supabase contratado) y respaldos lógicos periódicos con `pg_dump --format=custom --no-owner`.
- **Prueba obligatoria en staging antes de abrir piloto:** restaurar un respaldo en un proyecto temporal, ejecutar `rls_and_constraints.sql` y comprobar conteos de `listings`, `pickups` y `receptions`.

### Rollback de aplicación y base de datos
- **Aplicación (Vercel):** promover inmediatamente el despliegue anterior saludable desde Vercel Dashboard o `vercel rollback <deployment-url>`.
- **Base de datos:** seguir estrategia *expand-and-contract* (nunca ejecutar `DROP TABLE`/`DROP COLUMN` destructivos sin ventana de migración y backup verificado). Si una RPC nueva presenta regresión, desplegar una migración correctiva hacia adelante que restaure la definición anterior.

## 4. Scheduler de vencimientos y Outbox (`POST /api/v1/jobs/dispatch`)

- Las notificaciones in-app se escriben en la misma transacción DB y los vencimientos se evalúan también de forma *lazy* en lectura/transacción.
- Para el barrido periódico (`expire_stale_records`) y el despacho externo del outbox (`claim_outbox_batch` con `SKIP LOCKED`), elegir una alternativa compatible con el plan vigente:
  1. **Vercel Schedules / Cron Jobs** (verificando frecuencia admitida por el plan contratado).
  2. **Supabase `pg_cron` + `pg_net`** (cuando el plan incluya dichas extensiones).
  3. **GitHub Actions `schedule`** invocando `POST <APP_URL>/api/v1/jobs/dispatch` con `Authorization: Bearer ${{ secrets.CRON_SECRET }}`.

## 5. Monitoreo, logs redactados y Smoke Tests post-deploy

- Todos los logs estructurados pasan por `src/lib/observability/logger.ts` (redacta tokens, cookies, direcciones, notas, URLs firmadas y emails).
- **Smoke tests obligatorios tras cada deploy:**
  1. `GET /api/healthz` → `200 OK`, `Cache-Control: no-store`, sin secretos.
  2. `GET /api/v1/materials` → `200 OK` devolviendo materiales habilitados (sin `prohibited`).
  3. `GET /api/v1/listings?lat=-34.618&lon=-58.443&radiusM=3000` → `200 OK`, sin `address` ni `pickupNotes`.
  4. `GET /api/v1/pickups` (sin sesión) → `401 UNAUTHENTICATED`.
  5. `POST /api/v1/jobs/dispatch` (sin token) → `401` o `503`.
  6. Navegar `/mapa` en 360 px y escritorio: verificar carga del worker `/maplibre-gl-worker.js`, render del mapa vectorial CABA y alternancia Lista/Mapa sin errores de consola.

## 6. Runbook rápido de incidentes

| Incidente | Diagnóstico | Mitigación inmediata |
|---|---|---|
| Mapa en blanco | Revisar DevTools → `maplibre-gl-worker.js` y `NEXT_PUBLIC_MAP_STYLE_URL` | Verificar `prebuild` (`scripts/sync-maplibre-worker.mjs`) y exclusión en `src/proxy.ts`. |
| Outbox acumulado en `failed`/`dead` | Inspeccionar `outbox.last_error` y logs `jobs.dispatch.completed` | Corregir credenciales del proveedor de email; los locks vencidos se recuperan automáticamente en `claim_outbox_batch`. |
| Reporte de contaminación o privacidad | Abrir `/admin/moderacion` como `moderator`/`admin` | Ejecutar **Resolver y ocultar publicación** con motivo auditado (`moderate_abuse_report`). |
| Error `409 Conflict` en reserva | Esperado ante doble reserva o cupo excedido | Confirmar en `/composteras` el cupo disponible real (`max_kg - reserved_kg - accepted_kg`). |
