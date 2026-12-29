# ReCircular — Roadmap técnico y prompts de implementación
**Versión:** 1.1 · 28/12/2026 (ajustada pre-P00: flujo trilateral, roles/invitaciones, reconciliación de cupos y foco piloto CABA)
**Ámbito inicial:** Ciudad Autónoma de Buenos Aires (CABA)  
**Producto:** Plataforma de recuperación urbana con prioridad en compostaje y separación en origen  
**Stack:** Next.js + TypeScript + Supabase + PostgreSQL/PostGIS + Vercel  
**Horizonte propuesto:** 24 semanas, sujeto a disponibilidad del equipo y acuerdos operativos.

---

## 1. Visión y alcance

ReCircular conecta a quienes generan materiales recuperables con quienes pueden retirarlos y procesarlos. El problema central no es encontrar basura mezclada en la vía pública: es evitar que los residuos orgánicos limpios lleguen a ella.

### Circuitos

1. **Orgánicos separados en origen (prioritario):** verdulerías, cafeterías, hogares y consorcios publican materiales aptos; huertas, composteras y organizaciones verificadas indican capacidad y condiciones de recepción; recuperadores y cooperativas coordinan el retiro.
2. **Reciclables secos:** papel, cartón, plástico, metales y vidrio según aceptación de la organización receptora.
3. **Reutilización de objetos:** muebles y objetos recuperables reportados en la calle o entregados por su propietario. Los colchones, materiales voluminosos y objetos con riesgo sanitario requieren reglas específicas; no se garantiza su retiro.

### Principios no negociables

- Separación en origen, higiene y trazabilidad de orgánicos.
- Trabajo con cooperativas y recuperadores urbanos: incorporación voluntaria, diseño participativo, cobertura acordada y remuneración de servicios cuando corresponda. No reemplazar circuitos existentes.
- La aplicación coordina recursos; no presupone que una organización tenga autorización para transportar o tratar residuos.
- No promover la apertura de contenedores, la recuperación de orgánicos mezclados ni el contacto con residuos peligrosos.
- No mostrar domicilios particulares precisos en un mapa público.
- No usar IA como certificación sanitaria; revisión humana obligatoria para rechazos, contaminación y materiales dudosos.
- No afirmar porcentajes ambientales ni acuerdos institucionales sin evidencia.
- Diseño móvil, accesible y con bajo consumo de datos.

## 2. Usuarios y flujo principal

| Actor | Permisos / necesidades |
|---|---|
| Vecino | Publicar orgánicos propios, consultar puntos, reportar objetos públicos, seguir retiros. |
| Comercio / consorcio | Generar publicaciones puntuales y recurrentes; indicar peso, horarios y almacenamiento. |
| Recuperador | Ver oportunidades compatibles con su autorización/cobertura; aceptar asignaciones, recoger y entregar. |
| Cooperativa | Administrar miembros, zonas, rutas, asignaciones, capacidad logística y registros operativos. |
| Operador de compostera / huerta | Declarar tipos aceptados, horarios, capacidad; recibir o rechazar material; registrar lotes. |
| Moderador | Revisar contenidos y seguridad; gestionar reportes de abuso. |
| Administrador | Ver organizaciones, auditoría y métricas agregadas; no acceso indiscriminado a domicilios. |

### Ejemplo: retiro de borra de café

1. Una cafetería separa borra de café en un recipiente adecuado y publica 8 kg, con ventana de retiro y fotografía opcional.
2. El sistema busca operadores verificados que acepten ese material, estén dentro de la zona y tengan capacidad.
3. Un operador acepta la entrega; una cooperativa asigna un recuperador.
4. Solo las partes autorizadas reciben los datos precisos de encuentro.
5. El recuperador confirma el retiro con peso medido o estimado marcado como tal.
6. La compostera registra recepción, peso real y aceptación/rechazo parcial.
7. La capacidad se ajusta y el material aceptado se incorpora a un lote.
8. Los indicadores cuentan una sola vez los kilos aceptados; distinguir los retirados de los efectivamente procesados.

### Fuera del circuito de orgánicos

Un vecino fotografía una silla en una esquina y publica ubicación aproximada, fecha y estado observado. Otra persona puede indicar que ya no está disponible. No hay garantía de propiedad, condición, higiene ni permanencia. Está prohibida la publicación de objetos con sustancias peligrosas, datos personales visibles o materiales de origen dudoso.

## 3. MVP y exclusiones

### MVP operativo (semanas 1–12)

- **Foco piloto CABA (Fase 2C):** priorizar el circuito de **orgánicos separados en origen** extremo a extremo; los circuitos de reciclables secos (`dry`) y objetos (`reuse`) quedan preparados en catálogo y esquema, y su UI/operación completa se habilita tras validar el circuito orgánico.
- PWA responsive mobile-first con inicio de sesión y perfiles (manifest e iconos locales, pantalla offline clara; diferir borradores offline en Service Worker a post-piloto).
- Organizaciones verificables, invitaciones y membresías por rol, más roles de plataforma (`moderator`, `admin`) separados.
- Publicaciones con categorías, fotos saneadas, tiempo de disponibilidad y ubicación pública derivada.
- Mapa y listado accesible, búsqueda por distancia aproximada y filtros.
- Registro de composteras con capacidad, reglas de recepción y zonas de cobertura de cooperativas (en MVP mediante selección de barrios/comunas oficiales de CABA o carga GeoJSON validada como `MultiPolygon`, sin editor GIS libre).
- Matching básico de orgánicos por material, capacidad, distancia aproximada y horario.
- Reserva, retiro (con flujo móvil simplificado de campo para recuperadores), recepción y cancelación con historial.
- Reporte de incidentes y panel de moderación.
- Notificación interna (escrita en la misma transacción DB); correo transaccional opcional mediante proveedor configurable y outbox.
- Métricas básicas de kilos retirados, aceptados y rechazados.

### Post-MVP

- Programación recurrente, rutas y asignación de equipos.
- Lotes, maduración, distribución y trazabilidad completa de compost.
- Web push cuando esté soportado por navegador/dispositivo.
- IA asistida para sugerencias de clasificación y detección de duplicados.
- Integraciones institucionales, exportaciones y facturación.

**No:** aplicación nativa independiente al inicio, pagos, tokenización, marketplace comercial, sensores IoT ni blockchain. No construir un optimizador complejo antes de validar la operación real.

## 4. Arquitectura

```mermaid
flowchart TD
  U[Vecinos y comercios] --> W[Next.js PWA]
  C[Cooperativas y recuperadores] --> W
  H[Composteras y huertas] --> W
  M[Moderadores] --> W
  W --> API[Route Handlers /api/v1]
  W --> AUTH[Supabase Auth]
  API --> DB[(PostgreSQL + PostGIS + RLS)]
  API --> ST[Supabase Storage privado]
  API --> RPC[RPC transaccional]
  RPC --> DB
  DB --> OUT[Outbox y auditoría]
  JOB[Cron protegido / worker] --> OUT
  JOB --> NOT[Notificaciones]
  W --> MAP[MapLibre + proveedor de mapas]
  API --> AI[IA opcional posterior]
```

