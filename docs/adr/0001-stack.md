# ADR-0001: Stack tecnológico, entornos y límites del MVP

- **Estado:** Aceptado (pre-implementación P00)
- **Fecha:** 2026-12-28
- **Ámbito:** Fundaciones técnicas de ReCircular (Fases 1–6)

---

## Contexto

ReCircular necesita coordinar retiros de residuos orgánicos separados en origen en CABA entre vecinos/comercios, cooperativas verificadas y composteras/huertas. El sistema requiere:
- Geodatos precisos del lado servidor y privacidad estricta del lado público.
- Autorización granular por usuario, rol de organización y verificación en base de datos.
- Transacciones ACID con control de concurrencia e idempotencia para cupos y retiros.
- Interfaz móvil liviana, accesible y de bajo costo operativo inicial para un piloto barrial.

Además, el entorno local de desarrollo actual (Windows, Node v24.18.0, npm 11.16.0) **no cuenta con Docker ni Supabase CLI instalados**, por lo que la arquitectura de entornos debe soportar desarrollo sin contenedores locales.

## Decisión

1. **Aplicación web y API:** Next.js (App Router) + React + TypeScript estricto + Tailwind CSS, estructurado como **monolito modular** con Route Handlers bajo `/api/v1/*` y validación Zod.
2. **Persistencia, Auth y Storage:** Supabase (PostgreSQL + `postgis` + `btree_gist` + RLS + RPCs SQL + Auth SSR + Storage privado).
3. **Mapas y geodatos:** MapLibre GL JS con estilo y geocodificador detrás de interfaces configurables (sin depender de servidores comunitarios gratuitos en producción).
4. **Despliegue y CI:** Vercel (entornos separados de preview/staging y producción) + GitHub Actions (lint, typecheck, unit, migraciones/SQL/RLS, build y E2E con Vitest y Playwright).
5. **Rate limiting en MVP:** persistente en PostgreSQL mediante tabla/RPC liviana para evitar sumar servicios externos pagos antes de validar demanda (migrable a Upstash Redis detrás de interfaz).
6. **PWA en MVP:** manifest, iconos locales, diseño mobile-first 360 px y pantalla offline clara. Se difieren los borradores offline y caché compleja en Service Worker hasta post-piloto para evitar desincronizaciones con App Router y exposición accidental de datos privados.
7. **Entorno de desarrollo sin Docker:** soportar dos rutas oficiales de base de datos de desarrollo:
   - **Ruta A (con Docker):** Supabase CLI local (`supabase start`).
   - **Ruta B (sin Docker — activa en esta estación):** proyecto Supabase remoto de desarrollo estrictamente aislado (nunca compartido con staging ni producción), aplicando migraciones versionadas y pruebas SQL/RLS contra ese entorno aislado.

## Alternativas consideradas

- **Microservicios / backend separado (NestJS / FastAPI + Next.js):** descartado para MVP por duplicación de despliegue, contratos y complejidad operativa sin cuellos de botella medidos.
- **Aplicación móvil nativa (React Native / Flutter):** descartada al inicio por fricción de instalación, mantenimiento multiplataforma y costos antes de validar operación en territorio.
- **Redis administrado desde el día 1 para rate limiting y colas:** descartado en MVP para reducir dependencias y costos fijos; PostgreSQL cubre rate limiting, `idempotency_records` y `outbox` en la escala del piloto (10–20 comercios, 2–5 composteras).
- **Cron de Vercel como único mecanismo de notificaciones y expiraciones:** descartado porque el plan Hobby limita cron a ejecución diaria; las notificaciones in-app van en la misma transacción DB y las expiraciones se evalúan también de forma *lazy*.

## Consecuencias

### Positivas
- Velocidad de entrega con un solo repositorio, tipado extremo a extremo y una única base ACID para estado, geodatos, eventos, outbox e idempotencia.
- Costo operativo inicial mínimo y predecible para el piloto CABA.
- Seguridad enforced a nivel de PostgreSQL (RLS + constraints), resistente incluso a llamadas directas a Supabase.

### Riesgos y mitigaciones
- **Dependencia de proyecto Supabase remoto si no hay Docker:** mitigar usando credenciales separadas de desarrollo, esquema 100% reproducible vía `supabase/migrations/` y pruebas negativas automatizadas antes de cada merge.
- **Procesamiento de imágenes (`sharp`) en Vercel Functions:** mantener subida directa a Storage privado con límites estrictos de tamaño y saneamiento/re-codificación acotada en memoria/tiempo.
- **Límites de planes gratuitos/Hobby de Vercel y Supabase:** verificar cuotas y políticas vigentes antes de pasar a Fase 2C (piloto) y nunca asumir frecuencia de cron o retención de backups sin comprobar el plan activo.
