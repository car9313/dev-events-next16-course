# Feature: F0 — Infraestructura (libSQL + Drizzle)

**Estado:** completada · **Inicio:** 2026-12-11 · **Cierre:** 2026-12-16 · **Plan:** `docs/03-plan-fases.md` §3
**Objetivo:** que el repo tenga una base de datos con integridad real, migraciones versionadas y un gate que impida romperla.

## Specs

Fuente: `docs/03-plan-fases.md` §3, propuesto por el agente y aprobado por el usuario el 2026-12-11 con «arranca F0». Se citan textualmente.

- **S1** — "`lib/db/schema.ts` con el modelo de [`02-arquitectura.md`](02-arquitectura.md) §3."
- **S2** — "`lib/db/client.ts` (libSQL) y `lib/db/seed.ts` (eventos de ejemplo, reemplaza `lib/constants.ts`)."
- **S3** — "`drizzle.config.ts` + `drizzle/` con la primera migración aplicada."
- **S4** — "Se retiran `database/`, `lib/mongoose.ts` y las referencias de `lib/actions/` y `app/api/` a Mongoose."
- **S5** — "`.env.example` con `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `AUTH_SECRET`, `IMAGEKIT_*`."
- **S6** — "Scripts `typecheck`, `test`, `verify`, `db:generate`, `db:migrate`, `db:seed`."
- **S7** — "Vitest configurado con al menos un test real."
- **S8** — "`.github/workflows/ci.yml` corriendo el gate en cada push."
- **S9** — "Se elimina `typescript.ignoreBuildErrors` y `package-lock.json`."
- **S10** (aceptación) — "Clonar, `pnpm install`, `pnpm db:migrate`, `pnpm db:seed`, `pnpm dev`, y la home lista los eventos **sin conexión a internet**. `pnpm verify` en verde. CI en verde."

## Tasks

| ID | Tarea | Specs | Ruta | Commit |
| --- | --- | --- | --- | --- |
| T1 | Tooling base: deps (drizzle-orm, @libsql/client, drizzle-kit, vitest), scripts del gate, `.env.example`, `next.config.ts` sin `ignoreBuildErrors`, retiro de `package-lock.json`, `pnpm-workspace.yaml` válido | S5, S6, S9 | inline | C1 `07f518a` |
| T2 | Capa de datos: `lib/db/schema.ts`, `lib/db/client.ts`, `drizzle.config.ts` y primera migración aplicada | S1, S3 | inline | C2 `a1e5209` |
| T3 | `lib/db/seed.ts` con los eventos de ejemplo y `lib/datetime.ts` para formatear `starts_at`/`ends_at`; retiro de `lib/constants.ts` | S2 | inline | C2 `a1e5209` |
| T4 | Migrar `lib/actions/`, `app/api/events/**` y `app/events/[slug]/page.tsx` a Drizzle; retirar `database/` y `lib/mongoose.ts` | S4 | inline | C3 `ea70f2e` |
| T5 | Vitest: constraints del schema (unique de reservas, FK, cascade) y formato de fechas | S7 | worker `gentle-ai-worker` | C4 |
| T6 | CI en GitHub Actions con el gate completo | S8 | inline | C4 |
| T7 | Verificación end-to-end sin red (install → migrate → seed → dev → home con datos) y sección "Arranque" en el README | S10 | inline | C4 |
| T8 | `.env.example` con los seis nombres que el código espera, sin valores reales | S5 | usuario (el guard bloquea `.env*` para el agente) | C5 |

## Notas de implementación

- Los componentes de `components/` **no** cambian de props: el mapeo de `starts_at`/`ends_at` a `date`/`time` legibles ocurre en la página y en `EventsGrid`, que son la frontera con los datos.
- `event._id.toString()` → `event.id` (el schema nuevo usa `id` text).
- La migración es la única fuente de verdad del DDL: `drizzle/` se versiona en git.

## Log