| Capa | Elección |
|---|---|
| UI | Next.js App Router, React, TypeScript estricto, Tailwind CSS, componentes accesibles. |
| PWA | Manifest, iconos y pantalla offline clara; sin cachear sesiones ni API privadas. Diferir borradores offline en Service Worker a post-piloto para evitar conflictos de caché con App Router. |
| Backend | Route Handlers versionados; servicios de dominio; validación con Zod. |
| Persistencia | Supabase PostgreSQL, extensión PostGIS, migraciones SQL versionadas y tipos generados. |
| Identidad | Supabase Auth con integración SSR, sesión segura y autorización por RLS. |
| Geodatos | MapLibre GL JS, tiles y geocodificación de proveedor autorizado/configurable; atribución y límites de uso. No depender de servidores comunitarios gratuitos para producción. |
| Imágenes | Supabase Storage privado, límites y validación real del archivo, eliminación de EXIF y URLs firmadas de corta duración. |
| Tareas | Notificaciones in-app en la misma transacción DB; vencimientos evaluados también de forma *lazy* en lectura/transacción; outbox persistente y ejecución periódica autenticada (scheduler compatible con plan contratado o `pg_cron`) para correo/barridos, con reintentos con backoff, idempotencia y lotes pequeños. |
| Rate limiting | Persistente en PostgreSQL (tabla/RPC liviana) para MVP; migrable a Upstash Redis si la carga medida lo justifica. |
| Hosting | Vercel para Next.js; proyectos/entornos separados para producción y desarrollo. |
| Test | Vitest, pruebas SQL/RLS y Playwright; CI con GitHub Actions. |
| Observabilidad | Logs estructurados con request IDs, errores agregados, alertas y métricas sin PII. |

### Decisiones de implementación

- Monolito modular primero. Evitar microservicios hasta tener cuellos de botella medidos.
- API con contrato OpenAPI; operaciones de escritura desde servidor y RPC transaccionales.
- RLS aplica también a consultas directas; nunca confiar en role, org_id ni user_id enviados por cliente.
- No enviar claves administrativas al navegador. Usar cliente autenticado para operaciones normales; service role solo en tareas internas acotadas.
- Fechas en UTC en DB, render en America/Argentina/Buenos_Aires. Pesos en kg, distancias en metros.
- Elegir y fijar versiones compatibles al iniciar; guardar lockfile y documentar versiones reales. Validar límites y precios vigentes de Vercel/Supabase antes de contratar servicios.
- Proveedor de mapas, correo y almacenamiento detrás de interfaces donde su sustitución sea razonable.

### Estructura del repositorio

```text
recircular/
  src/
    app/
      (public)/
      (auth)/
      (dashboard)/
      api/v1/
    components/
    features/
      auth/
      organizations/
      listings/
      map/
      matching/
      pickups/
      compost/
      moderation/
      notifications/
    lib/
      supabase/
      geo/
      validation/
      permissions/
      observability/
    server/
      services/
      repositories/
      jobs/
    types/
  supabase/
    migrations/
    seed.sql
    tests/
  tests/
    e2e/
    integration/
  docs/
    ROADMAP.md
    PROGRESS.md
    ARCHITECTURE.md
    API.md
    openapi.yaml
    SECURITY.md
    OPERATIONS.md
    PILOT.md
    adr/
  public/
  .github/workflows/
  .env.example
  AGENTS.md
  README.md
```

## 5. Modelo de datos

Usar UUID para PK, timestamptz para tiempos y numeric(12,3) para kg. Todas las entidades operativas tienen created_at; las mutables también updated_at. Declarar FK, índices, NOT NULL, checks y políticas RLS en migraciones. Las tablas se agrupan en schemas expuestos/no expuestos de acuerdo con permisos: nunca exponer datos precisos mediante una vista pública insegura.

| Tabla | Campos principales / restricciones |
|---|---|
| profiles | id (FK auth.users), display_name, status; email no público; preferencias separadas. |
| platform_roles | user_id (FK auth.users), role (moderator, admin), granted_by, created_at; UNIQUE(user_id, role); no editable por el propio usuario ni derivado de `user_metadata`. |
| organizations | id, name, type (cooperative, business, condo, compost_operator, community), verification_status, contact_public. |
| organization_members | organization_id, user_id, role (owner, dispatcher, collector, operator, member), status; UNIQUE(org,user). |
| organization_invitations | id, organization_id, email, role, token_hash UNIQUE, status (pending, accepted, revoked, expired), invited_by, expires_at. |
| organization_areas | org_id, coverage geography(MultiPolygon,4326), active; índice GiST; polígonos válidos. |
| materials | id, code UNIQUE, stream (organic,dry,reuse), label, risk_level, enabled. |
| listings | id, author_id, org_id nullable, material_id, title, description, estimated_kg nullable (NOT NULL y > 0 para stream `organic`), units nullable, source_type, status, public_location geography(Point,4326), available_from/to, expires_at. |
| listing_private_locations | listing_id PK, precise_location geography(Point,4326), address, pickup_notes; acceso estrictamente limitado. |
| listing_photos | id, listing_id, object_key UNIQUE, mime, bytes, moderation_status. |
| compost_sites | id, org_id, name, verification_status, public_location, active, restrictions, timezone. |
| compost_site_private_locations | site_id PK, exact_location, access_instructions. |
| site_material_rules | site_id, material_id, accepted, max_kg_per_delivery, instructions; UNIQUE(site,material). |
| site_capacity_slots | id, site_id, start_at, end_at, max_kg, reserved_kg, accepted_kg; CHECK valores no negativos y `reserved_kg + accepted_kg <= max_kg`. Restricción `EXCLUDE USING gist` (con `btree_gist`) sobre `(site_id, tstzrange(start_at, end_at))` para impedir solapamientos. |
| pickup_requests | id, listing_id, requesting_org_id, site_id nullable (obligatorio para `organic`), slot_id nullable (obligatorio para `organic`), requested_kg nullable (obligatorio y > 0 para `organic`), reserved_kg nullable, status, expires_at. |
| pickups | id, request_id UNIQUE, assigned_org_id, assigned_user_id nullable, reserved_kg nullable, scheduled_from/to, status, collected_kg, measurement_method, collected_at. |
| receptions | id, pickup_id UNIQUE, site_id, received_kg, accepted_kg, rejected_kg, reason, measured_at, operator_id; CHECK accepted+rejected=received. |
| idempotency_records | actor_id, operation, key, payload_hash, result_ref, response_code, expires_at; UNIQUE(actor_id,operation,key); retención definida y acceso restringido. |
| events | id, entity_type, entity_id, actor_id nullable, event_type, old_status, new_status, idempotency_key, metadata mínima, created_at; append-only. |
| notifications | id, user_id, type, entity_ref, read_at, created_at. |
| outbox | id, topic, payload mínimo, dedupe_key UNIQUE, status, attempts, next_attempt_at, locked_until. |
| abuse_reports | id, reporter_id, listing_id, category, details, status, reviewed_by nullable. |
| recurring_pickups | id, org_id, template, timezone, schedule, active, next_run_at; fase 3. |
| routes | id, cooperative_id, date, status, assigned_user_id; fase 3. |
| route_stops | route_id, pickup_id, position, arrival_window; UNIQUE(route_id,position); fase 3. |
| compost_batches | id, site_id, reference, status, started_at, ready_at, output_kg; fase 4. |
| compost_batch_inputs | batch_id, reception_id, allocated_kg; controlar suma por recepción y origen; fase 4. |
| compost_measurements | id, batch_id, measured_at, temperature_c nullable, moisture_pct nullable, observations, operator_id; fase 4. |
| compost_distributions | id, batch_id, destination, quantity_kg, delivered_at; no superar producción disponible; fase 4. |

