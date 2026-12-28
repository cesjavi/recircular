# ReCircular — Plan operativo de piloto CABA (P11)

**Estado del documento:** Release Candidate MVP (Fase 2C)  
**Ámbito inicial:** Piloto controlado en 1–2 barrios de CABA (p. ej. Caballito / Almagro / Villa Crespo), enfocado exclusivamente en **orgánicos separados en origen** aptos para compostaje.  
**Advertencia:** este documento define protocolos propuestos y criterios de entrada; **no presupone acuerdos existentes** ni reemplaza habilitaciones sanitarias, ambientales o municipales.

---

## 1. Preparación previa obligatoria (Fase 0 — Prerrequisito antes de abrir a terceros)

Antes de invitar organizaciones reales o abrir registros públicos en producción:
1. **Entrevistas y validación de campo** con al menos:
   - 1 sitio receptor / compostera comunitaria o institucional con capacidad real verificada.
   - 1 cooperativa de recuperadores urbanos con zona de cobertura y disponibilidad voluntaria acordada.
   - 5–10 generadores iniciales (cafeterías, verdulerías, consorcios o vecinos) dispuestos a separar en origen.
2. **Acuerdos por escrito (no implícitos):**
   - Condiciones de trabajo, horarios, cobertura territorial y remuneración/contraprestación acordada con la cooperativa.
   - Reglas de admisión de materiales, cupo máximo semanal/diario y protocolo ante rechazos del sitio receptor.
   - Encuadre legal, sanitario y de protección de datos personales (Ley 25.326 Argentina).

## 2. Verificación de organizaciones y composteras

- Ninguna organización nace verificada (`verification_status = 'pending'`).
- Un administrador en `platform_roles` verifica en `/admin/organizaciones` y vía `POST /api/v1/admin/compost-sites/:id/verify` solo después de validar:
  1. Identidad institucional / referente responsable.
  2. Cobertura geográfica real (`MultiPolygon` oficial por barrio/comuna de CABA).
  3. Capacidad real en kg por ventana horaria y condiciones de seguridad en el sitio receptor.
- Cada cambio de verificación queda registrado en `public.events` (append-only) con actor y motivo.

## 3. Materiales admitidos, capacidad, rechazos e incidentes

- **Admitidos en piloto orgánico (`stream = 'organic'`, `source_type = 'source_separated'`):**
  - Borra de café limpia (sin filtros plásticos ni cápsulas).
  - Restos vegetales crudos de frutas y verduras (sin aceites ni cocidos).
  - Yerba mate usada escurrida.
  - Hojas secas y poda fina (material estructurante carbono).
- **Rechazados o bloqueados en base y API:** orgánicos mezclados, carne, pescado, lácteos, aceites, residuos sanitarios, excrementos, químicos y peligrosos.
- **Gestión de cupos y rechazos:**
  - Los cupos (`site_capacity_slots`) se reconcilian atómicamente (`reserved_kg → accepted_kg`).
  - El material rechazado (`rejected_kg`) queda registrado de forma inmutable en `receptions` con motivo obligatorio y **no ocupa cupo operativo ni se borra para mejorar métricas**.
  - Si el peso entregado excede la capacidad libre del slot, el operador acepta únicamente hasta el cupo autorizado y registra el remanente como rechazado/incidente para derivación segura.

## 4. Capacitación de campo y privacidad

- **Recuperadores (móvil 360 px):** capacitación de 20 minutos sobre el flujo en `/mis-retiros`: ver punto de encuentro temporal → retirar en 1–2 toques indicando si el peso es medido con balanza, por recipiente o estimado → reportar incidente si hubiera contaminación.
- **Privacidad operativa:**
  - Las consultas públicas (`/mapa`, `/api/v1/listings`) usan grilla de 500 m y distancias en bandas de 100 m; nunca exponen domicilios ni notas privadas.
  - Las fotos pasan por bucket privado `listing-photos` y re-codificación WebP sin EXIF antes de mostrarse.
  - El punto de encuentro exacto (`/meeting-point`) solo es visible para intervinientes mientras el retiro está activo (`scheduled`/`assigned`/`collected`) y jamás se envía por correo externo.

## 5. Costos estimados y metas propuestas (piloto de 8 semanas)

> Los costos reales dependen de precios y cuotas vigentes de Vercel, Supabase y proveedor de mapas/correo al momento de contratar. No contratar integraciones pagas sin aprobación explícita.

| Indicador piloto (propuesta) | Definición sin doble conteo | Criterio de seguimiento |
|---|---|---|
| Tasa de retiro efectivo | Lotes elegibles entregados / lotes elegibles cerrados o vencidos | Evaluar semanalmente con denominador visible |
| Tasa de rechazo / contaminación | `kg rechazados / kg recibidos` (desglosado por motivo) | Usar para ajustar guías de separación en origen |
| Desvío entre peso estimado y medido | `received_kg - estimated_kg` por tipo de generador | Calibrar estimaciones sin mezclar en KPIs |
| CO₂ evitado | `null` en MVP | **No publicar** hasta tener metodología auditable |

## 6. Dictamen Go / No-Go del Release Candidate MVP (P11)

- **Estado técnico del Release Candidate:** **GO TÉCNICO** — los criterios verificables en código y DB (`AC-01` a `AC-18`, más suite local CI de `AC-19`) cuentan con evidencia reproducible ejecutada (`95/95` Vitest, `14/14` Playwright E2E, `15` migraciones en `recircular-dev`, concurrencia real en 2 conexiones para reservas y outbox, 0 secretos en cliente, 0 hallazgos `anon` en Security Advisors).
- **Estado para apertura pública a organizaciones reales (Piloto CABA):** **NO-GO OPERATIVO (bloqueos no técnicos / de entorno productivo)** hasta completar:
  1. Acuerdos escritos reales de Fase 0 con al menos 1 cooperativa y 1 compostera receptora.
  2. Creación de proyecto Supabase de **producción** aislado (separado de `recircular-dev`), configuración de `SUPABASE_SERVICE_ROLE_KEY` y `CRON_SECRET` solo en servidor, y configuración de URLs de redirección de Supabase Auth.
  3. Ejecución verificada del workflow `.github/workflows/ci.yml` en repositorio Git remoto (GitHub Actions) y prueba real de backup/restore en staging.