- **L1** (2026-12-11, usuario): «arranca F0»
- **L2** (2026-12-11, agente): recon previo — el registry npm responde 200 a través del proxy; solo 5 archivos referencian `IEvent`/`database/` (`app/api/events/route.ts`, `app/api/events/[slug]/route.ts`, `app/events/[slug]/page.tsx`, `components/EventsGrid.tsx`, `lib/actions/event.actions.ts`). `components/EventCard.tsx` recibe props planas (`date`/`time` como string), así que el mapeo se hace en la frontera de datos.
- **L3** (2026-12-11, agente): decisión de alcance — `BookEvent.tsx` hoy no persiste nada (solo `setSubmitted(true)`), así que F0 no lo cablea; las reservas reales son F3. Se ajusta solo la prop `eventId` al nuevo `id`.
- **L4** (2026-12-11, agente): el trabajo previo a F0 quedó en tres commits separados sobre `feat/f0-infra` — `feat(fonts)`, `fix(data)`, `docs` — antes de empezar el código de la fase. El corte de slice es intencional: son tres entregables distintos (fuentes, fix del digest, documentación) y suman ~1000 líneas con la documentación incluida.
- **L5** (2026-12-11, agente): decisiones tomadas durante la implementación.
  1. `getAllEvents()` ordena por `starts_at` ascendente (HU-1 del documento de producto, y es lo que usa el índice nuevo). `getAllEventsForApi()` mantiene `created_at` descendente para no cambiar el contrato del route handler.
  2. `POST /api/events` ahora exige `organizerId` en el formulario: el schema tiene FK obligatoria y F0 no tiene sesión. F2 lo reemplaza por el usuario autenticado (ADR-005).
  3. El `slug` se deriva del título con `lib/slug.ts` y sufijo numérico si ya existe: cierra el bug de «unique pero opcional» que podía colisionar en nulo.
  4. `drizzle-kit` con dialecto `sqlite` no acepta `authToken` en `dbCredentials`; contra Turso la migración se corre con las variables exportadas (F5).
  5. El gate tenía 4 errores de lint preexistentes que impedían `pnpm verify`: `<a>` interno en `ExploreBtn` (pasó a `Link`), dos `any` en `LightRays` (tipados) y un apóstrofo sin escapar en la home. Se corrigieron porque el gate es criterio de la fase, no porque fueran parte del alcance funcional.
  6. `allowBuilds` de pnpm 12 (no `onlyBuiltDependencies`) es lo que habilita los build scripts de `esbuild` y `sharp`; sin eso `pnpm install` sale con `ERR_PNPM_IGNORED_BUILDS` y vitest/tsx no funcionan.