### Reglas de catálogo

- Orgánicos iniciales: restos vegetales, borra de café, yerba, hojas secas y otros materiales únicamente según reglas del sitio.
- Carne, pescado, lácteos, aceites, residuos sanitarios, excrementos, químicos y materiales mezclados: excluidos del MVP, sin habilitación automática.
- Secos: seleccionar materiales aceptados, con instrucciones de limpieza y separación.
- Objetos: reporte con vencimiento corto; sin garantizar su retiro ni aptitud para reutilización.

### Geodatos

- Coordenadas WGS84 (SRID 4326) en orden lon/lat al crear el punto.
- Índices GiST sobre ubicaciones públicas, ubicaciones privadas cuando se consulten por servicio autorizado y áreas.
- Buscar en endpoints públicos **estrictamente sobre `public_location`** (centroide de grilla determinista) con `ST_DWithin(public_location, point, radius_m)` y ordenar por `ST_Distance(public_location, point)`, con paginación estable; jamás filtrar ni ordenar sobre `precise_location` en consultas públicas para impedir triangulación por radio.
- Área de cobertura con predicados espaciales; probar bordes del polígono.
- Derivar ubicación pública aproximada mediante grilla de tamaño configurable (p. ej. 500 m) y minimizar resultados en zonas de baja densidad; nunca enviar coordenadas precisas ni dirección al navegador público. Distancias públicas aproximadas.
- Matching fino se ejecuta del lado servidor bajo autorización. No revelar distancias precisas que permitan triangular un domicilio.
- Validar coordenadas, geometrías, radio máximo (p. ej. 10 km para búsqueda inicial) y límites de resultados.

## 6. Máquinas de estados y concurrencia

| Entidad | Estados permitidos |
|---|---|
| Listing | draft → published → reserved → closed; published/reserved → cancelled o expired; reserved → published al liberar reserva; moderación puede ocultar. |
| Request | pending → accepted o rejected/expired/cancelled; accepted → fulfilled/cancelled según avance real. |
| Pickup | scheduled → assigned → collected → delivered; scheduled/assigned → cancelled; collected → exception si no se puede entregar (requiere resolución auditada). |
| Reception | registro final: accepted / partial / rejected, derivado de pesos; correcciones auditadas, no sobrescribir sin registro. |
| Compost batch | planned → active → curing → ready → distributed/closed; exception cuando corresponda. |

En MVP, una publicación orgánica admite una reserva activa exclusiva; no dividir el material entre múltiples retiros. Una recepción parcial es una evaluación del material ya entregado, no habilita nuevas reservas automáticamente.

**Flujo por circuito y coordinación trilateral (MVP):**
- **Orgánicos (`organic`):** requiere generador, cooperativa verificada y sitio receptor verificado. Una cooperativa verificada con cobertura válida crea `pickup_request` especificando `listing_id`, `site_id`, `slot_id` y `requested_kg` (igual a `estimated_kg` en MVP); el **operador del sitio receptor** ejecuta `accept` para confirmar recepción/cupo y crear el `pickup` atómicamente (si una organización verificada actúa a la vez como cooperativa y operador del sitio, puede confirmar su propio slot bajo las mismas validaciones). Luego el coordinador asigna un recuperador activo, que opera mediante acciones móviles simplificadas de campo (1–2 toques).
- **Reciclables secos (`dry`):** habilitación posterior al piloto orgánico; admite `pickup_request` sin `site_id`/`slot_id` de compostera.
- **Objetos (`reuse`):** reporte público con vencimiento corto y cambio de disponibilidad mediante reporte; no crea `pickup_request` ni `pickup`.

**Transacción de aceptación:** bloquear publicación y slot, validar estado, vigencia, membresía, verificación de cooperativa y sitio, regla de material, ventana y capacidad. Persistir `reserved_kg` en la reserva/retiro, incrementar `site_capacity_slots.reserved_kg` y crear retiro en una sola transacción. Índice único parcial para la reserva activa más restricciones de DB/RPC. Nunca manejar esta lógica como múltiples escrituras independientes desde el navegador.

**Liberación:** cancelar o vencer antes de recolección libera exactamente `reserved_kg` una sola vez; la publicación vuelve a `published` **solo si aún está vigente** (`available_to` y `expires_at` > `now()`), pasando a `expired` en caso contrario. La recepción final resta `reserved_kg` original y suma `accepted_kg` en `site_capacity_slots.accepted_kg` (el material rechazado queda registrado en `receptions.rejected_kg` sin consumir cupo operativo). Si el peso real excede capacidad, registrar incidente y cantidad real sin falsearla; aceptar solo lo autorizado dentro del cupo y coordinar destino seguro del remanente. Reconciliar mediante transacción.

**Idempotencia:** mutaciones críticas requieren Idempotency-Key, con alcance actor + operación, hash de payload y resultado; misma clave y mismo payload devuelve el resultado, payload distinto devuelve 409. Reintentos de tareas y notificaciones no duplican efectos. Eventos, estado y outbox se escriben dentro de la misma transacción.

## 7. API v1

Contrato JSON; Zod; autenticación mediante sesión o bearer válido según cliente; comprobar CSRF/origen en escrituras con sesión por cookie. Respuestas de listas paginadas con cursor, límite por defecto 20 y máximo 100. Formato de error: { error: { code, message, requestId } }. No exponer error SQL ni PII.

Códigos: 200 lectura/acción, 201 creación, 204 borrado lógico cuando aplique, 400 inválido, 401 no autenticado, 403 no autorizado, 404 inexistente/no visible, 409 conflicto, 422 regla de dominio, 429 rate limit.

