# ReCircular — Optimización de rutas e impacto (Fase 5 / P15)

## 1. Adaptador de matriz de viaje y privacidad

- El adaptador `TravelMatrixProvider` (`src/server/routing/matrix-adapter.ts`) valida estrictamente los puntos de entrada mediante `approximateWaypointSchema.strict()`, permitiendo únicamente `id`, `approxLat` y `approxLon` provenientes de la grilla pública (`public_location`).
- **Prohibición de envío de domicilios privados:** ningún domicilio exacto ni `precise_location` se envía a servicios de routing externos sin base legal, consentimiento y evaluación de datos acordados.
- **Proveedor por defecto sin costo externo:** `LocalUrbanGridMatrixProvider` (cuadrícula urbana conservadora CABA `1.30x` geodésica a `18 km/h`). Cualquier proveedor comercial externo (OSRM gestionado, Valhalla, Mapbox Matrix, Google Routes) queda bloqueado hasta aprobar costos por consulta, términos de servicio y política de retención.

## 2. Algoritmo acotado antes que solver pesado

- `optimizeCooperativeRoute` (`src/server/routing/optimizer.ts`) utiliza un algoritmo transparente en dos pasos: construcción greedy con urgencia por cierre de ventana + mejora local 2-opt verificando factibilidad en cada paso.
- Restricciones duras evaluadas antes y durante la optimización:
  1. Disponibilidad confirmada del recuperador asignado (`COLLECTOR_UNAVAILABLE`).
  2. Capacidad máxima de carga `maxLoadKg` (`CAPACITY_EXCEEDED`).
  3. Cobertura verificada (`OUTSIDE_COVERAGE`).
  4. Ventanas horarias alcanzables (`TIME_WINDOW_UNREACHABLE`).
- **Edición humana y trazabilidad:** devuelve `autoApplied: false`, `coordinatorEditable: true` y `decisionTrace`. Si el proveedor de matriz falla o excede el timeout, degrada a `fallback_manual` preservando el orden manual del coordinador.
- Solo se evaluará incorporar un solver VRP separado cuando el volumen medido en piloto supere la capacidad de esta heurística simple.

## 3. Comparación línea base manual vs. propuesta y política de CO₂

- `compareManualVsProposedRoutes` (`src/server/routing/benchmark.ts`) compara orden manual vs. propuesta sobre un dataset sintético o autorizado, reportando `totalDistanceKm`, `totalDurationMin`, `avgWindowComplianceRate`, `rejectionRate` y `costPerKgArs` (solo si se especifican tarifas unitarias explícitas).
- Siempre incluye `realWorldBenefitClaimed: false`: **nunca se afirman ahorros reales no medidos en calle**.
- **Exportación agregada y reporte institucional (`GET /api/v1/impact/export`):**
  - Disponible en CSV (con neutralización de formula-injection) y JSON institucional.
  - Separa explícitamente peso estimado vs. medido y kg orgánicos aceptados vs. kg de compost producido.
  - Mantiene `co2AvoidedKg: null` (`co2MethodologyStatus: "not_validated_omitted"`) hasta adoptar una metodología de inventario de GEI validada, documentada y con rango de incertidumbre.