- **L6** (2026-12-11, agente): **S5 bloqueado** — el guard de seguridad del harness rechaza cualquier ruta `.env*`, así que `.env.example` no se puede crear desde acá. El contenido exacto queda entregado al usuario para que lo cree a mano; el resto de la fase no depende de ese archivo.
- **L7** (2026-12-11, agente): el primer `pnpm build` prerenderizó `/` como estática (`○`), con los eventos leídos en el build. Un evento nuevo no habría aparecido hasta el siguiente deploy; se agregó `export const dynamic = 'force-dynamic'` en `app/page.tsx` y el build pasó a marcar `ƒ` (dinámica).
- **L8** (2026-12-11, worker `gentle-ai-worker`, T5): RED real de los tests de constraints → Drizzle envuelve el error del driver, así que `rejects.toThrow(/UNIQUE/i)` solo veía `Failed query: …`; el texto del constraint vive en `error.cause`. Se desenvuelve la cadena de causas. Control negativo con `PRAGMA foreign_keys = OFF`: fallan exactamente los dos tests que dependen de la aplicación de FK (FK y cascade), lo que prueba que los tests verifican enforcement real y no que la query pase.
- **L9** (2026-12-11, usuario + agente): **S5 desbloqueado**. El usuario creó `.env.example` a mano (441 bytes) y pegó el contenido para revisión: plantilla con los seis nombres correctos (`TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `AUTH_SECRET`, `IMAGEKIT_PUBLIC_KEY`, `IMAGEKIT_PRIVATE_KEY`, `IMAGEKIT_URL_UPLOAD`), todo comentado y sin valores reales. Se commitea en C5 `ba38452`. El guard del harness sigue bloqueando el acceso del agente a rutas `.env*`; la verificación fue por contenido pegado por el usuario, no por lectura del archivo.
- **L10** (2026-12-11, `gentle-ai-verify`, `Risk: item 3`): veredicto S2/S3/S4/S6/S7/S9 cumplen con evidencia (S3: DDL regenerado byte a byte idéntico; S4: 0 hits de `mongoose`/`database/`/`lib/constants`/`NEXT_PUBLIC_BASE_URL`/`IEvent`). **S1 parcial**: los `check` del enum documentados en `docs/02-arquitectura.md` no existen en el DDL porque `{ enum }` de Drizzle es solo de TypeScript; probado que `role='hacker'` y `status='bogus'` entran. S8 presente pero no ejecutable localmente; S10 verificado por el agente vía `getAllEvents()` pero sin render.
- **L11** (2026-12-11, agente): 7 defectos del change set, los dos bloqueantes en el DTO de entrada de `createEventFromForm`: **F2** `ends_at` cae en medianoche cuando no viene `endTime` (muestra "13:00 – 00:00"), **F1** el campo `organizer` se descarta en silencio con `201`. Altos: **F3** el detalle imprime el `organizerId` crudo en vez del nombre, **F4** `organizerId` inexistente devuelve 500 con el texto de la query SQL. Medios: **F5** `capacity: 'abc'` → 500, **F6** round-trip de hora dependiente del huso. Bajo: **F7** título sin latinos → slug vacío. F8 (advisory): ningún consumidor interno del endpoint, el cambio de contrato solo afecta a clientes externos. Se abre una ronda de corrección con tests nuevos por defecto y regeneración completa de la migración (nada desplegado todavía).
- **L12** (2026-12-11, worker `gentle-ai-worker` + agente): ronda de corrección cerrada. F1-F7 y S1 corregidos en `887194c`; los 20 tests previos siguen pasando y se suman 11 nuevos (31 en 4 archivos). El round-trip horario se verificó en el server real: el detalle de `react-conf-2026` muestra `09:00 – 18:00`, `15 de marzo de 2026` y `Equipo DevEvents` en lugar del id. `pnpm verify` exit 0 con build limpio y `/` dinámica. Se agregó `pnpm db:check` (`fb2fe38`): cinco probes sobre la base real que exigen que el rechazo nombre el constraint esperado (rol, estado, duplicado, FK, check-in repetido), imprime qué hay cargado y borra sus propias filas; verificado sin residuos. Nota de entorno: `.data/dev.db` no se podía borrar porque un `pnpm dev` viejo tenía tomado el archivo; la migración regenerada se aplicó en el lugar, dropeando las tablas.
- **L13** (2026-12-11, `gentle-ai-verify`, ronda 3): **los 7 defectos y S1 cerrados, sin bloqueantes**. La evidencia que vale es la de falsabilidad: los mismos probes corridos contra `3e41074` (el commit anterior a las correcciones) fallan 14 veces, y sobre el árbol corregido pasan los 23. Invariantes verificados: el SHA-256 de la base aislada no cambia tras cada rechazo (no se escribe nada), `uploadToImageKit` no se llama en ninguna entrada rechazada, y la migración regenerada a un directorio temporal es byte a byte idéntica a la commiteada. Dos advertencias: (1) `withUtcZone` solo agregaba `Z` cuando la cadena contenía `T`, así que un `2026-03-15 09:00` separado por espacio seguía parseándose como local — defecto de la misma clase que F6, preexistente, **corregido** normalizando el espacio a `T` y con test; (2) el SQL generado por drizzle-kit no termina en salto de línea — cosmético, del generador, se deja como está para no romper el diff byte a byte. Se cerraron además cinco huecos de cobertura con 7 tests nuevos: cupo `0`/`-3`/`1.5`, ausencia de subida a ImageKit en cada rechazo, payload de `getEventBySlug` sin `organizerName`, formatos de fecha (solo fecha, con `Z`, con offset, con espacio) y los dos `CHECK` afirmados sobre el texto del DDL migrado. Total: 38 tests.
- **L14** (2026-12-16, agente): fase cerrada. Revisión de la app previa a F1: base verificada a mano por el
  usuario (`pnpm db:migrate && pnpm db:seed && pnpm dev` con la home listando eventos). Gate en verde con
  38 tests, 4 archivos, typecheck, lint y build. La rama `feat/f0-infra` sigue pendiente de fusión a
  `main` (decisión P10 del 2026-12-16: fusionar antes de abrir `feat/f1-auth`).
- **L15** (2026-12-16, agente): `feat/f0-infra` fusionada a `main` en `d9d9735` (con los docs de F1 en
  `270256e`); `feat/f1-auth` creada desde `main`. F0 cerrada formalmente, sin cambio de código.