| Método | Endpoint | Acceso / función |
|---|---|---|
| GET | /api/v1/materials | Catálogo habilitado. |
| GET/PATCH | /api/v1/me | Perfil propio y preferencias. |
| POST | /api/v1/organizations | Solicitar organización sin privilegios automáticos. |
| GET/PATCH | /api/v1/organizations/:id | Público sanitizado / owner autorizado. |
| POST | /api/v1/organizations/:id/members | Invitación, no autoasignación. |
| PATCH | /api/v1/organizations/:id/members/:userId | Gestión de rol autorizada. |
| PUT | /api/v1/organizations/:id/coverage | Zona de cooperativa; operador habilitado. |
| GET | /api/v1/listings?lat=&lon=&radiusM=&stream=&material=&cursor= | Mapa/lista pública sanitizada. |
| POST | /api/v1/listings | Crear borrador propio o de organización autorizada. |
| GET/PATCH | /api/v1/listings/:id | Detalle sanitizado / autor con límites de estado. |
| POST | /api/v1/listings/:id/photos | Iniciar carga privada con límites. |
| POST | /api/v1/listings/:id/photos/:photoId/complete | Validar archivo, sanitizar y marcar listo. |
| POST | /api/v1/listings/:id/publish | Validar reglas de publicación. |
| POST | /api/v1/listings/:id/cancel | Cancelación con restricciones. |
| POST | /api/v1/listings/:id/report | Abuso, ubicación inválida o ya retirado. |
| GET/POST | /api/v1/compost-sites | Directorio público / alta por operador. |
| GET/PATCH | /api/v1/compost-sites/:id | Detalle público / edición del operador. |
| PUT | /api/v1/compost-sites/:id/material-rules | Reglas de recepción. |
| GET/POST | /api/v1/compost-sites/:id/capacity-slots | Capacidad disponible / alta de ventana. |
| PATCH | /api/v1/compost-sites/:id/capacity-slots/:slotId | Ajustar capacidad sin violar reservas. |
| GET | /api/v1/listings/:id/matches | Sitios compatibles; autor/actor autorizado. |
| GET/POST | /api/v1/pickup-requests | Solicitudes visibles / crear solicitud. |
| POST | /api/v1/pickup-requests/:id/accept | Aceptar mediante RPC transaccional con destinos y roles válidos. |
| POST | /api/v1/pickup-requests/:id/reject | Rechazar con motivo. |
| POST | /api/v1/pickup-requests/:id/cancel | Cancelar según estado y rol. |
| GET | /api/v1/pickups | Retiros propios/de organización. |
| GET | /api/v1/pickups/:id | Detalle autorizado. |
| GET | /api/v1/pickups/:id/meeting-point | Punto preciso solo para intervinientes durante el retiro autorizado. |
| POST | /api/v1/pickups/:id/assign | Coordinador asigna miembro activo y habilitado. |
| POST | /api/v1/pickups/:id/collect | Recuperador asignado registra peso y método. |
| POST | /api/v1/pickups/:id/receive | Operador del sitio registra recepción y aceptación. |
| POST | /api/v1/pickups/:id/exception | Incidente con resolución auditada. |
| POST | /api/v1/pickups/:id/cancel | Permitido solo antes de retiro; libera reserva. |
| GET | /api/v1/notifications | Notificaciones propias. |
| POST | /api/v1/notifications/:id/read | Marcar propia como leída. |
| GET | /api/v1/impact | Métricas agregadas con rango y ámbito autorizado. |
| GET | /api/v1/admin/reports | Moderación autorizada. |
| POST | /api/v1/admin/reports/:id/resolve | Revisar/ocultar/resolver con auditoría. |
| POST | /api/v1/admin/organizations/:id/verify | Verificación administrativa auditada. |
| POST | /api/v1/jobs/dispatch | Interno: validación de secreto/identidad del scheduler; procesar vencimientos y outbox. |
| GET/POST | /api/v1/recurring-pickups | Fase 3: recurrencias. |
| GET/POST | /api/v1/routes | Fase 3: recorridos. |
| GET/POST | /api/v1/compost-batches | Fase 4: lotes. |
| POST | /api/v1/compost-batches/:id/inputs | Fase 4: asignar material recibido. |
| POST | /api/v1/compost-batches/:id/measurements | Fase 4: mediciones. |
| POST | /api/v1/compost-batches/:id/transition | Fase 4: cambiar estado permitido. |
| POST | /api/v1/compost-batches/:id/distributions | Fase 4: distribución. |

### Ejemplo conceptual de publicación

```json
{
  "materialCode": "coffee_grounds",
  "title": "Borra de café separada en origen",
  "estimatedKg": 8.0,
  "sourceType": "source_separated",
  "availableFrom": "2027-02-01T12:00:00Z",
  "availableTo": "2027-02-01T18:00:00Z",
  "location": {"lat": -34.63, "lon": -58.46},
  "pickupNotes": "Coordinar entrega con el comercio."
}
```

Ejemplo ficticio. La respuesta pública contiene una ubicación derivada, no el campo location original ni pickupNotes privados. La API usa DTOs separados de los registros SQL.

## 8. Matching y operación

### Algoritmo MVP

1. Filtrar publicación vigente y de orgánicos admitidos.
2. Filtrar sitios verificados que aceptan el material y tienen ventana compatible y capacidad restante.
3. Filtrar cooperativas verificadas y voluntariamente habilitadas para ese circuito, con cobertura válida.
4. Ordenar candidatos por distancia aproximada, disponibilidad y margen de capacidad; pesos configurables y explicables.
5. Proponer alternativas; no reservar por mostrar resultados.
6. Generador/cooperativa y operador confirman según protocolo del piloto.
7. Validar nuevamente mediante transacción cuando se reserva. No asignar automáticamente a una persona sin su disponibilidad y las reglas de la cooperativa.

No confundir duración de trayecto con distancia lineal. La fase de rutas incorporará un proveedor de routing evaluado y restricciones de carga, horario, descanso y condiciones acordadas con trabajadores.

### Métricas sin doble conteo

| KPI | Definición |
|---|---|
| kg publicados | Suma estimada, distinguir de peso medido. |
| kg retirados | Peso de retiros registrados; una vez por pickup. |
| kg aceptados | Suma de recepciones aceptadas; una vez por recepción. |
| kg rechazados | Suma de recepción rechazada. |
| tasa de retiro | Publicaciones elegibles completadas / publicaciones elegibles con ventana vencida o cerradas en cohorte. |
| tasa de contaminación/rechazo | kg rechazados / kg recibidos; motivo desglosado. |
| kg compost producido | Peso de salida medido de lotes listos; no equipararlo con kg de entrada. |
| costo por kg aceptado | Costos operativos imputados / kg aceptados. |
| remuneración | Servicios y pagos acordados por cooperativa, con permisos restringidos. |

No estimar CO₂ evitado hasta contar con metodología publicada, alcance y factores verificables. Mostrar denominadores, período y distinguir cero de falta de datos.

## 9. Seguridad, privacidad y operación

