# Feature: F1 — Autenticación y roles (better-auth sobre Drizzle)

**Estado:** completada · **Inicio:** 2026-12-16 · **Cierre:** 2026-12-16 · **Plan:** `docs/03-plan-fases.md` §4
**Diseño:** `docs/superpowers/specs/2026-12-16-f1-auth-design.md`
**Plan paso a paso:** `docs/superpowers/plans/2026-12-16-f1-auth.md`
**Objetivo:** que exista una identidad (email + contraseña, sesión en cookie) y que el servidor la
verifique por rol en cada server action.

## Specs

Fuente: `docs/03-plan-fases.md` §4 y decisiones del usuario del 2026-12-16.

- **S1** — «`better-auth` 1.7.x sobre Drizzle, email + contraseña, sesión en cookie de 7 días, mínimo 8
  caracteres, sin verificación de correo ni recuperación de contraseña (ADR-005, ADR-007).»
- **S2** — «Schema: `users` suma `email_verified`, `image`, `updated_at` y pierde `password_hash`; se
  agregan `sessions`, `accounts` y `verifications` (migración `0001` generada con `drizzle-kit`).»
- **S3** — «Roles `attendee` | `organizer` | `admin`: al registrarse se elige `attendee` u `organizer`;
  `admin` solo por seed o BD.»
- **S4** — «Emails normalizados (trim + minúsculas) en registro, login y reservas.»
- **S5** — «`lib/auth/`: instancia de better-auth, `getCurrentUser()`, `requireUser()` y
  `requireRole()`; toda action sensible pasa por ahí. `proxy.ts` protege `/panel` y `/account` de forma
  optimista.»
- **S6** — «`createEventFromForm` toma el organizador de la sesión y deja de aceptar `organizerId` del
  formulario. Se retira `POST /api/events`; `GET` sigue público de solo lectura.»
- **S7** — «Pantallas `/register`, `/login` y `/account` en español; Navbar refleja la sesión y el rol.»
- **S8** — «Usuarios del seed con contraseña de desarrollo documentada, aplicada solo fuera de
  producción.»
- **S9** — «Tests de servidor en Node contra base real en memoria; sin Testing Library en F1 (ADR-009).»
- **S10** (aceptación) — «Un visitante no puede crear ni editar eventos por ningún camino (UI, action ni
  API). Un `organizer` no puede tocar eventos de otro organizador. Registro, login, logout y cuenta
  funcionan a mano; `pnpm verify` en verde.»

## Decisiones cerradas con el usuario (2026-12-16)

| ID | Pregunta | Decisión |
| --- | --- | --- |
| P1 | `POST /api/events` | **Retirar `POST`** (opción a). Se mantienen `GET /api/events` y `GET /api/events/[slug]` como API pública de solo lectura. Si aparece un consumidor externo que necesite crear eventos, se reabre con sesión (opción b) o API keys (opción c): queda documentado en ADR-007 |
| P2 | Emails | Normalizar trim + minúsculas en registro, login y reservas |
| P3 | Seed | Contraseña de desarrollo para organizer y admin, solo cuando `NODE_ENV !== 'production'`; documentada en el README |
| P4 | Password/sesión | Mínimo 8 caracteres, sin verificación de correo ni recuperación, sesión 7 días |
| P5 | Schema auth | Extender `users` (agregar `email_verified`, `image`, `updated_at`; quitar `password_hash`) + tablas `sessions`, `accounts`, `verifications` en migraciones `0001` y `0002`; no tocar `0000` |

## Decisiones tomadas por recomendación (corregir si no cierran)

| ID | Pregunta | Decisión por defecto |
| --- | --- | --- |
| P6 | Prefijo del panel (F2) | `/panel` |
| P7 | Tests de UI en F1 | No instalar Testing Library; tests de servidor en Node (ADR-009) |
| P8 | Rol `admin` | Solo cuenta seedeada/BD, sin UI en F1–F2 |
| P9 | `AUTH_SECRET` | El usuario lo agrega a `.env.local`; en dev hay fallback solo si `NODE_ENV !== 'production'` y en producción falta = error de arranque |
| P10 | Rama | Fusionar `feat/f0-infra` a `main` antes de abrir `feat/f1-auth` |
| P12 | Link roto `/events` | `ExploreBtn` apunta a `/#events` y la home lleva `id="events"` en la grilla; página `/events` real solo si el producto la pide |
| P13 | Copy | Limpiar copy solo en las superficies que F1 toca (Navbar + auth/cuenta); el resto en F2 |

