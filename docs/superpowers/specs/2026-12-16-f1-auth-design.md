# F1 — Autenticación y roles: diseño

> **Fecha:** 2026-12-16 · **Estado:** aprobado en sus decisiones (P1–P5); P6–P10, P12 y P13 tomadas por
> recomendación · **Implementa:** `docs/03-plan-fases.md` §4 · **ADRs:** 005, 007, 009

## 1. Intención y por qué

Hoy cualquiera puede crear un evento mandando `organizerId` en el formulario o llamando a
`POST /api/events`, y no existe una identidad que el servidor pueda verificar. F1 introduce cuentas con
email + contraseña, sesión en cookie y roles (`attendee`, `organizer`, `admin`), y mueve la
autorización al servidor en cada server action. Es la base de F2 (panel del organizador), porque el
panel necesita saber **quién** publica y que no pueda tocar lo ajeno.

## 2. Objetivos

- Registro, login, logout y pantalla de cuenta funcionando de punta a punta.
- Tres roles en la base y en la sesión; `requireUser()` / `requireRole()` en `lib/auth/`.
- `createEventFromForm` deja de aceptar `organizerId`: el organizador sale de la sesión y se exige rol
  `organizer` o `admin`.
- `POST /api/events` retirado; `GET /api/events` y `GET /api/events/[slug]` siguen públicos.
- Tests negativos: sin sesión → `UNAUTHENTICATED`, rol insuficiente → `FORBIDDEN`, con sesión válida
  escribe y asigna el organizador correcto.

## 3. No-objetivos

- Verificación de email y recuperación de contraseña (no hay proveedor de correo, 00-producto §5).
- OAuth / SSO.
- Panel del organizador (F2): en F1 solo existe `/panel` como placeholder protegido.
- Editar o borrar eventos, CRUD de usuarios y UI de administración.
- Cambios en reservas (F3) — incluida la decisión abierta P11 (invitado vs sesión de `attendee`).
- Validación de imagen (F2).
- Testing Library / Playwright (ADR-009).

## 4. Restricciones

- Stack fijado: Next.js 16 (App Router, RSC), React 19, TypeScript, Drizzle + libSQL/SQLite, pnpm.
- Red corporativa restrictiva: sin dependencias de red en runtime; `better-auth@1.7.30` ya se verificó
  accesible en el registry y compatible con `drizzle-orm 0.45.x`.
- Gate único: `pnpm verify` (typecheck + lint + test + build) en verde.
- Cambios de schema solo con migración versionada de `drizzle-kit`; `0000` no se toca.
- El guard del harness bloquea `.env*`: el agente no puede escribir `.env.local`.
- Mensajes de UI y errores en español; código, identificadores y commits en inglés.
- `proxy.ts` (nombre de middleware en Next 16), no `middleware.ts`.

## 5. Enfoques considerados

| Enfoque | Qué es | Por qué se eligió o descartó |
| --- | --- | --- |
| **A. better-auth sobre Drizzle y `users` existente** | `better-auth` 1.7.x, adaptador Drizzle, sesión en cookie, tablas `sessions`/`accounts`/`verifications`, se extiende `users` | **Elegido**: es lo que fija ADR-005, cubre plugins futuros (OAuth, verificación) sin rehacer roles, y reutiliza la FK `events.organizer_id → users.id` |
| B. Sesión propia con cookies firmadas | Tabla de sesiones + hash de contraseña a mano | Descartado: reimplementar hash, expiración y rotación es más código que auditar sin valor añadido |
| C. Auth.js (NextAuth) con proveedor de credenciales | Credentials provider + JWT/DB | Descartado en ADR-005: pensado para OAuth, más ceremonia con credenciales propias |

## 6. Decisiones

### 6.1 Identidad y sesión