- Matriz RLS por rol, organización y pertenencia; pruebas negativas cruzadas con múltiples organizaciones y usuarios anónimos.
- RLS activa en cada tabla expuesta, grants mínimos, vistas con permisos seguros. Funciones privilegiadas con search_path fijo, referencias calificadas, EXECUTE revocado por defecto y comprobaciones explícitas de identidad.
- Validar archivos por tipo detectado, tamaño y dimensiones; remover EXIF, moderar imágenes que expongan personas, matrículas o direcciones. No publicar originales.
- URLs de carga/lectura privadas, limitadas a objeto y vencimiento; restricciones en bucket y limpieza de huérfanos. No registrar URLs firmadas en logs.
- Rate limiting persistente para mutaciones/búsqueda; anti-spam, duplicados, protección CSRF, headers y CSP compatibles con mapas.
- Consentimiento informado, exportación/borrado de datos, política de retención y mecanismo para reclamos. Conservar auditoría mínima durante el plazo justificado; anonimizar o eliminar datos personales según corresponda.
- Claves separadas por entorno. Usar .env.example sin valores reales; nunca versionar .env.local, tokens ni Service Role.
- Backups y restauración ensayada, plan de rollback por migraciones y despliegues; nunca ejecutar migraciones destructivas sin aprobación, copia y procedimiento.
- Validación operativa previa: reglas locales aplicables de residuos, transporte, habilitación de instalaciones, protección de datos, seguridad laboral, consentimiento y responsabilidad. Consultar especialistas y autoridades competentes; este documento no es un dictamen legal.
- Checklist sanitario acordado por operadores: recepción solo de materiales admitidos, recipientes y condiciones de almacenamiento definidos, retiro oportuno, protocolo para contaminación, derrames, olores e incidentes; capacitación y protección conforme a tarea.
- Separar entornos: local Supabase o proyecto remoto exclusivo, staging y producción. Si el equipo no usa Docker, disponer de una ruta alternativa con proyecto Supabase de desarrollo aislado y pruebas SQL supervisadas; Supabase CLI local suele requerir un runtime de contenedores.

## 10. Roadmap y puertas de salida

| Fase | Semanas | Objetivo | Entregable / puerta de salida |
|---|---:|---|---|
| 0 | 1–2 | Validación comunitaria | Acuerdo de alcance, circuito piloto, materiales y capacidad real confirmados. |
| 1 | 3–5 | Fundaciones | Proyecto desplegado en preview, esquema, RLS, cuentas y organizaciones. |
| 2A | 6–8 | Publicación y matching | Mapa/lista sanitizados, fotos, sitios, cobertura y matching probado. |
| 2B | 9–10 | Operación MVP | Reserva, retiro, recepción, alertas y moderación E2E. |
| 2C | 11–12 | Piloto controlado | Operación real autorizada, soporte y revisión de métricas. |
| 3 | 13–16 | Cooperativas y logística | Recurrencias, equipos, rutas y panel operativo. |
| 4 | 17–19 | Compostaje completo | Lotes, entradas, mediciones y distribución. |
| 5 | 20–22 | IA y optimización | Asistencia supervisada, evaluación y optimización de recorridos. |
| 6 | 23–24 | Producto y expansión | Costos reales, convenios, disponibilidad y decisión de escala. |

Las fases 2C y posteriores dependen de acuerdos reales, no del mero desarrollo de software.

### Criterios de aceptación verificables

| ID | Criterio |
|---|---|
| AC-01 | Usuario inicia/cierra sesión y no accede a datos privados de otros usuarios. |
| AC-02 | Organización no verificada no puede aceptar un retiro operativo de orgánicos ni recibirlo como sitio habilitado. |
| AC-03 | Un vecino publica material permitido con ventana y ubicación; orgánicos mezclados o no admitidos se rechazan o envían a revisión. |
| AC-04 | Consulta pública jamás devuelve dirección, EXIF, coordenada original ni notas privadas. |
| AC-05 | Búsqueda por radio y cobertura devuelve casos esperados, incluidos bordes; filtros y paginación funcionan. |
| AC-06 | Foto falsa por extensión, sobredimensionada o de otro usuario es rechazada; objeto listo no contiene EXIF. |
| AC-07 | Sitio sin cupo, fuera de cobertura o material incompatible no aparece como match elegible. |
| AC-08 | Con dos solicitudes concurrentes para una publicación, solo una reserva activa se confirma. |
| AC-09 | Dos publicaciones reservando el mismo cupo simultáneamente no exceden capacidad. |
| AC-10 | Repetir mutación con igual clave no duplica retiro/evento; misma clave con payload distinto da 409. |
| AC-11 | Cancelación o vencimiento libera reserva una sola vez; después de retiro requiere resolución de excepción. |
| AC-12 | Solo recuperador asignado registra retiro; solo operador autorizado registra recepción. |
| AC-13 | Recepción parcial registra aceptado y rechazado; datos coherentes y diferencias con peso estimado visibles. |
| AC-14 | Dashboard cuenta kg aceptados una vez y no confunde estimados con medidos. |
| AC-15 | Notificaciones se entregan eventualmente sin duplicación lógica; fallo externo no rompe la transacción. |
| AC-16 | Moderación oculta publicación; auditoría registra actor, acción y motivo. |
| AC-17 | PWA usable a 360 px y con teclado; lista alternativa al mapa; estados offline claros. |
| AC-18 | Pruebas negativas RLS y Storage pasan incluso si se llaman APIs de Supabase directamente. |
| AC-19 | Build, lint, typecheck, unit/integration/E2E y migraciones reproducibles en CI con entornos aislados. |
| AC-20 | Lote no consume más kg de los aceptados; distribución no excede salida medida. (Fase 4) |
| AC-21 | Generación recurrente no duplica publicaciones al reintentar; rutas respetan ventanas. (Fase 3) |
| AC-22 | Propuesta IA no cambia categoría automáticamente ni autoriza material; revisión humana y opción manual. (Fase 5) |

### Definition of Done

- Código conforme a arquitectura, sin secretos ni datos personales reales en tests.
- Migración reproducible y reversión/mitigación documentada; tipos actualizados.
- Pruebas positivas y negativas de permisos, concurrencia y validaciones cuando apliquen.
- Build sin errores, documentación y criterios de aceptación trazables.
- Registrar en docs/PROGRESS.md qué se realizó, qué se verificó, qué no se pudo verificar y siguientes pasos.
- Revisar cambios antes de integrar. Ningún agente debe declarar que una funcionalidad funciona si no ejecutó su prueba correspondiente.

## 11. Prueba piloto CABA

Comenzar con un área pequeña, por ejemplo Flores o Caballito, **a confirmar con las organizaciones participantes**.

### Antes de operar

- Entrevistar al menos a comercios, vecinos, composteras y cooperativas; validar incentivos y disponibilidad.
- Acordar quién es responsable de clasificación, retiros, almacenamiento, recepción y destino de rechazados.
- Verificar capacidad, tipo de material y frecuencia real; documentar autorización y cobertura con operadores.
- Definir valor/remuneración del servicio, cargas y horarios con recuperadores. No asumir voluntariado permanente.
- Crear procedimiento de incidentes, contacto operativo, capacitación, consentimiento y criterios de suspensión.
- Ejecutar simulacro con datos ficticios antes de publicar la convocatoria.

### Metas propuestas (no previsiones)

| Métrica | Meta orientativa al final del piloto |
|---|---:|
| Comercios activos | 10–20 |
| Cocinas/hogares activos | 50–100 |
| Cooperativas vinculadas | 1–2 |
| Sitios receptores autorizados | 2–5 |
| Orgánicos aceptados | 250–500 kg/mes, solo si hay capacidad |
| Tasa de retiro | ≥70% |
| Rechazos | Medir línea base; acordar objetivo con operadores |
| Incidentes graves | 0; suspender si no puede operar con seguridad |

Realizar revisión semanal de capacidad y calidad. Priorizar calidad sobre cantidad. Registrar costo por kg y continuidad de participación antes de expandir.

### Sostenibilidad