## Decisiones abiertas (F2/F3)

- **P11 (F3)** — ¿Reservar exige sesión de `attendee` o es como invitado con solo email? Afecta la HU-2,
  la cancelación propia y el rol `attendee`. Recomendación del agente: sesión de `attendee` (email de la
  cuenta) para tener «mis reservas» y cancelación no suplantable.
- **P14 (F2)** — Zona horaria: cerrada de forma conservadora en ADR-008 (hora de pared en UTC). Reabrir
  solo si F2 necesita eventos en zonas distintas.

## Task list (detalle en el plan de implementación)

| ID | Tarea | Specs | Commit |
| --- | --- | --- | --- |
| T1 | Dependencia `better-auth`, schema extendido (`users` + `sessions`/`accounts`/`verifications`), migración `0001`/`0002`, instancia `lib/auth/auth.ts` y route handler `app/api/auth/[...all]/route.ts` | S1, S2 | `b665055` |
| T2 | `lib/auth/session.ts` + `lib/auth/guards.ts` (`getCurrentUser`, `requireUser`, `requireRole`) con tests negativos | S5, S9 | `bbaef17` |
| T3 | `lib/auth/email.ts` + `lib/auth/actions.ts` (registro/login/logout en español), páginas `/register`, `/login`, `/account`, placeholder `/panel`, `proxy.ts`, Navbar con sesión y rol, fix de `ExploreBtn` | S3, S4, S7 | `98a4914` |
| T4 | `createEventFromForm` con `requireRole` y organizador de la sesión; retiro de `POST /api/events`; tests negativos | S6, S10 | `79a6e45` |
| T5 | Seed con contraseñas de desarrollo, docs, gate `pnpm verify` y verificación manual | S8, S10 | cierre |

## Notas de implementación

- **Next 16 usa `proxy.ts`**, no `middleware.ts` (`PROXY_FILENAME = 'proxy'` en
  `node_modules/next/dist/lib/constants.js`). La documentación de arquitectura se actualizó igual.
- **better-auth 1.7.x**: `drizzleAdapter(db, { provider: 'sqlite', schema })`, plugin `nextCookies()`
  como último de `plugins` para que las server actions puedan escribir la cookie, `getSessionCookie`
  en `proxy.ts` y `toNextJsHandler(auth)` en el route handler.
- **Rol en sesión**: el rol no se acepta como campo libre del cliente en better-auth; se guarda con una
  actualización explícita de `users.role` en `registerAction` después de validar la allowlist
  `['attendee', 'organizer']`.
- **`AUTH_SECRET`**: en dev `process.env.AUTH_SECRET` puede faltar (fallback fijo solo fuera de
  producción); en producción sin `AUTH_SECRET` el arranque debe fallar con mensaje claro.
- **Guard del harness**: bloquea rutas `.env*`; pedir al usuario que agregue `AUTH_SECRET` a `.env.local`
  (ya está listado en `.env.example`).
- **Tests**: `lib/actions/event.actions.test.ts` mockea `lib/auth/session` para inyectar la sesión
  (`vi.mock`) y sigue usando base en memoria; los guards se testean con la sesión mockeada.
- **Migración**: `pnpm db:generate` produce `0001_*`. Revisar el SQL generado: reconstruir `users` para
  quitar `password_hash` no debe romper las FK de `events.organizer_id` ni `check_ins.checked_in_by`.
- **Better-auth hash en seed**: usar el helper de hash de better-auth (p. ej. `hashPassword` de
  `better-auth/crypto`; verificar el export exacto en la versión instalada) y crear filas de `accounts`
  con `provider_id = 'credential'`, `account_id = user.id`.

## Log

- **(2026-12-16, agente)** Auditoría de la app previa a F1, solicitada por el usuario. Hallazgos abiertos
  al pasar a F1 (no bloquean el diseño, sí la verificación manual):
  `ExploreBtn` enlaza a `/events` (ruta inexistente); Navbar con Home/Events/Create Event apuntando a
  `/` y sin sesión; `BookEvent` no persiste y filtra `eventId` crudo; contador de reservas hardcodeado
  en 10; `<h1>` del detalle muestra el slug; `console.log` en `EventCard`; copy inglés con typos
  (`Feactured Events`, `Cant't`); `POST /api/events` devuelve `error.message` del driver en el 500; no
  hay `loading/error/not-found`; CI no corre `db:seed` ni `db:check`; `uploadToImageKit` no valida
  mime/tamaño (F2); fechas como hora de pared UTC (ADR-008).
