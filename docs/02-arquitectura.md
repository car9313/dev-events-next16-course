# 02 — Arquitectura

> **Fecha:** 2026-12-16 · Describe el estado **objetivo** del repo. Lo que todavía no existe está marcado
> con su fase (`F1`, `F2`…). Las decisiones detrás están en [`01-adr-stack.md`](01-adr-stack.md).

---

## 1. Stack

| Capa | Tecnología | Notas |
| --- | --- | --- |
| Framework | Next.js 16 (App Router, React Server Components) | Route handlers solo para consumo externo (ADR-003) |
| UI | React 19 + Tailwind v4 + shadcn/ui (`new-york`) + lucide | Tokens en `app/globals.css` |
| Estado cliente | React (`useState`/`useTransition`); sin store global por ahora | Se evalúa si F4 lo necesita |
| Datos | SQLite/libSQL + Drizzle ORM | `lib/db/`, migraciones en `drizzle/` (ADR-001) |
| Producción de datos | Local SQLite por ahora; deploy diferido a F5 (candidato Cloudflare D1 + Workers) | ADR-006, ADR-010 |
| Auth | `better-auth` 1.7 con email + contraseña y roles | F1 (ADR-005, ADR-007) |
| Imágenes | ImageKit | Validación de mime y tamaño antes de subir (F2) |
| Fuentes | `next/font/local`, self-hosted | ADR-002 |
| Tests | Vitest sobre base real en memoria (Node) | Testing Library / Playwright: F2/F5 (ADR-009) |
| Calidad | `pnpm verify` en CI (GitHub Actions) | F0 |

## 2. Capas y regla de dependencia

```
app/            rutas RSC, layouts, route handlers      →  lib/actions, lib/auth, components
components/     presentación, sin acceso a datos         →  lib/utils (tipos)
lib/actions/    casos de uso: validan, autorizan, persisten
lib/auth/       instancia better-auth, sesión, guards (requireUser/requireRole/requirePermission),
                matriz de permisos (permissions.ts) y actions de auth
lib/db/         schema Drizzle + cliente libSQL
lib/            utilidades transversales (utils, datetime, imagen)
proxy.ts        comprobación optimista de cookie en rutas protegidas (Next 16)
```

Regla: **una sola dirección**. `components/` nunca importa `lib/db/` ni `lib/actions/` (sí puede
importar server actions de `lib/auth/actions.ts` para los formularios de login/registro); los datos
entran por props desde la página. `lib/actions/` es la única puerta a la base, y toda acción sensible
pasa antes por `requireUser()`/`requireRole()`.

## 3. Modelo de datos

```sql
users (
  id             text primary key,
  email          text not null unique,
  name           text not null,
  role           text not null check (role in ('attendee','organizer','admin')),
  email_verified integer not null default 0,
  image          text,
  created_at     integer not null,
  updated_at     integer not null
);

-- Tablas de better-auth (F1, migraciones 0001 + 0002). Nombres de columna en snake_case,
-- mapeados desde los campos camelCase de better-auth.
sessions (id text primary key, token text not null unique, expires_at integer not null,
          user_id text not null references users(id) on delete cascade,
          ip_address text, user_agent text, created_at integer not null, updated_at integer not null);

accounts (id text primary key, account_id text not null, provider_id text not null,
          user_id text not null references users(id) on delete cascade, password text,
          scope text, id_token text, access_token text, refresh_token text,
          access_token_expires_at integer, refresh_token_expires_at integer,
          created_at integer not null, updated_at integer not null);

verifications (id text primary key, identifier text not null, value text not null,
               expires_at integer not null, created_at integer not null, updated_at integer not null);

-- Administración y auditoría (F2.5, migración 0003, ADR-011).
role_requests (id text primary key, user_id text not null references users(id) on delete cascade,
               requested_role text not null check (requested_role in ('organizer')),
               status text not null default 'pending'
                 check (status in ('pending','approved','rejected')),
               reviewed_by text references users(id), reviewed_at integer,
               created_at integer not null);

audit_log (id text primary key, actor_id text not null references users(id),
           target_user_id text not null references users(id), action text not null,
           details text, created_at integer not null);

events (
  id           text primary key,
  slug         text not null unique,
  title        text not null,
  description  text not null,
  overview     text not null,
  image_url    text not null,
  venue        text not null,
  location     text not null,
  starts_at    integer not null,         -- epoch ms, ordenable y filtrable
  ends_at      integer,
  mode         text not null,
  audience     text not null,
  capacity     integer,                  -- null = sin límite
  organizer_id text not null references users(id),
  created_at   integer not null,
  updated_at   integer not null
);

event_tags   (event_id text not null references events(id) on delete cascade, tag text not null,
              primary key (event_id, tag));

event_agenda (event_id text not null references events(id) on delete cascade,
              position integer not null, item text not null,
              primary key (event_id, position));

bookings (
  id             text primary key,
  event_id       text not null references events(id) on delete cascade,
  attendee_email text not null,
  user_id        text references users(id),   -- F3: la app lo setea siempre
  status         text not null check (status in ('confirmed','cancelled')),
  created_at     integer not null,
  unique (event_id, attendee_email)      -- una reserva por email y evento
);

check_ins (
  id            text primary key,
  booking_id    text not null unique references bookings(id) on delete cascade,
  checked_in_at integer not null,
  checked_in_by text not null references users(id)
);
```