Validar suscripción B2B (comercios/consorcios), coordinación logística, servicio de reportes agregados y licencias municipales. Vecinos y recuperadores acceden sin tarifa obligatoria por utilizar la plataforma. No vender datos personales. Los precios y márgenes se diseñarán con costos reales, disposición a pagar y condiciones de trabajo justas.

## 12. Entornos, pipeline y configuración

Variables de ejemplo (nombres propuestos; confirmar contra SDK y configuración reales):

```dotenv
NEXT_PUBLIC_APP_URL=
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
SUPABASE_SERVICE_ROLE_KEY=
NEXT_PUBLIC_MAP_STYLE_URL=
MAP_GEOCODER_SERVER_KEY=
CRON_SECRET=
EMAIL_PROVIDER_API_KEY=
EMAIL_FROM=
```

Usar la clave pública que corresponda al proyecto Supabase y SDK elegido; nunca sustituirla por una clave privilegiada. NEXT_PUBLIC solo para valores aptos para exposición. Usar adaptadores de prueba para correo, mapas y cron.

Pipeline: instalar con lockfile → lint → typecheck → unit → migraciones en DB de test → SQL/RLS/integration → build → E2E → preview. Antes de producción, migraciones compatibles con despliegue anterior, smoke tests, rollback documentado, monitoreo y aprobación humana. Verificar límites de ejecución, frecuencia de cron, conexiones de DB y costos del plan contratado.

Scripts propuestos a implementar en package.json (no existen todavía):

```text
npm run dev
npm run lint
npm run typecheck
npm run test
npm run test:integration
npm run test:e2e
npm run build
npm run db:types
```

---

# 13. Prompts secuenciales para Codex / Claude Code

## Instrucciones de uso

Guardar este archivo en docs/ROADMAP.md dentro del repositorio. Ejecutar P00 y luego P01, P02... **de a uno**, revisando el diff y la puerta de salida antes de continuar. Cada prompt asume que el agente puede leer este documento. No pegar credenciales en el chat ni en código. Si un entorno externo no está configurado, implementar adaptadores y pruebas locales; distinguir explícitamente lo pendiente.

## P00 — Inicialización y reglas del agente

```text
Actuá como tech lead de ReCircular. Leé docs/ROADMAP.md completo (si está en raíz, usá ROADMAP.md). Inspeccioná el repositorio antes de modificarlo. Si ya hay código, conservá el trabajo útil y documentá diferencias; no reinicialices ni borres archivos sin permiso.

Creá o actualizá AGENTS.md con reglas: Next.js App Router, TypeScript estricto, Supabase/PostGIS, migraciones y RLS obligatorios, privacidad de domicilios, prioridad a orgánicos separados en origen, cooperativas verificadas, mutaciones críticas transaccionales e idempotentes, sin secretos, tests negativos, sin cambios destructivos no aprobados. Creá docs/PROGRESS.md con fases y AC-01 a AC-22; docs/ARCHITECTURE.md y docs/adr/0001-stack.md. Documentá decisiones, comandos, dependencias y límites de alcance. Prepará README con modelo de ejecución y alternativa de desarrollo con Supabase remoto aislado si no se usa Docker.

Entregá: inventario inicial, archivos creados, lista de riesgos/bloqueos y plan incremental. No implementes módulos funcionales todavía. No inventes resultados de pruebas.
```

## P01 — Scaffold y CI

```text
Implementá Fase 1 (fundaciones UI). Leé ROADMAP, AGENTS y PROGRESS; verificá P00. Inicializá Next.js App Router + TypeScript strict + Tailwind con versiones compatibles fijadas y lockfile. Configurá ESLint, Vitest, Playwright y estructura modular del roadmap. Creá layout accesible y responsive con navegación Inicio, Mapa, Publicar, Mis retiros y Perfil. Identidad visual original enfocada en compostaje; sin datos ficticios presentados como reales. Implementá manifest e iconos locales y fallback offline claro (sin caché agresiva ni borradores offline complejos en Service Worker durante el MVP).

Creá .env.example sin credenciales y validación de entorno server/client. Configurá GitHub Actions con instalación reproducible, lint, typecheck, test y build. Implementá /api/healthz sin exponer secretos ni detalles internos. Añadí scripts npm documentados. No configurar producción ni conectar cuentas sin autorización.
Aceptación: build/lint/typecheck/test pasan en entorno disponible; vista móvil 360 px y navegación con teclado probadas. Actualizá PROGRESS (AC-17/19 solo según evidencia) y documentá cómo levantar local.
```

## P02 — PostgreSQL, PostGIS y RLS

```text
Implementá el esquema MVP de sección 5 en supabase/migrations SQL versionadas; habilitá PostGIS y btree_gist. Definí constraints, índices GiST, FK, tipos y catálogo inicial de materiales; separá ubicación pública y privada. Incluí `platform_roles`, `organization_invitations`, tablas de capacidad (`reserved_kg`, `accepted_kg`, exclusión anti-solapamiento), solicitudes, retiros (`reserved_kg`), recepciones, idempotencia, eventos, notificaciones, outbox y moderación. No implementes tablas post-MVP antes de su fase salvo justificación documentada.

Diseñá permisos RLS para anónimo, usuario, cooperativa, operador y moderador. No confiar en metadata editable del usuario; membresías activas y verificación deben venir de DB. Revisá grants, vistas, funciones privilegiadas, ownership y search_path. Creá seed exclusivamente ficticio y tests SQL con dos organizaciones, múltiples roles, sesiones anónimas y ataques de lectura/escritura cruzada. Generá tipos de DB mediante el procedimiento documentado.
Aceptación: migración desde cero, RLS comprobada, constraints invalidan estados imposibles, geodatos válidos, acceso directo no revela dirección (AC-04, AC-18, AC-19). Si no hay DB accesible, no marques tests como aprobados: documentá comando y bloqueo.
```

## P03 — Auth, perfiles y organizaciones

```text
Implementá Supabase Auth integrado a Next.js SSR con sesión segura. Flujo de registro/login/logout, callback, recuperación y perfil. Separá navegación por permisos de la autorización real en servidor y RLS. Implementá creación de organizaciones pendientes, invitaciones, membresías, roles, verificación auditada y administración básica. Prohibí autoasignación de rol privilegiado y autoverificación. Añadí la API /me, /organizations y /admin/organizations según contrato; DTOs y Zod.

Implementá tests de usuario anónimo, miembro de otra org, propietario, coordinador, operador y moderador. Verificá CSRF/origen para cookie y errores seguros.
Aceptación AC-01, AC-02 (gate de verificación disponible), AC-18. Documentá setup del proveedor Auth sin credenciales. No configures emails externos reales sin autorización.
```

## P04 — Publicaciones, fotos y privacidad