- **(2026-12-16, usuario + agente)** Decisiones P1–P5 cerradas (tabla arriba). Queda pendiente responder
  P11 (reserva invitado vs sesión) antes de F3; P6–P10, P12 y P13 tomadas por recomendación.
- **(2026-12-16, agente)** Implementación completa en 4 commits (ver tabla). Decisiones tomadas durante la
ejecución (rulings): (1) la migración se partió en `0001_add_auth_tables` y `0002_drop_password_hash`
porque `drizzle-kit generate` pide TTY cuando la misma tabla agrega y quita columnas; (2)
`users.updated_at` usa `DEFAULT 0` porque SQLite rechaza defaults no constantes en `ADD COLUMN`
(las filas viejas quedan con 0 hasta que better-auth las actualiza); (3) `auth.ts` admite el secreto
dev durante `next build` (`NEXT_PHASE=phase-production-build`) para que CI compile sin secretos; en
runtime de producción sin `AUTH_SECRET` falla; (4) se corrigió el título visible «Feactured Events»
→ «Próximos eventos» al tocar `EventsGrid` para el ancla `#events`. `pnpm verify` en verde: 7
archivos, 61 tests, typecheck, lint y build.
- **(2026-12-16, agente)** Verificación manual con `pnpm dev` + `curl`: sin cookie `/account` y
`/panel` redirigen 307 a `/login?next=…`; `/login` y la home muestran los textos en español; `POST
/api/events` → 405 y `GET /api/events` → 200; login con `organizador@devevents.dev` /
`dev-organizer-2026` (hash del seed) devuelve 200 y rol `organizer`; `/account` muestra nombre, email
y rol; `/panel` muestra el placeholder F2; la navbar muestra «Crear evento»/«Mi cuenta»/«Cerrar
sesión»; con cookie `/login` redirige a `/`; contraseña incorrecta → 401; alta de un `attendee` →
`/account` muestra «Asistente» y `/panel` «Acceso denegado» sin «Crear evento» en la navbar. Base de
desarrollo limpia después (usuarios de prueba y sesiones borrados; solo seed). Queda pendiente la
prueba en navegador de los formularios de registro/login/logout (server actions) y agregar
`AUTH_SECRET` a `.env.local` para producción.
- **(2026-12-16, agente)** Ronda de revisión final: sin subagente disponible; auto-revisión del
  paquete de diff completo, declarada como tal en el mensaje final y en el ledger. Encontró un
  hallazgo Important: una cookie huérfana/vencida dejaba al usuario en bucle (el proxy sacaba
  `/login` y `/register` por presencia de cookie, que podía ser inválida tras resetear la base).
  Corregido con test RED→GREEN (`proxy.test.ts`): el proxy ya solo protege `/panel` y `/account`,
  y `/login` y `/register` validan la sesión real en la página con `getCurrentUser()`. Gate final:
  `pnpm verify` exit 0, 8 archivos, 61 tests, build ok.
- **(2026-12-16, agente)** Mejora visual y de accesibilidad de login/register con la skill
  `ui-ux-pro-max` (opción A aprobada por el usuario): layout `app/(auth)/layout.tsx` con tarjeta de
  vidrio centrada (glassmorphism, `animate-fade-in-up` + `motion-reduce:animate-none`), eyebrow en
  Martian Mono y títulos Schibsted; inputs `h-11` con borde sutil y `focus-visible:ring-2`;
  `PasswordInput` con toggle mostrar/ocultar (lucide `Eye`/`EyeOff`, `aria-pressed`, target 44px);
  botón con spinner `Loader2` y `aria-busy`; selector de rol con texto de ayuda; `AuthErrorSummary`
  enfocable (`role="alert"`, `tabIndex=-1`, links que enfocan el campo) + errores inline con
  `aria-invalid`/`aria-describedby`. `AuthFormState` gana `fieldErrors` (nombre, email, contraseña,
  rol) con 4 tests nuevos; `pnpm verify` exit 0, 65 tests.