Notas de diseño:

- `starts_at`/`ends_at` son **timestamps numéricos**, no strings: hoy `date` y `time` son texto libre y
  no se pueden ordenar ni comparar. Se interpretan como hora de pared en UTC (ADR-008).
- `slug` es `not null unique`: hoy es `unique` pero opcional, y dos documentos sin slug colisionan.
- `tags` y `agenda` salen del array embebido a tablas propias: se pueden filtrar y ordenar por SQL.
- El cupo se controla contando reservas `confirmed` contra `events.capacity` dentro de la misma
  transacción que inserta, no en la UI.
- `users.role` es la única fuente de rol; la UI solo oculta acciones, el servidor autoriza.
- Email normalizado (trim + minúsculas) en registro, login y reservas: `unique` en SQLite es sensible a
  mayúsculas.
- `users.password_hash` se elimina en la migración `0002`: el hash de credenciales vive en
  `accounts.password` con el formato de better-auth.
- Los usuarios del seed tienen contraseñas de desarrollo solo fuera de producción (ADR-007).
- `check_ins` (F4) tiene una fila por reserva (`UNIQUE(booking_id)`): el check-in es idempotente y
  `checked_in_by` guarda al organizador/admin que lo registró. No hay tabla de tokens: el QR es un
  HMAC sin estado sobre `(booking_id, event_id)` (ADR-014).

## 4. Flujos

**Sesión y autorización (F1).**
`/register` → server action `registerAction` (normaliza email, valida rol `attendee` u `organizer`,
llama a `auth.api.signUpEmail`) → cookie de sesión de 7 días → redirect a `/account`. `/login` →
`loginAction` → `auth.api.signInEmail` → cookie. Logout por server action. `proxy.ts` redirige a
`/login?next=…` si no hay cookie en `/panel`, `/admin` o `/account` (comprobación optimista); la
comprobación real ocurre en cada server action y en las páginas con `getCurrentUser()` /
`requireRole()` / `requirePermission()`.

**Roles y administración (F2.5).**
`/register` siempre crea `attendee` (ignora `role` del form). Un `attendee` pide ser `organizer`
desde `/account` (fila `pending` en `role_requests`, una por vez, cancelable); un `admin` aprueba
(actualiza `users.role`, marca la solicitud y escribe en `audit_log`) o rechaza (sin cambiar rol,
también audita) desde `/admin`. En `/admin` un `admin` también puede cambiar el rol de otros
usuarios (no el propio, y se registra `role_changed`); nunca crea cuentas con contraseña temporal.
El cambio aplica en la siguiente request. La UI oculta acciones según `can(role, permiso)`; el
servidor siempre revalida con `requirePermission`.

**Reserva (asistente/organizador/admin, F3).**
`BookEvent` → server action `createBooking(eventId)` → `requirePermission('booking:create')` → email
normalizado de la cuenta → si el evento ya pasó (`EVENT_PAST`) → INSERT atómico con subconsulta de
cupo (`capacity IS NULL` o confirmadas < cupo) y `UNIQUE(event_id, attendee_email)` → si existía una
cancelada del mismo email la reactiva con UPDATE condicional de cupo → `EVENT_FULL`,
`ALREADY_BOOKED` o reserva confirmada → revalidar y refrescar UI. `cancelBooking(bookingId)` exige
permiso y ownership (`user_id` de la sesión), rechaza ya cancelada o evento pasado
(`BOOKING_ALREADY_CANCELLED`, `CANCEL_NOT_ALLOWED`) y deja la fila `cancelled` (no cuenta para cupo).
`/account` lista «Mis reservas»; `/events/[slug]` muestra confirmadas y estados; `/panel` muestra
confirmados/cupo y el CSV (`/panel/events/[id]/export`, dueño o admin).