```text
Implementá catálogo y flujo de publicación: borrador → publicado, con selección de orgánicos, reciclables u objetos; orgánicos solo separados en origen y permitidos, peso estimado, disponibilidad, origen, notas privadas. Publicación de objetos en vía pública con vencimiento y advertencias específicas. Aplicá expiraciones y validaciones. Implementá endpoints /materials, /listings y fotos.

Usá Supabase Storage privado con autorización por objeto, límites, detección real de tipo, re-codificación respetando orientación EXIF antes de eliminar metadatos y borrado del archivo crudo antes de servir cualquier versión visible. Si el saneamiento no se puede ejecutar, dejar foto pendiente sin exposición pública. Derivá ubicación pública aproximada en servidor, guardá dirección/punto exacto en tabla restringida. Evitá devolverlos en DTOs, imágenes, logs o caché. Implementá reportes de abuso y status. Documentá privacidad.

Tests: orgánico no admitido, ventanas inválidas, foto manipulada, upload ajeno, imagen con EXIF, expiración, autor vs tercero y respuesta sanitizada.
Aceptación AC-03, AC-04, AC-06. Actualizá OpenAPI, README y PROGRESS.
```

## P05 — Mapa y búsqueda espacial

```text
Implementá /mapa y alternativa accesible de lista. MapLibre, estilo/proveedor configurable y atribución visible. Búsqueda PostGIS ST_DWithin en geography; radios en m, paginación estable, filtros por corriente/material y vigencia. Validá lat/lon, límites y tamaño de consulta. Marcadores agrupados, permisos de ubicación opcionales y selección manual; nunca bloquear sin GPS. Mostrá ubicación y distancia aproximadas; no expongas dirección particular ni inferencias de distancias exactas en endpoint público.

Usá adaptador de geocodificación con fallback de selección manual y fixtures sintéticos para tests; no usar coordenadas reales de domicilios en fixtures. Agregá índices y comprobación del plan de consulta en datos representativos.
Aceptación AC-04, AC-05, AC-17. Probá límites de área/radio, estados de error, móvil y navegación sin mapa. Sin claves administrativas en bundle.
```

## P06 — Composteras, capacidad y red de cooperativas

```text
Implementá entidades y paneles para operadores de compostera y coordinadores de cooperativas. Directorio con nombre, horarios, condiciones de aceptación y ubicación pública apropiada; ubicación precisada solo según autorización. Administrar reglas por material, ventanas de capacidad en kg, límites por entrega y zonas de cobertura mediante selección de barrios/comunas oficiales de CABA o carga GeoJSON validada como `MultiPolygon` (sin editor GIS libre en MVP). Escenario de capacidad: max, reservado, admitido (`accepted_kg`), disponible derivados consistentemente; no reducir max por debajo de compromisos.

Implementá endpoints /compost-sites, /material-rules, /capacity-slots, /organizations/:id/coverage y verificación. Validá organización habilitada, pertenencia y rol, horarios, capacidad y geometrías. Añadí pruebas de aislamiento, límites y modificación concurrente.
Aceptación AC-02, AC-05, AC-07 (reglas de elegibilidad disponibles), AC-18. No registrar organizaciones reales sin acuerdos. Actualizá documentación.
```

## P07 — Motor de matching

```text
Implementá GET /listings/:id/matches con reglas de sección 8. Filtrá material aceptado, publicaciones vigentes, sitio y cooperativa verificados, ventana compatible, capacidad suficiente y cobertura. Separá ranking de elegibilidad; ranking determinista inicial por distancia aproximada, disponibilidad y cupo con criterios explicables. Mostrar motivos como material compatible, cupo disponible y cobertura válida. No confirmar reservas en el GET ni revelar datos privados. Si no hay match, indicar motivo útil sin divulgar información de terceros.

Creá fixtures de distintas composteras, polígonos, horarios y solicitudes. Probá material incompatible, sin capacidad, fuera de cobertura, organización pendiente, publicación vencida, empate de ranking y casos de borde.
Aceptación AC-05, AC-07, AC-04. Actualizá contrato y PROGRESS.
```

## P08 — Reservas, asignaciones y retiros

```text
Implementá flujo /pickup-requests y /pickups. Definí estados y transiciones de sección 6. Agregá RPC transaccional para aceptar: bloqueo consistente de publicación y cupo, revalidación de todos los permisos y elegibilidad, capacidad y única reserva activa. Crear retiro, evento y outbox en la misma transacción. Restricciones de DB y gestión de conflicto 409. Implementá idempotencia por actor/operación/clave, hash de payload y resultado; mismas claves con payload distinto se rechazan.

Incluir cancelar/vencer con liberación única de `reserved_kg` (volviendo la publicación a `published` solo si sigue vigente, o a `expired` si venció), asignación a miembro autorizado, acceso temporal a punto preciso para intervinientes, confirmación de retiro por asignado (con UI móvil de campo simplificada en 1–2 toques) y excepciones posteriores. Peso estimado/medido diferenciado. No permitir cancelación ordinaria después de retiro. Endpoints con validación y pruebas. Simulá solicitudes paralelas sobre una publicación y sobre un cupo común usando conexiones distintas; prueba reintentos y liberación.

Aceptación AC-08, AC-09, AC-10, AC-11, AC-12, AC-18. Si pruebas de concurrencia no se ejecutan, declarar bloqueado el release.
```

## P09 — Recepción, rechazo y trazabilidad MVP

```text
Implementá recepción transaccional por operador autorizado del sitio. Registrar peso recibido, aceptado, rechazado, motivo y diferencia respecto al retiro. Validar sumas y no superar cupo admitido; peso fuera de capacidad o material contaminado debe quedar en incidente con registro real, no falsear datos. Registrar recepción única, ajustar cupo y estados, generar evento y cerrar publicación/solicitud cuando corresponda. Correcciones solo auditadas y autorizadas. Nunca borrar rechazos para mejorar métricas.

Creá panel de recepción accesible y dashboard de indicadores: kg publicados estimados, retirados, aceptados, rechazados, tasa de retiro y denominadores. No estimar CO2. Agregá tests de recepción completa/parcial/rechazo, exceso, duplicación, permisos, rollback y métricas.
Aceptación AC-10, AC-12, AC-13, AC-14. Actualizá OpenAPI y PROGRESS.
```

## P10 — Alertas, cron, moderación y admin

```text
Implementá outbox persistente, worker/endpoint cron protegido, reintentos con backoff, dedupe y recuperación de locks vencidos. Las notificaciones in-app se insertan en la misma transacción DB y los vencimientos se evalúan también de forma *lazy* en lectura/transacción; el cron procesa barridos de vencimientos y envíos externos de outbox. Proveedor de correo opcional con adaptador mock y opt-in; no enviar direcciones exactas ni fotos privadas por email. Procesos limitados por lote y tiempo; credencial scheduler solo server. Documentá alternativas de scheduler compatibles con el plan Vercel/Supabase contratado sin prometer frecuencia no verificada.

Implementá reportes de abuso, administración de verificación, ocultamiento, resolución con motivo e historial, rate limiting persistente (tabla/RPC Postgres en MVP) y logs redactados. Panel admin con agregados y mínimo acceso. Tests de cron sin credencial, dos workers concurrentes, fallo externo, reintento, dedupe y permisos administrativos.
Aceptación AC-11, AC-15, AC-16, AC-18.
```

## P11 — Release MVP y piloto

