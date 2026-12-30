# ADR 0003: búsqueda de direcciones con Georef

- **Estado:** aceptado (aprobado por el responsable del proyecto el 2026-12-29).

## Contexto

Quien publica necesita ubicar el punto de entrega sin escribir coordenadas.

## Decisión

Usar la API pública de Georef (`apis.datos.gob.ar/georef`), sin clave ni costo, limitada a CABA.

- La consulta la hace el servidor (`POST /api/v1/geo/address`), solo con sesión y por acción explícita.
- La dirección no se loguea ni se cachea en ReCircular.
- Si Georef falla, el punto se marca en el mapa.

## Consecuencias

La dirección privada se transmite a un tercero (en la URL de la consulta a Georef) y la interfaz
lo informa. No hay garantía de disponibilidad. No se envían datos de identidad de quien publica.