- `better-auth` 1.7.x con `drizzleAdapter(db, { provider: 'sqlite', schema })`.
- Email + contraseña; mínimo 8 caracteres; sin verificación de correo; sin recuperación; sesión en
  cookie de 7 días; auto-login después del registro.
- `AUTH_SECRET`: en desarrollo se admite un fallback fijo **solo** si `NODE_ENV !== 'production'`; en
  producción sin `AUTH_SECRET` el arranque falla con mensaje explícito. El usuario agrega
  `AUTH_SECRET=<cadena larga>` a `.env.local`.
- Los formularios de login/registro usan **server actions** (`lib/auth/actions.ts`) que llaman a
  `auth.api.*` con el plugin `nextCookies()` como último plugin (permite escribir cookies desde server
  actions). Nada de `fetch` a la propia API (ADR-003).
- El rol no se acepta como campo libre de better-auth. `user.additionalFields.role` es de solo lectura
  (`input: false`); `registerAction` valida la allowlist `['attendee', 'organizer']` y actualiza
  `users.role` con Drizzle si corresponde. `admin` nunca se auto-asigna.

### 6.2 Schema (migración `0001`)

- `users`: + `email_verified` (integer booleano, default 0), + `image` (text nullable), + `updated_at`
  (epoch ms); − `password_hash` (el hash vive en `accounts.password`).
- Tablas nuevas con nombres de columna en snake_case, mapeadas desde better-auth:
  `sessions`, `accounts`, `verifications`. `sessions.user_id` y `accounts.user_id` referencian
  `users(id)` con `on delete cascade`.
- La migración se genera con `pnpm db:generate` y se revisa que reconstruir `users` no rompa las FK de
  `events.organizer_id` ni `check_ins.checked_in_by`; los tests existentes contra base en memoria deben
  seguir pasando.

### 6.3 Roles y autorización

- `USER_ROLES = ['attendee', 'organizer', 'admin']` (ya existe en `lib/db/schema.ts`).
- `lib/auth/session.ts`: `getCurrentUser(): Promise<AuthUser | null>` leyendo `auth.api.getSession` con
  `headers()`; `AuthUser = { id, email, name, role }` con el rol saneado a la allowlist (si no, `attendee`).
- `lib/auth/guards.ts`:
  - `requireUser()` → `{ ok: true, user } | { ok: false, code: 'UNAUTHENTICATED' }`.
  - `requireRole(roles)` → `{ ok: true, user } | { ok: false, code: 'UNAUTHENTICATED' | 'FORBIDDEN' }`.
- Toda server action sensible las usa; la UI solo oculta acciones.
- `proxy.ts` protege `/panel`, `/panel/*` y `/account` (redirect a `/login?next=<ruta>` sin cookie) y
  saca de `/login` y `/register` a quien ya tiene cookie. Usa `getSessionCookie(request)`: es una
  comprobación optimista de cookie, no de validez; la verificación real está en la página/action.

### 6.4 Alta de eventos y API

- `createEventFromForm` empieza con `requireRole(['organizer', 'admin'])`; devuelve `{ ok: false,
  status: 401, code: 'UNAUTHENTICATED' | 'FORBIDDEN', message }` cuando corresponde.
- El `organizerId` es `user.id` de la sesión. Si el formulario manda `organizerId` u `organizer`, se
  rechaza con 400 y un mensaje que explica que el organizador sale de la sesión.
- `app/api/events/route.ts`: se elimina el export `POST`; queda `GET` público. `POST` a esa ruta
  responde 405 automáticamente por Next. `GET /api/events/[slug]` no cambia.

### 6.5 Superficie de F1 (en español)

- `/register`: nombre, email, contraseña, selector de rol (Asistente / Organizador). Si sale bien,
  crea la sesión y redirige a `/account`. Errores en español (`EMAIL_TAKEN`, `WEAK_PASSWORD`, etc.).
- `/login`: email y contraseña; error genérico «Email o contraseña incorrectos» para no filtrar si el
  email existe. Redirige a `next` si vino en la URL y es una ruta local, si no a `/`.