```text
Prepará release candidate de ReCircular. Revisá AC-01 a AC-19 uno por uno con evidencia reproducible; no aprobar por inspección solamente. Ejecutá lint/typecheck/unit/SQL RLS/integration/build/e2e. Revisá accesibilidad, rendimiento móvil, pérdida de conectividad, permisos directos, coordenadas/EXIF y secretos. Documentá resultados fallidos, correcciones y riesgos abiertos. Usá datos sintéticos para demo y simulacro.

Prepará docs/PILOT.md y docs/OPERATIONS.md: preparación, entrevistas, verificación de organizaciones, acuerdos de trabajo y retiro, material admitido, capacidad, rechazos, incidentes, capacitación, privacidad, costos y metas propuestas. Incluí runbook de soporte, backups/restore, rollback, monitoreo, smoke tests y guía Vercel/Supabase con staging aislado. No publicar producción, acceder a credenciales ni invitar organizaciones reales sin aprobación humana. Marcá go/no-go con motivo.
```

## P12 — Recurrencias y logística cooperativa

```text
Solo avanzar con MVP revisado. Implementá recurring_pickups, routes y route_stops mediante nuevas migraciones/RLS. Programación en zona local (persistir instantes UTC), ventanas, reintentos idempotentes, pausa, excepciones, asignación a miembros y confirmación de disponibilidad. Generar próximas ocurrencias con clave única por plantilla e instante y procesar en lotes. Panel de coordinador: capacidad, asignación, paradas, cambios e incidentes.

Empezá con ordenamiento manual y heurística simple opcional; no imponer rutas automáticas ni cargas sin validación. Guardá eventos y acceso preciso limitado a trabajadores asignados. Probar recurrencias, cambio de zona/ventana, pausa, dos jobs, restricciones de capacidad y acceso cruzado. Aceptación AC-21; actualizar docs y medir costo operativo en piloto autorizado.
```

## P13 — Trazabilidad de compost y lotes

```text
Implementá compost_batches, compost_batch_inputs, measurements y distributions mediante migraciones nuevas con RLS. Crear lote, asignar kg aceptados de recepciones, registrar mediciones y observaciones, manejar estados y excepciones. Transacciones impiden asignar doblemente kg aceptados y distribuir más que salida medida. Panel de operador: historial origen-peso-recepción-lote-destino, capacidad, balance de masa y exportación autorizada. No automatizar decisiones sanitarias ni umbrales sin protocolo validado por operadores competentes.

Incluí controles de permisos, tests de concurrencia, distribución excesiva y correcciones auditadas. Reportar kg compost producido por separado de kg aceptados. Aceptación AC-20 y AC-14.
```

## P14 — IA supervisada

```text
Solo con consentimiento y datos apropiados, implementar adaptador opcional IA detrás de feature flag. Usar versión saneada de fotos y minimización de datos. Proponer categoría y advertir posibles contaminantes/duplicados; mostrar incertidumbre y permitir revisión manual. Nunca autorizar automáticamente un residuo ni rechazar definitivamente a una persona por inferencia. Si proveedor falla, la operación manual debe continuar. Controlar archivo, costos, timeouts, rate limits, logging y retención; documentar proveedor y uso de datos.

Diseñá conjunto de evaluación con muestras autorizadas, matriz de confusión, falsos aceptados y falsos rechazos por clase, y métricas de abstención. No inventar accuracy. Agregá mocks, validación de respuesta estructurada y pruebas de fallo. Aceptación AC-22.
```

## P15 — Optimización de rutas e impacto

```text
Integrá servicio de routing autorizado detrás de adaptador, con costos y términos verificados antes de producción. Usá matrices de viaje y restricciones reales de horario, capacidad, cobertura y disponibilidad; permitir edición por coordinador y conservar trazabilidad de decisión. Considerá algoritmo sencillo primero y solver separado solo si hay necesidad medida. No mandar domicilios privados al proveedor sin base de operación, consentimiento y evaluación de datos acordados.

Compará línea base manual vs propuesta con dataset autorizado o sintético y reportá km, tiempo, cumplimiento, rechazos y costo por kg. No afirmar beneficios no medidos. Agregá exportación CSV agregada y opcionalmente reporte institucional; CO2 solo si existe metodología validada, documentada y con incertidumbre. Tests de rutas inviables y proveedor caído.
```

## P16 — Sostenibilidad, hardening y expansión

```text
Revisá costo por kg, demanda, capacidad y acuerdos del piloto. Implementá únicamente funcionalidades comerciales validadas (suscripción de organizaciones, reportes agregados y coordinación de servicios) mediante feature flags. No cobrar a vecinos o recuperadores por acceso básico; no integrar cobros reales sin decisión explícita. Diseñar ámbitos por organización y ciudad, sin duplicar datos ni exponer información privada.

Auditá seguridad y acceso, retención y derechos del usuario, observabilidad, restauración, rendimiento y costo. Documentá SLA realista, soporte, onboarding y requisitos de nuevos barrios. Actualizá ROADMAP/PROGRESS con evidencia, deudas, presupuesto y decisión go/no-go de expansión. No publicar producción automáticamente.
```

## P17 — Prompt reutilizable de revisión de fase

```text
Actuá como revisor crítico. Leé ROADMAP, AGENTS, PROGRESS y el diff de la fase. Comprobá criterios de aceptación aplicables, regresiones, RLS y permisos cruzados, privacidad, constraints, concurrencia e idempotencia. Ejecutá las pruebas relevantes en un entorno aislado; no usar producción. Identificá hallazgos críticos/altos/medios con ruta, causa, riesgo, reproducción y propuesta de corrección. Corregí solo lo necesario y volvé a ejecutar pruebas afectadas. No agregar funciones ajenas a la fase. Actualizá PROGRESS con evidencia y bloqueos. Si queda un fallo crítico, no marques la fase como terminada.
```

---

## 14. Checklist de seguimiento

- [x] P00 Reglas y documentación
- [x] P01 Scaffold y CI
- [x] P02 Esquema, PostGIS y RLS
- [x] P03 Auth y organizaciones
- [x] P04 Publicaciones y fotos
- [x] P05 Mapa y búsqueda
- [x] P06 Composteras y cooperativas
- [x] P07 Matching
- [x] P08 Reservas y retiros
- [x] P09 Recepción y métricas
- [x] P10 Alertas y moderación
- [x] P11 Release MVP / aprobación del piloto (GO técnico RC; NO-GO operativo hasta acuerdos Fase 0 y Supabase prod dedicado)
- [x] P12 Logística y recurrencias
- [x] P13 Trazabilidad de compost
- [x] P14 IA supervisada
- [x] P15 Rutas e impacto
- [x] P16 Sostenibilidad y expansión
- [x] P17 Revisiones aplicadas a todas las fases (Fases 1–6 completas; GO técnico / NO-GO operativo de expansión hasta acuerdos Fase 0 y Supabase prod dedicado)

**Primer paso recomendado:** iniciar P00–P02 y, en paralelo, validar la operación con al menos un comercio generador, una cooperativa y un sitio receptor. Si no hay un destino seguro y capacidad confirmada, no poner en marcha el circuito de orgánicos. Las tecnologías, plazos y métricas de este roadmap son propuestas de diseño; no constituyen una implementación funcional ni acuerdos existentes.
