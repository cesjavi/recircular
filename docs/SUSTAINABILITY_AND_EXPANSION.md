# ReCircular — Sostenibilidad, hardening, SLA y expansión (Fase 6 / P16)

**Última actualización:** 2026-12-28  
**Ámbito actual habilitado:** `ar-caba` (Ciudad Autónoma de Buenos Aires, grilla pública 500 m, zona `America/Argentina/Buenos_Aires`).

---

## 1. Modelo de sostenibilidad y regla de acceso gratuito

| Actor | Acceso básico | Elegible para plan comercial opcional | Política obligatoria |
|---|---|---|---|
| Vecinos / generadores individuales | **Gratuito siempre** | No (`eligibleForCommercialPlan: false`) | Nunca cobrar por publicar ni consultar el mapa |
| Recuperadores urbanos | **Gratuito siempre** | No (`eligibleForCommercialPlan: false`) | Nunca cobrar por recibir asignaciones, rutas ni registrar retiros |
| Organizaciones comunitarias sin fines de lucro | **Gratuito siempre** | No | Sin barreras de pago |
| Comercios, consorcios, empresas, instituciones | Gratuito en piloto | Sí, **solo bajo feature flag y acuerdo escrito** | Reportes agregados auditables y coordinación recurrente |

- **Feature flags comerciales (`src/lib/features/flags.ts`):** `FEATURE_ORG_SUBSCRIPTIONS_ENABLED=false`, `FEATURE_AGGREGATED_REPORTS_ENABLED=false`, `FEATURE_SERVICE_COORDINATION_ENABLED=false`.
- **Sin pasarela de cobros real:** `realPaymentsIntegrated: false`. Ningún proveedor de pagos (Mercado Pago, Stripe, etc.) se integrará sin aprobación explícita, validación contable/impositiva y demanda medida en piloto.

### Marco de revisión de costo por kg (a completar con datos reales de piloto)
- **Fórmula transparente:** `costo_por_kg = (costo_infraestructura_mensual + costo_soporte_operativo + costo_logístico_si_aplica) / kg_orgánicos_aceptados_medidos`.
- **Infraestructura base estimada (etapa piloto CABA):**
  - Vercel Hobby/Pro: USD 0–20/mes.
  - Supabase Free/Pro (PostgreSQL + PostGIS + Storage privado + backups diarios PITR en Pro): USD 0–25/mes.
  - Tiles vectoriales / geocodificación (uso moderado o proveedor con cuota pactada): USD 0–15/mes.
  - Proveedor de email transaccional (tras aprobación): USD 0–20/mes.
  - **Total estimado etapa piloto:** USD 0–80/mes (sin IA externa paga ni solver de rutas pago).

---

## 2. Ámbitos por organización y ciudad (`src/lib/geo/city-scopes.ts`)

- Toda consulta y mutación operativa está aislada por **RLS multi-organización** en PostgreSQL.
- El diseño de ámbitos por ciudad (`CITY_SCOPES`: `ar-caba` activo; `ar-gba-norte` inactivo como plantilla) permite habilitar nuevos municipios/barrios sin duplicar tablas, conservando:
  - Grilla pública determinista configurable por ciudad (500 m por defecto).
  - Zona horaria IANA por ciudad/organización.
  - Aislamiento estricto: ningún usuario ni organización de un ámbito accede a domicilios privados, lotes o recorridos de otro ámbito.

---

## 3. Auditoría integral P17 (seguridad, privacidad, retención y derechos)

### Seguridad y acceso
- **33/33 tablas en `public` con RLS habilitado** (`rls_disabled_tables = 0`) tras las 18 migraciones en `recircular-dev`.
- **Únicas RPCs de app ejecutables por `anon`:** `public.search_public_listings` (solo lectura sobre `public_location`, cuantizada cada 100 m) y `public.check_point_in_org_coverage` (predicado de solo lectura sobre cobertura pública); todas las demás 39 RPCs revocadas a `PUBLIC` y `anon`.
- **Autorización 100% desde DB:** cero uso de `user_metadata`, cero secretos en componentes `"use client"`, CSRF/Origin en mutaciones con cookie, `Idempotency-Key` en mutaciones críticas y `CRON_SECRET` con `timingSafeEqual`.
- **Fotos y domicilios:** bucket privado `listing-photos`, saneamiento EXIF real con `sharp` y borrado de crudo; direcciones exactas únicamente en `*_private_locations` con acceso acotado a ventana operativa.

