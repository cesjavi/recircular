# ReCircular

Plataforma de recuperación urbana para la Ciudad Autónoma de Buenos Aires (CABA) con prioridad en **orgánicos separados en origen**, trazabilidad de compostaje y articulación voluntaria con cooperativas de recuperadores y sitios receptores verificados.

> **Estado del repositorio:** **P00 completado** (documentación técnica, reglas del agente y ADRs). Todavía no se inicializó la aplicación Next.js ni las migraciones SQL (corresponden a P01 y P02).

---

## Documentación principal

- [Roadmap técnico y prompts secuenciales](docs/ROADMAP.md) (v1.1)
- [Reglas de ingeniería y operación (AGENTS.md)](AGENTS.md)
- [Arquitectura técnica](docs/ARCHITECTURE.md)
- [Registro de progreso y criterios AC-01 a AC-22](docs/PROGRESS.md)
- [ADR-0001: Stack tecnológico, entornos y límites del MVP](docs/adr/0001-stack.md)
- [ADR-0002: Flujo trilateral de retiros, reconciliación de cupos y cobertura MVP](docs/adr/0002-pickup-flow-and-capacity.md)

---

## Stack objetivo

- **Web / API:** Next.js (App Router) + React + TypeScript estricto + Tailwind CSS + Zod
- **Base de datos y Auth:** Supabase (PostgreSQL + PostGIS + `btree_gist` + RLS + Auth SSR + Storage privado)
- **Mapas:** MapLibre GL JS (proveedor de tiles y geocodificador configurables)
- **Calidad y CI:** ESLint, Vitest, pruebas SQL/RLS, Playwright y GitHub Actions
- **Despliegue:** Vercel (entornos aislados de desarrollo/preview y producción)

---

## Modelo de ejecución y desarrollo

### Requisitos base
- Node.js LTS (verificado en entorno local: `v24.18.0`) y `npm` (`11.16.0`)
- Git (`2.55.0`)
- Para base de datos a partir de **P02**, elegir **una** de las dos rutas oficiales:

#### Ruta A — Desarrollo local con Docker + Supabase CLI
Recomendada si el equipo cuenta con Docker Desktop o un runtime de contenedores compatible:
1. Instalar Docker y Supabase CLI (`npx supabase` o instalación local).
2. Inicializar/levantar la pila local con `supabase start` (cuando exista `supabase/` en P02).
3. Aplicar migraciones y seed sintético con `supabase db reset`.
4. Ejecutar pruebas SQL/RLS e integración contra la instancia local.

#### Ruta B — Alternativa sin Docker: proyecto Supabase remoto aislado
En estaciones sin Docker (como el entorno Windows actual), **no** usar nunca producción ni staging:
1. Crear un proyecto Supabase exclusivo para desarrollo/pruebas (`recircular-dev-<persona>` o similar).
2. Copiar `.env.example` a `.env.local` (archivo ignorado por Git) y completar URL y claves del proyecto de desarrollo aislado. Nunca pegar ni versionar credenciales ni `SUPABASE_SERVICE_ROLE_KEY`.
3. Aplicar las migraciones de `supabase/migrations/` mediante `npx supabase db push` (enlazado al proyecto dev) o el flujo SQL documentado en P02.
4. Ejecutar pruebas positivas y negativas de RLS, constraints y concurrencia únicamente contra ese proyecto aislado y regenerar tipos TypeScript (`npm run db:types`).

---

## Comandos previstos (disponibles a partir de P01–P02)

> Nota: `package.json` se creará en **P01**. Los siguientes comandos documentan el contrato de scripts planificado:

```bash
npm run dev               # Servidor local de desarrollo (P01)
npm run lint              # Análisis estático ESLint (P01)
npm run typecheck         # Verificación TypeScript estricta (P01)
npm run test              # Tests unitarios con Vitest (P01)
npm run test:integration  # Tests de integración, RLS y concurrencia (P02/P08)
npm run test:e2e          # Tests E2E con Playwright (P01/P11)
npm run build             # Build de producción Next.js (P01)
npm run db:types          # Generación de tipos TypeScript desde Supabase (P02)
```

---

## Flujo de implementación

El proyecto sigue la secuencia **P00 → P17** definida en [docs/ROADMAP.md](docs/ROADMAP.md):
- Ejecutar **un prompt a la vez**, revisando diff, pruebas reales y puerta de salida antes de pasar al siguiente.
- Actualizar [docs/PROGRESS.md](docs/PROGRESS.md) con evidencia real (nunca supuesta) tras cada hito.
- Ejecutar la revisión crítica (**P17**) al cierre de cada fase.
- En paralelo a P00–P02, avanzar con la **Fase 0 operativa** (validar al menos un comercio generador, una cooperativa y un sitio receptor con capacidad real en CABA antes de habilitar cualquier circuito de orgánicos).
