# ReCircular

Plataforma de recuperación urbana para la Ciudad Autónoma de Buenos Aires (CABA) con prioridad en **orgánicos separados en origen**, trazabilidad de compostaje y articulación voluntaria con cooperativas de recuperadores y sitios receptores verificados.

> **Estado del repositorio:** **Fase 1 (P00–P03) completada** — scaffold Next.js 16 + CI (P01), esquema PostgreSQL/PostGIS/RLS verificado en `recircular-dev` (P02) y Supabase Auth SSR + perfiles + organizaciones + invitaciones + verificación administrativa auditada (P03). Próximo paso: **P04 — Publicaciones, fotos y privacidad** (Fase 2A).

---

## Documentación principal

- [Roadmap técnico y prompts secuenciales](docs/ROADMAP.md) (v1.1)
- [Reglas de ingeniería y operación (AGENTS.md)](AGENTS.md)
- [Arquitectura técnica](docs/ARCHITECTURE.md)
- [Registro de progreso y criterios AC-01 a AC-22](docs/PROGRESS.md)
- [ADR-0001: Stack tecnológico, entornos y límites del MVP](docs/adr/0001-stack.md)
- [ADR-0002: Flujo trilateral de retiros, reconciliación de cupos y cobertura MVP](docs/adr/0002-pickup-flow-and-capacity.md)

---

## Stack fijado (P01)

- **Web / API:** Next.js `16.5.3` (App Router) + React `19.3.1` + TypeScript `5.9.3` (`strict: true`) + Tailwind CSS `4.3.5` + Zod `4.6.7`
- **Base de datos y Auth (desde P02–P03):** Supabase (PostgreSQL + PostGIS + `btree_gist` + RLS + Auth SSR + Storage privado)
- **Mapas (desde P05):** MapLibre GL JS (proveedor de tiles y geocodificador configurables)
- **Calidad y CI:** ESLint `9.39.5` (`eslint-config-next`), Vitest `5.1.2`, Playwright `1.66.1` y GitHub Actions (`.github/workflows/ci.yml`)
- **Despliegue:** Vercel (preview/staging y producción en entornos separados)

---

## Cómo levantar el proyecto en local

### Requisitos
- Node.js `>=22` (verificado en entorno local: `v24.18.0`) y `npm` (`11.16.0`)
- Git (`2.55.0`)

### Pasos rápidos (sin base de datos todavía)

```bash
# 1. Instalar dependencias exactas del lockfile
npm ci

# 2. (Opcional en P01) Copiar variables de entorno de ejemplo
cp .env.example .env.local

# 3. Levantar el servidor de desarrollo
npm run dev
```

Abrir [http://localhost:3000](http://localhost:3000) y comprobar salud de la API en [http://localhost:3000/api/healthz](http://localhost:3000/api/healthz).

### Comandos disponibles

```bash
npm run dev               # Servidor local de desarrollo (Next.js)
npm run lint              # Análisis estático ESLint
npm run typecheck         # Verificación TypeScript estricta (tsc --noEmit)
npm run test              # Tests unitarios (Vitest)
npm run test:watch        # Vitest en modo observación
npm run test:integration  # Tests de integración/RLS/concurrencia (desde P02/P08)
npm run test:e2e          # Tests E2E con Playwright (mobile 360px + desktop)
npm run build             # Build de producción Next.js
npm run start             # Servir el build de producción localmente
npm run db:types          # Regenerar src/types/database.ts desde Supabase (--local o --linked)
npm run db:test:rls       # Ejecutar supabase/tests/rls_and_constraints.sql contra DATABASE_URL dev
```

> Para ejecutar `npm run test:e2e` la primera vez en una máquina nueva, instalar Chromium de Playwright con `npx playwright install chromium` y compilar primero con `npm run build`.

---

## Modelo de base de datos (a partir de P02)

Elegir **una** de las dos rutas oficiales:

### Ruta A — Desarrollo local con Docker + Supabase CLI
Recomendada si el equipo cuenta con Docker Desktop o un runtime de contenedores compatible:
1. Instalar Docker y Supabase CLI (`npx supabase` o instalación local).
2. Levantar la pila local con `supabase start` (cuando exista `supabase/` en P02).
3. Aplicar migraciones y seed sintético con `supabase db reset`.
4. Ejecutar pruebas SQL/RLS e integración contra la instancia local.

### Ruta B — Alternativa sin Docker: proyecto Supabase remoto aislado
En estaciones sin Docker (como el entorno Windows actual, que sí cuenta con `psql`), **no** usar nunca producción ni staging:
1. Crear un proyecto Supabase exclusivo para desarrollo/pruebas (`recircular-dev-<persona>` o similar).
2. Copiar `.env.example` a `.env.local` (ignorado por Git) y completar `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY` y `DATABASE_URL` del proyecto de desarrollo aislado. Nunca pegar ni versionar credenciales.
3. Aplicar las migraciones de `supabase/migrations/` (`npx supabase link --project-ref <DEV_REF>` y `npx supabase db push`, o con `psql "$DATABASE_URL"` en orden `01` a `04`).
4. (Opcional en dev) Cargar datos 100% sintéticos con `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/seed.sql`.
5. Ejecutar la suite de pruebas RLS, acceso cruzado y constraints: `npm run db:test:rls` (corre dentro de una transacción con `ROLLBACK`).
6. Regenerar tipos TypeScript con `npm run db:types`.

---

## Configuración del proveedor de autenticación (Supabase Auth — sin credenciales)

1. En el dashboard del proyecto Supabase de desarrollo (`Authentication → URL Configuration`):
   - **Site URL:** `http://localhost:3000` (en preview/staging usar la URL correspondiente del entorno).
   - **Redirect URLs permitidas:** agregar `http://localhost:3000/auth/callback` y `http://127.0.0.1:3000/auth/callback` (y las URLs de preview autorizadas).
2. En `Authentication → Providers → Email`:
   - Habilitar autenticación por correo y contraseña.
   - No configurar proveedores SMTP externos ni envíos reales de correo hasta aprobación explícita de entorno/piloto; en desarrollo, las invitaciones devuelven un código de un solo uso al propietario (en DB solo se almacena su hash SHA-256).
3. Para otorgar el primer rol `admin` o `moderator` en un entorno aislado de desarrollo, insertar la fila correspondiente en `public.platform_roles` únicamente mediante consola/SQL privilegiado (nunca desde `user_metadata` ni desde la app).

---

## Flujo de implementación

El proyecto sigue la secuencia **P00 → P17** definida en [docs/ROADMAP.md](docs/ROADMAP.md):
- Ejecutar **un prompt a la vez**, revisando diff, pruebas reales y puerta de salida antes de pasar al siguiente.
- Actualizar [docs/PROGRESS.md](docs/PROGRESS.md) con evidencia real (nunca supuesta) tras cada hito.
- Ejecutar la revisión crítica (**P17**) al cierre de cada fase.
- En paralelo a P00–P02, avanzar con la **Fase 0 operativa** (validar al menos un comercio generador, una cooperativa y un sitio receptor con capacidad real en CABA antes de habilitar cualquier circuito de orgánicos).
