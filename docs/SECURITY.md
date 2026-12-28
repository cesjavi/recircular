# ReCircular — Seguridad y privacidad por diseño

Este documento resume los controles implementados en Fases 1 y 2A (P01–P04).

---

## 1. Privacidad de domicilios y anti-triangulación

- **Separación física en base de datos:** la dirección, las notas de retiro y la coordenada exacta (`precise_location`) se almacenan únicamente en `public.listing_private_locations` y `public.compost_site_private_locations`.
- **Acceso restringido por RLS:** el rol `anon` tiene revocado todo acceso a las tablas privadas. Los usuarios `authenticated` solo pueden leer una ubicación privada si son autores, miembros autorizados de la organización generadora, moderadores/administradores o intervinientes asignados a un retiro activo (`scheduled`, `assigned`, `collected`).
- **Grilla pública determinista (500 m):** al crear una publicación vía `create_listing_with_private_location`, el servidor calcula `public_location` proyectando a EPSG:3857 y cuantizando al centroide de la celda de 500 m (`private.snap_to_public_grid`). Las respuestas públicas (`ListingPublicDto`) jamás incluyen `address`, `pickupNotes` ni la coordenada original.
- **Consultas públicas espaciales (P05):** el filtrado (`ST_DWithin`) y ordenamiento (`ST_Distance`) públicos operan estrictamente sobre `public_location`, nunca sobre `precise_location`.

## 2. Fotografías privadas y eliminación de EXIF

- **Bucket privado:** `listing-photos` tiene `public = false`, límite de 10 MB y tipos permitidos `image/jpeg`, `image/png`, `image/webp`.
- **Autorización por objeto en Storage:** el usuario autenticado solo puede subir archivos bajo `raw/{auth.uid()}/{listingId}/{photoId}` para publicaciones propias en estado editable (`draft`/`published`).
- **Saneamiento obligatorio antes de exposición (`POST /photos/:photoId/complete`):**
  1. Verificación real de tipo por **magic bytes** (`JPEG`, `PNG`, `WebP`) — nunca por extensión ni `Content-Type` declarado.
  2. Validación de tamaño (`<= 10 MB`) y dimensiones (`16×16` a `8000×8000`).
  3. Re-codificación con `sharp` aplicando `.rotate()` (respeta orientación EXIF antes de eliminar metadatos) hacia WebP sin EXIF/GPS/XMP/IPTC y verificación explícita posterior (`exif`, `xmp`, `iptc` ausentes).
  4. Carga en `sanitized/{listingId}/{photoId}.webp` y **borrado obligatorio del archivo crudo** antes de marcar `moderation_status = 'ready'`.
  5. Si el saneador no está disponible en el entorno, la foto permanece en `pending_sanitization` y queda oculta al público.
  6. Si el archivo es inválido o manipulado, el archivo crudo se borra y la foto pasa a `rejected`.
- **No loguear URLs firmadas ni PII.**

## 3. Autorización, CSRF y errores seguros

- **Sin confianza en `user_metadata`:** los roles globales viven en `public.platform_roles` y las membresías en `public.organization_members` (con verificación administrativa auditada vía `admin_verify_organization`).
- **CSRF/Origin:** toda mutación autenticada por cookie verifica `Origin` (o `Referer`) contra el origen permitido (`403 CSRF_ORIGIN_MISMATCH`).
- **Anti-Open-Redirect:** `/auth/callback` sanitiza el parámetro `next` aceptando únicamente rutas relativas internas.
- **Errores seguros:** las respuestas HTTP usan `{ error: { code, message, requestId } }` sin exponer detalles SQL ni datos personales.

## 4. Logs redactados, rate limiting y schedulers compatibles (P10)

- **Logs estructurados redactados (`src/lib/observability/logger.ts`):** las claves sensibles (`authorization`, `cookie`, `token`, `secret`, `address`, `pickupNotes`, `exactLocation`, `signedUrl`, emails) se reemplazan por `[REDACTED]` antes de emitirse.
- **Correo externo con opt-in y sanitización (`src/server/notifications/email-adapter.ts`):** usa `MockEmailProvider` por defecto (sin contratar servicios externos pagos sin aprobación) y `buildSafeOutboxEmail` elimina direcciones, coordenadas, notas y fotos privadas antes de cualquier envío.
- **Rate limiting persistente (`public.consume_rate_limit`):** ventana fija en PostgreSQL (`public.rate_limit_buckets`) aislada al `auth.uid()` del actor autenticado.
- **Alternativas de scheduler compatibles para `POST /api/v1/jobs/dispatch` (`Authorization: Bearer <CRON_SECRET>`):**
  - **Vercel Schedules / Cron Jobs:** configurar según los límites vigentes del plan contratado (sin asumir frecuencias sub-diarias en planes gratuitos sin validar cuotas activas).
  - **Supabase `pg_cron` + `pg_net`:** ejecutar `public.expire_stale_records()` en PostgreSQL o disparar el webhook autenticado cuando las extensiones estén habilitadas en el plan.
  - **GitHub Actions `schedule`:** workflow periódico usando `CRON_SECRET` en GitHub Secrets.
  - **Resiliencia:** las notificaciones in-app se escriben en la misma transacción DB y los vencimientos se evalúan también de forma *lazy* en lecturas y transacciones críticas.
