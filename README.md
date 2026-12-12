# FluentAI

Coach personal de inglés (B2 → C1 conversacional) para un solo usuario. Práctica en inglés, explicaciones en español.
La especificación completa está en [SPEC.md](SPEC.md) y las reglas para agentes en [AGENTS.md](AGENTS.md).

> FluentAI no emite certificaciones CEFR ni calcula un "porcentaje de C1".

## Estado: hito M1

| Incluido | Pendiente |
|---|---|
| M0: Next.js 16.5.1, auth Supabase SSR con allowlist, migración con RLS, contratos Zod, proveedores mock, pruebas | M2: memoria de errores, chunks, repaso y dashboard |
| M1: elegir escenario, sesión de voz (mock o live), transcript persistido, terminar, informe estructurado en `/sessions/[id]` e historial en `/progress` | M3: Think in English, listening y laboratorio Azure |
| M1: límites de servidor (sesiones/día, secretos/hora, duración de sesión, timeout de análisis), dedupe de turnos, verificación del informe | M4: exportar/borrar, presupuesto, despliegue |
| M1: pruebas unitarias, RLS en Postgres y E2E (escritorio y móvil) | **Pendiente: prueba manual de audio live** (requiere tu consentimiento de pago, ver abajo) |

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

Aplica también la migración de M1 `supabase/migrations/20261212000000_m1_turn_order.sql` (columna `turns.seq` para ordenar el transcript).
Los límites diarios y por hora se cuentan en la base de datos (`sessions` y `usage_events`), no en memoria del proceso.

## M1: voz, transcript e informe

### Probar en modo mock (sin cuentas ni costos)

1. `npm run dev`, inicia sesión con `learner@fluentai.test`.
2. `/practice/conversation`: elige un escenario (los casuales van primero) y pulsa **Start**, luego **Start mock conversation**.
3. Un cliente de voz **mock** (sin micrófono, sin IA) reproduce un guion por escenario. Los turnos finales se envían al endpoint real
   `POST /api/sessions/:id/turns`; el primer turno del estudiante se envía dos veces a propósito para ejercitar la dedupe.
   Los subtítulos parciales se muestran como "Live caption (not saved)" y nunca se persisten.
4. **End session** cierra y analiza (análisis mock con reglas, no IA) y lleva a `/sessions/[id]`: informe con etiqueta MOCK, correcciones
   verificadas contra los turnos reales, fortalezas, chunks, ejercicios y "Pronunciation: Not evaluated".
5. En el transcript puedes marcar un turno como mal transcrito: se excluye del análisis. El historial está en `/progress`.

Ganchos de prueba (solo en mock): `/practice/conversation?mock_mic=denied` (el primer intento de micrófono se deniega) y
`?mock_drop=2` (se corta la conexión tras 2 turnos; permite reconectar o terminar y analizar lo capturado).

### Qué necesita el modo live

- `FLUENTAI_MODE=live`, Supabase configurado (ver arriba) y las dos migraciones aplicadas.
- `FLUENTAI_ALLOW_PAID_CALLS=true` (**solo con tu consentimiento explícito: cada sesión de voz y cada informe son llamadas de pago**),
  `OPENAI_API_KEY`, `OPENAI_REALTIME_MODEL`, `OPENAI_TRANSCRIPTION_MODEL` y `OPENAI_ANALYSIS_MODEL` (ver `.env.example`).
  Los IDs de modelo son configuración: verifícalos en la documentación oficial vigente.
- La clave de OpenAI nunca llega al navegador: el servidor emite un client secret efímero (60 s, solo para iniciar la conexión
  WebRTC) en `POST /api/sessions/:id/realtime`. El navegador necesita HTTPS (o localhost) para usar el micrófono.
- Sin `FLUENTAI_ALLOW_PAID_CALLS=true` los proveedores live se niegan antes de hacer cualquier petición de red.

### Límites de servidor (configurables)

| Variable | Defecto | Efecto |
|---|---|---|
| `FLUENTAI_MAX_DAILY_SESSIONS` | 3 | Sesiones creadas por día UTC; el exceso devuelve 429 `rate_limited` |
| `FLUENTAI_SESSION_DEFAULT_MINUTES` | 20 | Duración si ni la petición (5-30) ni el perfil la definen |
| `FLUENTAI_MAX_REALTIME_SECRETS_PER_HOUR` | 5 | Secretos de voz por hora (se registran en `usage_events`) |
| `FLUENTAI_ANALYSIS_TIMEOUT_MS` | 60000 | Timeout del análisis síncrono; al vencer la sesión pasa a `recoverable_error` y se puede reintentar |

El servidor rechaza turnos y secretos pasado `started_at + límite + 2 min de gracia` (la sesión pasa a `ending`); el temporizador del
cliente es solo una ayuda visual.

### Prueba manual de audio live (pendiente)

No se ejecutó ninguna llamada real a OpenAI. Antes de dar M1 por completo hay que hacer, con tus claves y tu consentimiento de pago:
sesión corta de 2-3 minutos en HTTPS, verificar que se oye al tutor, que aparecen los subtítulos y los turnos finales en el transcript,
mute, terminar, informe real, y el caso de micrófono denegado y de red cortada. Registra el resultado por separado de las pruebas mock.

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
También puedes apuntar a un binario concreto con `PLAYWRIGHT_EXECUTABLE_PATH=/ruta/a/chromium` (y `PLAYWRIGHT_NO_SANDBOX=1` si corres como root en un contenedor).

## Estructura

```
src/
  proxy.ts                    # Proxy de Next 16: refresca sesión y bloquea accesos sin sesión o fuera de allowlist
  app/
    page.tsx                  # / (login)
    auth/confirm/route.ts     # callback del enlace de email (code o token_hash)
    (app)/                    # rutas autenticadas: home, practice/*, sessions/[id], progress, settings
    api/health, api/profile   # API (errores {code,message,retryable})
    api/sessions/**           # M1: crear, realtime, turns, finish, analyze, GET
  lib/
    env.ts                    # validación de variables de entorno y modo mock/live
    auth/                     # allowlist, sesión (capa de acceso a datos), sesión mock
    supabase/                 # clientes SSR
    contracts/                # esquemas Zod: HTTP, perfil, reporte de IA
    providers/                # interfaces + mock + live (OpenAI Realtime client secret y Responses; Azure/TTS en M3)
    sessions/                 # reglas de negocio de sesiones (límites, finish, análisis)
    ai/                       # prompts versionados, JSON Schema estricto, verificación del informe
    voice/                    # parser de eventos realtime y clientes de voz (mock y WebRTC live)
    learning/                 # catálogo de escenarios, módulos disponibles y plan diario
    data/                     # repositorios de perfil y sesiones (Supabase con RLS o memoria mock)
supabase/migrations/          # esquema, RLS y semilla de escenarios
tests/unit, tests/db, e2e/    # pruebas
```

## Seguridad

- RLS activo en todas las tablas de `public`; políticas de dueño para select/insert/update/delete.
- Filas hijas ligadas por FKs compuestas `(id, user_id)`: no se puede colgar datos de la sesión de otro usuario.
- Borrar el usuario en `auth.users` elimina en cascada todos sus datos.
- `allowed_emails` no es legible por clientes.
- Nunca se suben `.env*` (ver `.gitignore`).
