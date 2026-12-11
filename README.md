# FluentAI

Coach personal de inglés (B2 → C1 conversacional) para un solo usuario. Práctica en inglés, explicaciones en español.
La especificación completa está en [SPEC.md](SPEC.md) y las reglas para agentes en [AGENTS.md](AGENTS.md).

> FluentAI no emite certificaciones CEFR ni calcula un "porcentaje de C1".

## Estado: hito M0

| Incluido en M0 | Pendiente |
|---|---|
| Next.js 16.5.1 (App Router, Cache Components) + TypeScript estricto + Tailwind 4 | M1: conversación por voz (OpenAI Realtime), transcripción y reporte estructurado |
| Rutas y navegación de SPEC.md con estados vacíos honestos | M2: memoria de errores, chunks, repaso y dashboard |
| Auth Supabase SSR (enlace por email) con allowlist privada en proxy, páginas y API | M3: Think in English, listening y laboratorio Azure |
| Migración SQL con todas las tablas del modelo de datos, RLS de dueño, FKs compuestas y cascadas | M4: exportar/borrar, presupuesto, despliegue |
| Perfil persistente (objetivo diario, duración de sesión, acento, velocidad, zona horaria) | |
| Contratos Zod (HTTP y reporte de IA), interfaces de proveedores, modo mock etiquetado | |
| Pruebas unitarias, de integración (RLS en Postgres) y E2E (escritorio y móvil) | |

## Requisitos

- Node.js 20.9 o superior (probado con Node 22).
- npm 10+.
- Opcional, para el modo live: un proyecto de Supabase.
- Opcional, para las pruebas de base de datos: PostgreSQL 15+ local.

## Arranque rápido en modo mock (sin cuentas ni costos)

```bash
npm ci
cp .env.example .env.local      # FLUENTAI_MODE=mock ya viene por defecto
npm run dev
```

Abre http://localhost:3000 e inicia sesión con `learner@fluentai.test` (botón "Sign in as mock learner").

En modo mock:

- Una franja amarilla **MOCK MODE** aparece en todas las pantallas.
- El inicio de sesión es simulado (cookie local, sin email) y solo acepta el email mock.
- El perfil se guarda en memoria del servidor y se pierde al reiniciar `npm run dev`.
- Los proveedores de IA devuelven fixtures marcados con `source: "mock"` y textos `[MOCK]`. La pronunciación devuelve siempre `not_evaluated`.
- No se hace ninguna llamada a OpenAI, Azure ni Supabase.
- El modo mock está bloqueado en builds de producción (`next build`/`next start`), salvo `npm run build:mock`, que existe solo para verificar el build en local.

## Modo live con Supabase

1. Crea un proyecto en Supabase y aplica la migración `supabase/migrations/20261211000000_m0_schema.sql`
   (con la CLI: `npx supabase link --project-ref <ref>` y `npx supabase db push`, o pegándola en el SQL Editor).
2. Agrega tu email a la allowlist de la base de datos (SQL Editor):
   ```sql
   insert into public.allowed_emails (email) values ('tu-email@ejemplo.com');
   ```
   Un trigger en `auth.users` rechaza cualquier registro con un email fuera de esta tabla.
3. En Authentication → URL Configuration agrega `http://localhost:3000/auth/confirm` a las Redirect URLs.
4. Completa `.env.local`:
   ```
   FLUENTAI_MODE=live
   FLUENTAI_ALLOWED_EMAILS=tu-email@ejemplo.com
   NEXT_PUBLIC_SUPABASE_URL=https://<ref>.supabase.co
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
   NEXT_PUBLIC_SITE_URL=http://localhost:3000
   ```
   Solo se usa la clave publicable. La service-role key no se usa en la app y nunca debe ir en variables `NEXT_PUBLIC_`.
5. `npm run dev` y solicita el enlace de acceso con tu email.

Los proveedores de IA siguen desactivados aunque configures las claves: en M0 no están implementados y además exigen
`FLUENTAI_ALLOW_PAID_CALLS=true`, que solo debe activarse con tu autorización explícita.

## Scripts

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo |
| `npm run lint` | ESLint (config de Next.js) |
| `npm run typecheck` | `tsc --noEmit` en modo estricto |
| `npm test` | Pruebas unitarias (Vitest, siempre en modo mock) |
| `npm run test:db` | Pruebas de migración y RLS contra Postgres local (ver abajo) |
| `npm run test:e2e` | Playwright en escritorio y móvil (Pixel 7), arranca `next dev` en modo mock en el puerto 3100 |
| `npm run check` | lint + typecheck + unitarias |
| `npm run build:mock` | Build de producción en modo mock, solo para verificación local |

### Pruebas de base de datos

Usan una base temporal que crean y eliminan. Necesitan una conexión de superusuario a un Postgres local:

```bash
TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/postgres npm run test:db
```

`tests/db/supabase-shim.sql` simula lo mínimo de Supabase (`auth.users`, `auth.uid()`, roles `anon`/`authenticated`).
Sin `TEST_DATABASE_URL` las pruebas se omiten.

### Pruebas E2E

```bash
npx playwright install chromium   # una vez
npm run test:e2e
# o, con Google Chrome instalado:
PLAYWRIGHT_CHANNEL=chrome npm run test:e2e
```

En Windows PowerShell usa `$env:PLAYWRIGHT_CHANNEL="chrome"; npm run test:e2e`.

## Estructura

```
src/
  proxy.ts                    # Proxy de Next 16: refresca sesión y bloquea accesos sin sesión o fuera de allowlist
  app/
    page.tsx                  # / (login)
    auth/confirm/route.ts     # callback del enlace de email (code o token_hash)
    (app)/                    # rutas autenticadas: home, practice/*, sessions/[id], progress, settings
    api/health, api/profile   # API (errores {code,message,retryable})
  lib/
    env.ts                    # validación de variables de entorno y modo mock/live
    auth/                     # allowlist, sesión (capa de acceso a datos), sesión mock
    supabase/                 # clientes SSR
    contracts/                # esquemas Zod: HTTP, perfil, reporte de IA
    providers/                # interfaces + mock + live (inerte en M0)
    learning/                 # catálogo de escenarios, módulos disponibles y plan diario
    data/                     # repositorio de perfil (Supabase o memoria mock)
supabase/migrations/          # esquema, RLS y semilla de escenarios
tests/unit, tests/db, e2e/    # pruebas
```

## Seguridad

- RLS activo en todas las tablas de `public`; políticas de dueño para select/insert/update/delete.
- Filas hijas ligadas por FKs compuestas `(id, user_id)`: no se puede colgar datos de la sesión de otro usuario.
- Borrar el usuario en `auth.users` elimina en cascada todos sus datos.
- `allowed_emails` no es legible por clientes.
- Nunca se suben `.env*` (ver `.gitignore`).
