# ReCircular — Gobernanza, privacidad y evaluación de IA supervisada (Fase 5 / P14)

## 1. Principio rector (AC-22)

La asistencia por IA en ReCircular es **estrictamente opcional**, vive detrás de un **feature flag desactivado por defecto** (`AI_ASSIST_ENABLED=false` y `NEXT_PUBLIC_AI_ASSIST_ENABLED=false`) y **nunca certifica ni decide automáticamente**:

- No cambia automáticamente la categoría ni `material_id` de una publicación (`autoApplied: false`).
- No autoriza residuos ni omite reglas de admisión del catálogo o de la compostera (`autoAuthorized: false`).
- No rechaza ni bloquea definitivamente a una persona por inferencia (`userBlocked: false`).
- Siempre exige revisión humana (`humanReviewRequired: true`) y garantiza continuidad manual (`manualFallbackAvailable: true`) si el proveedor falla, excede el timeout o responde fuera de esquema.

## 2. Minimización de datos, consentimiento y retención

- **Consentimiento explícito:** el usuario debe marcar consentimiento expreso (`consentGranted: true`) antes de invocar `POST /api/v1/ai/triage`.
- **Solo fotos saneadas sin EXIF:** si se adjunta una imagen, el servidor valida que la clave tenga prefijo `sanitized/{listingId}/{photoId}.webp` y estado `moderation_status = 'ready'` en `listing_photos`. Las fotos crudas (`raw/*`) y URLs externas son rechazadas con `422 PHOTO_NOT_SANITIZED`.
- **Cero PII en inferencia:** jamás se envían domicilios exactos (`listing_private_locations`), coordenadas, correos electrónicos, teléfonos ni notas de retiro al proveedor de IA.
- **Retención externa cero (`zero_provider_retention`):** el entorno actual utiliza únicamente `AI_PROVIDER=disabled` o `AI_PROVIDER=mock` (local, sin envío de datos a terceros ni costos). Antes de habilitar un proveedor externo real en producción se requiere:
  1. Acuerdo escrito de procesamiento de datos con retención cero (sin entrenamiento con fotos/textos de usuarios).
  2. Evaluación documentada con conjunto autorizado (ver sección 4).
  3. Aprobación explícita de presupuesto y tope de gasto diario.

## 3. Controles de archivo, costo, timeout, rate limit y logging

| Control | Implementación |
|---|---|
| Feature flag | `AI_ASSIST_ENABLED=false` (server) + `NEXT_PUBLIC_AI_ASSIST_ENABLED=false` (UI) por defecto |
| Tamaño máximo de imagen | `AI_MAX_IMAGE_BYTES` (por defecto 2 MB, acotado `10 KB..5 MB`) |
| Timeout estricto | `AI_TIMEOUT_MS` (por defecto 4 s, acotado `500 ms..15 s`) con `AbortController` y fallback manual |
| Rate limiting | Persistente en PostgreSQL (`public.consume_rate_limit`, bucket `ai.triage`, 10 consultas / 60 s por usuario) |
| Respuesta estructurada | Validación estricta con `aiProviderRawOutputSchema` (Zod); respuestas malformadas degradan a `fallback_manual` |
| Abstención por incertidumbre | Confianza `< 0.70` o detección de posibles contaminantes fuerza `abstained: true` y `suggestedMaterialCode: null` |
| Logging | Logger estructurado redactado (`ai.triage.completed`, `ai.triage.fallback_manual`); jamás registra bytes de fotos, URLs firmadas ni PII |

## 4. Protocolo de evaluación (sin inventar accuracy)

El harness reproducible en `src/server/ai/evaluation.ts` (`evaluateTriageDataset`) mide sobre muestras autorizadas etiquetadas:

- **Matriz de confusión** por clase esperada vs. clase sugerida o `__abstain__`.
- **Falsos aceptados por clase (`falseAccepts`)** y métrica crítica de seguridad **`criticalContaminantFalseAccepts`** (cuántas muestras con contaminantes o materiales prohibidos recibieron una sugerencia admitida; objetivo operativo = `0`).
- **Falsos rechazos por clase (`falseRejects`)**.
- **Tasa de abstención (`abstentionRate`)** y **exactitud cubierta (`coveredAccuracy`)** separada explícitamente y etiquetada con `datasetScope` (nunca extrapolada a datos de campo no medidos).