### Retención y derechos del usuario (alineado con Ley 25.326 AR)
- **Derecho de acceso y portabilidad:** `GET /api/v1/me/data-export` (`Cache-Control: no-store`) entrega únicamente datos del propio usuario autenticado junto con la política de retención vigente.
- **Retención:**
  - Fotos crudas (`raw/*`): eliminadas inmediatamente tras saneamiento.
  - Fotos saneadas (`sanitized/*`): retenidas mientras dure la publicación/moderación y purgables tras 90 días de cierre.
  - Ubicaciones privadas: acceso bloqueado automáticamente fuera de la ventana activa; purgables/anonimizables tras 180 días de cierre operativo.
  - Registros append-only (`events`, `receptions`, `compost_batch_inputs`, `compost_measurements`, `compost_distributions`): conservan trazabilidad ambiental sin eliminar rechazos; ante solicitud de baja se anonimiza la identidad del titular preservando saldos agregados sin PII.

### Observabilidad, restauración y rendimiento
- Logger JSON estructurado con redacción recursiva de tokens, emails, teléfonos y URLs firmadas (`src/lib/observability/logger.ts`).
- `GET /api/healthz` sin caché ni exposición de secretos.
- Índice espacial GiST verificado en vivo (`EXPLAIN ANALYZE`: 6.18 ms sobre 500 registros).
- Procedimientos de backup, restore en staging y rollback documentados en [OPERATIONS.md](file:///d:/sistemas/reciclar/docs/OPERATIONS.md).

---

## 4. SLA realista, soporte y onboarding de nuevos barrios

- **Disponibilidad objetivo realista (piloto CABA):** **99,0 % mensual** en horario operativo (lun–sáb 07:00–21:00 ART), con degradación segura offline/manual y sin promesas irreales de 99,99 %.
- **Ventana de respuesta a incidentes:**
  - Crítico (fuga de privacidad, doble reserva, caída total de API): respuesta < 2 h hábiles, mitigación/rollback inmediato.
  - Alto (error en recepciones, fotos o notificaciones): < 24 h hábiles.
  - Medio/Bajo (mejoras UX, consultas): < 72 h hábiles.
- **Requisitos obligatorios antes de abrir un nuevo barrio o ciudad (puerta de expansión):**
  1. Al menos 1 cooperativa verificada con cobertura poligonal acordada por escrito.
  2. Al menos 1 sitio receptor/compostera verificada con capacidad confirmada (`max_kg`) y reglas de admisión cargadas.
  3. Capacitación práctica de recuperadores y operadores en el flujo móvil de 1–2 toques y protocolo de rechazos/excepciones.
  4. Prueba de restauración de backup en staging y monitoreo activo de alertas/cron.
  5. Revisión de costo por kg y tasa de rechazo (< 15 % objetivo propuesto) del barrio piloto previo.

---

## 5. Deudas conocidas y dictamen Go / No-Go de expansión

### Deudas y pendientes externos (no técnicos del código)
1. **Acuerdos reales de Fase 0** firmados con cooperativa y sitio receptor en CABA.
2. **Proyecto Supabase productivo dedicado (`recircular-prod`)** con PITR/backups automáticos, separado de `recircular-dev` (actualmente Vercel apunta a `recircular-dev` para demostración).
3. **Configuración de repositorio Git remoto** para corrida automática de `.github/workflows/ci.yml` (`AC-19` remoto) y configuración de `CRON_SECRET` en scheduler productivo.
4. **Prueba real de restore de backup** sobre entorno staging con datos sintéticos.
5. **Validación metodológica de CO₂** (si en el futuro se decidiera reportarlo con rango de incertidumbre) y evaluación con muestras reales autorizadas antes de activar `AI_ASSIST_ENABLED=true`.

### Dictamen final (P16 + P17)
- **GO técnico (plataforma completa P00–P17):** 100 % de los criterios de aceptación técnicos verificados (`AC-01`–`AC-18`, `AC-20`, `AC-21`, `AC-22` verificados; `AC-19` verificado localmente al 100 % con 0 hallazgos críticos abiertos).
- **NO-GO operativo de expansión multi-barrio / comercial:** mantener alcance acotado a demostración/piloto controlado en `ar-caba` y feature flags comerciales apagados hasta cerrar los 5 pendientes operativos listados arriba y medir demanda, capacidad y costo por kg reales en calle.