- `/account`: RSC protegida; muestra nombre, email, rol traducido y botón de cerrar sesión.
- `/panel`: RSC protegida con placeholder «El panel del organizador llega en F2» (sirve para verificar
  `proxy.ts` y que un `attendee` no entra: si no tiene rol organizer/admin se le muestra un 403 simple
  o se le redirige a `/`).
- `Navbar`: RSC que lee la sesión. Sin sesión: Ingresar / Registrarse. Con sesión: Mi cuenta, Cerrar
  sesión y, si el rol es `organizer` o `admin`, «Crear evento» → `/panel`. Enlaces en español; «Eventos»
  apunta a `/#events`.
- Home: `id="events"` en la grilla; `ExploreBtn` apunta a `/#events` (cierra el link roto `/events`).
- `app/api/auth/[...all]/route.ts`: handler de better-auth (`toNextJsHandler(auth)`).

### 6.6 Seed, documentación y pruebas

- Seed: usuarios `organizador@devevents.dev` (`organizer`) y `admin@devevents.dev` (`admin`) con
  contraseñas de desarrollo `dev-organizer-2026` y `dev-admin-2026`, hasheadas con el helper de
  better-auth y guardadas como filas de `accounts` (`provider_id='credential'`, `account_id=user.id`).
  Solo se aplican cuando `NODE_ENV !== 'production'`; en producción el seed no crea contraseñas.
  Se documentan en el README como credenciales de desarrollo.
- Tests (Node, base real en memoria, ADR-009):
  - schema: tablas de auth existen, cascada de sesiones/accounts al borrar usuario, unique de token.
  - `lib/auth/email.test.ts`: normalización (trim + minúsculas).
  - guards: sin usuario → `UNAUTHENTICATED`; `attendee` en `requireRole(['organizer','admin'])` →
    `FORBIDDEN`; `organizer` y `admin` → ok.
  - `event.actions.test.ts`: sin sesión → 401, no inserta ni sube imagen; `attendee` → 403, no inserta
    ni sube; `organizer` → crea con `organizerId = user.id`; `organizerId` en el form → 400.
  - actions de auth: allowlist de roles rechaza `admin`; normalización de email; mapeo de errores.
- Verificación manual en la lista de revisión: registro (asistente y organizador), login, logout,
  cuenta, `/panel` (401/redirect/403 según corresponda), `POST /api/events` → 405, home con ancla.

## 7. Riesgos y lo que queda al constructor

- **Mapeo de schema a better-auth**: verificar contra la versión instalada los nombres exactos de
  columnas que espera el adaptador Drizzle (especialmente `account.accountId/providerId/userId` y
  `session.token`) y cómo declara `additionalFields`; si un nombre no coincide, el login falla silencioso
  con «invalid credentials».
- **`nextCookies()` en server actions**: debe ser el último plugin; sin él la cookie no se escribe en
  `registerAction`/`loginAction`.
- **Seed**: verificar el export de hash de `better-auth/crypto` en 1.7.30 (`hashPassword`); si no
  existiera, se expone una ruta interna de auth o se crea el usuario vía `auth.api.signUpEmail` desde un
  script de seed.
- **Reconstrucción de `users` al quitar `password_hash`**: SQLite usa recreación de tabla; revisar que
  drizzle-kit preserve FKs e índices únicos y que `pnpm db:migrate` funcione sobre una base existente
  (`.data/dev.db`).
- **`proxy.ts`**: confirmar la firma del export en Next 16 (`export function proxy(request)`), y que
  `getSessionCookie` no haga llamadas a la base.
- **`headers()` en tests**: `createEventFromForm` y las acciones se testean mockeando
  `lib/auth/session` (vi.mock), no con una request HTTP real.
- **`.env.local`**: el agente no puede tocarlo; el usuario debe agregar `AUTH_SECRET`.