**Publicación (organizador).**
Formulario multipart → server action `createEventFromForm(formData)` → `requireRole('organizer','admin')`
→ validar campos → validar mime y tamaño del archivo **antes** de subirlo (F2) → subir a ImageKit →
insertar `events` + `tags` + `agenda` en una transacción. El `organizerId` sale de la sesión: el
formulario no lo acepta y la API HTTP ya no expone `POST` (F1).

**Check-in (organizador dueño o admin, F4).**
`/account` firma un token `v1.<payload>.<hmac>` por reserva confirmada (`signCheckInToken`,
HMAC-SHA256 con `AUTH_SECRET`) y lo muestra como QR. En
`/panel/events/[id]/asistencia` el escáner (`BarcodeDetector`) o la entrada manual por email llaman
a `checkInByToken(eventId, token)` o `checkInByEmail(eventId, email)` →
`requirePermission('attendance:checkin')` + ownership (`event:manage:any` o dueño) → se valida la
firma y el evento (`INVALID_TOKEN`/`WRONG_EVENT`), que la reserva esté `confirmed`
(`BOOKING_CANCELLED`) y la ventana `startsAt..endsAt` o fin del día UTC (`CHECKIN_NOT_STARTED`/
`CHECKIN_CLOSED`) → `INSERT … ON CONFLICT(booking_id) DO NOTHING RETURNING` en `check_ins`; si ya
existía devuelve `alreadyCheckedIn: true` con la hora original. El contacto en vivo es SSE:
`/panel/events/[id]/asistencia/stream` reautoriza en cada conexión y consulta el snapshot cada ~1 s
(`getEventAttendance` → `buildAttendanceBoard`), emitiendo `event: attendance` sólo si cambió; el
cliente actualiza reservados/presentes/ausentes/% sin recargar. El CSV existente llena su columna
`check_in` con los check-ins.

## 5. Errores y estados

- Las server actions devuelven un resultado discriminado (`{ ok: true, data } | { ok: false, code }`) con
  códigos de dominio (`UNAUTHENTICATED`, `FORBIDDEN`, `EVENT_FULL`, `ALREADY_BOOKED`). Los códigos de
  autorización se mapean a HTTP 401/403 cuando salen por un route handler. La UI traduce a español; el log
  del servidor guarda el detalle técnico y nunca se devuelve el `message` del driver a un cliente.
- Cada ruta principal gana `loading.tsx`, `error.tsx` y `not-found.tsx` (hoy no existe ninguno; la página
  de detalle resuelve el 404 a mano).

## 6. Mapa de rutas

| Ruta | Fase | Qué hace |
| --- | --- | --- |
| `/` | F0 / F3.7 | Home vitrina: hero en español, buscador, hasta 6 **próximos** eventos y «Ver todos los eventos» |
| `/events` | F3.7 | Catálogo: búsqueda `q`, filtros `tag`/`mode`, Próximos/Pasados, paginación de 9 y badges de disponibilidad |
| `/events/[slug]` | F0 / F3 | Detalle del evento y tarjeta de reserva con contador real (F3); link «Gestionar evento» para dueño/admin (F3.5) |
| `/register`, `/login` | F1 | Alta (siempre `attendee`) e inicio de sesión |
| `/account` | F1 / F2.5 / F3 / F4 | Cuenta: nombre, email, rol, solicitud de rol de organizador (F2.5), «Mis reservas» con cancelación (F3) y «Ver mi QR» firmado (F4) |
| `/panel/**` | F2 / F3.7 | Tablero paginado (10) con KPIs globales en SQL y CRUD de eventos propios (lista con stats/ocupación) |
| `/panel/events/[id]` | F3.5 | Gestión del evento: KPIs, barra de ocupación, tabla de reservas y export CSV (dueño o admin) |
| `/panel/events/[id]/export` | F3 | Descarga CSV de reservas del evento (dueño o admin), con columna `check_in` |
| `/panel/events/[id]/asistencia` | F4 | Asistencia en vivo (dueño o admin): escáner QR, fallback email, tablero y tabla (SSE) |
| `/panel/events/[id]/asistencia/stream` | F4 | Stream SSE autenticado con snapshot de asistencia (~1 s, sólo cambios) |
| `/admin/**` | F2.5 | Administración: solicitudes de rol, usuarios y auditoría (solo `admin`) |
| `/api/auth/[...all]` | F1 | Handler HTTP de better-auth |
| `/api/events`, `/api/events/[slug]` | F0 | API pública de solo lectura (`POST` retirado en F1) |
