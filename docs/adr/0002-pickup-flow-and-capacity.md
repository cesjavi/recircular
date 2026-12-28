# ADR-0002: Flujo trilateral de retiros, reconciliación de cupos y cobertura MVP

- **Estado:** Aceptado (pre-implementación P00)
- **Fecha:** 2026-12-28
- **Ámbito:** Modelo de datos (P02), composteras/cooperativas (P06), reservas/retiros (P08) y recepción (P09)

---

## Contexto

Durante la revisión técnica del roadmap v1.0 se detectaron cuatro puntos donde una ambigüedad de diseño generaría retrabajo en las migraciones SQL (P02) y en las transacciones de concurrencia (P08–P09):

1. En orgánicos participan tres actores (generador, cooperativa/recuperador y operador de compostera), pero `pickup_requests` solo indicaba `pending → accepted` sin precisar quién solicita y quién confirma.
2. El documento incluye tres circuitos (`organic`, `dry`, `reuse`), cuyas reglas operativas difieren sustancialmente.
3. En `site_capacity_slots`, la fórmula `reserved + received <= max` podía descalibrarse si `estimated_kg` era opcional o si había rechazos parciales (el material rechazado no debe ocupar cupo operativo ni perder trazabilidad).
4. Dibujar polígonos GIS libres en cliente para cobertura de cooperativas agrega complejidad alta en MVP y riesgo de geometrías inválidas.

## Decisión

### 1. Flujos explícitos por circuito (`stream`)
- **Orgánicos (`organic`) — foco exclusivo del piloto CABA:**
  1. Vecino o comercio publica un `listing` con `estimated_kg > 0` obligatorio, ventana horaria y ubicación.
  2. Una **cooperativa verificada** con cobertura espacial válida crea un `pickup_request` indicando `listing_id`, `site_id`, `slot_id` y `requested_kg` (en MVP igual a `estimated_kg`, sin reservas parciales).
  3. El **operador autorizado del sitio receptor verificado** ejecuta `POST /api/v1/pickup-requests/:id/accept`. En una única RPC transaccional se bloquean `listing` y `slot`, se revalidan reglas y cupo, se reserva `reserved_kg` y se crea el `pickup` en estado `scheduled`. (Si una organización verificada opera tanto logística como compostera, el mismo flujo aplica con membresía verificada en ambos roles).
  4. El coordinador de la cooperativa asigna un recuperador activo (`assigned`), habilitando acceso temporal al punto exacto de encuentro (`GET /api/v1/pickups/:id/meeting-point`).
  5. El recuperador confirma retiro (`collected`) mediante una vista móvil simplificada de campo (1–2 toques) indicando peso medido o estimado.
  6. El operador del sitio registra la recepción (`delivered` + fila única en `receptions` con `received_kg = accepted_kg + rejected_kg`).
- **Reciclables secos (`dry`):** modelado en catálogo y esquema, habilitado operativamente después del piloto orgánico; permite `pickup_request` sin `site_id`/`slot_id` de compostera.
- **Objetos reutilizables (`reuse`):** reporte con vencimiento corto y actualización de disponibilidad vía reporte; no genera `pickup_request` ni `pickup`.

### 2. Reconciliación exacta de capacidad y no-solapamiento
- `site_capacity_slots` almacena `max_kg`, `reserved_kg` y `accepted_kg` con:
  - `CHECK (max_kg > 0 AND reserved_kg >= 0 AND accepted_kg >= 0 AND reserved_kg + accepted_kg <= max_kg)`
  - `EXCLUDE USING gist (site_id WITH =, tstzrange(start_at, end_at) WITH &&)` (requiere `btree_gist`) para prohibir solapamientos por sitio.
- `pickup_requests` y `pickups` guardan el valor congelado `reserved_kg` al momento de aceptar la reserva.
- **Al cancelar o vencer antes de `collected`:** se resta exactamente `reserved_kg` una sola vez (protegido por estado/transacción). El `listing` vuelve a `published` **solo si `available_to > now()` y `expires_at > now()`**; en caso contrario pasa a `expired`.
- **Al registrar recepción:** se resta `reserved_kg` original y se suma `accepted_kg` a `site_capacity_slots.accepted_kg`. Todo `rejected_kg` queda registrado de forma inmutable en `receptions` (y en `events`), sin consumir cupo operativo ni ser borrado para maquillar métricas. Si el peso real entregado excede el cupo remanente del slot, solo se acepta hasta el cupo autorizado y se registra incidente auditado con el peso real total.

### 3. Cobertura espacial MVP en CABA
- La tabla `organization_areas` mantiene `coverage geography(MultiPolygon, 4326)` con índice GiST y validación `ST_IsValid`.
- En el MVP (P06), las cooperativas definen su cobertura seleccionando **barrios o comunas oficiales de CABA** (a partir de polígonos GeoJSON de datos abiertos del GCBA) o subiendo un archivo GeoJSON validado en servidor, difiriendo un editor GIS interactivo a mano alzada.

### 4. Autorización global e invitaciones
- Los roles globales (`moderator`, `admin`) se almacenan en la tabla `platform_roles`, administrada únicamente con privilegios controlados y verificada por RLS/servidor.
- Las invitaciones a organizaciones se modelan en `organization_invitations` (con `email`, `role`, `token_hash`, `status`, `expires_at`) para soportar alta de miembros que aún no se registraron.

## Consecuencias

- Las migraciones de P02 y las pruebas de concurrencia de P08 tienen un contrato unívoco desde el día 1.
- Se reduce significativamente el esfuerzo de UI en P06 y el riesgo de geometrías inválidas, manteniendo intacta la capacidad PostGIS real para escalar a zonas personalizadas en el futuro.
- El flujo de campo para recuperadores queda contemplado como requisito de diseño desde el MVP, no como un agregado tardío.
