# 02 — Arquitectura

> **Fecha:** 2026-12-11 · Describe el estado **objetivo** del repo. Lo que todavía no existe está marcado
> con su fase (`F0`, `F1`…). Las decisiones detrás están en [`01-adr-stack.md`](01-adr-stack.md).

---

## 1. Stack

| Capa | Tecnología | Notas |
| --- | --- | --- |
| Framework | Next.js 16 (App Router, React Server Components) | Route handlers solo para consumo externo (ADR-003) |
| UI | React 19 + Tailwind v4 + shadcn/ui (`new-york`) + lucide | Tokens en `app/globals.css` |
| Estado cliente | React (`useState`/`useTransition`); sin store global por ahora | Se evalúa si F4 lo necesita |
| Datos | SQLite/libSQL + Drizzle ORM | `lib/db/`, migraciones en `drizzle/` (ADR-001) |
| Producción de datos | Turso | `TURSO_DATABASE_URL` (ADR-006) |
| Auth | `better-auth` con email + contraseña, roles | F1 (ADR-005) |
| Imágenes | ImageKit | Validación de mime y tamaño antes de subir (F2) |
| Fuentes | `next/font/local`, self-hosted | ADR-002 |
| Tests | Vitest + Testing Library; Playwright para el flujo de check-in | F0/F5 |
| Calidad | `pnpm verify` en CI (GitHub Actions) | F0 |

## 2. Capas y regla de dependencia

```
app/            rutas RSC, layouts, route handlers      →  lib/actions, components
components/     presentación, sin acceso a datos         →  lib/utils (tipos)
lib/actions/    casos de uso: validan, autorizan, persisten
lib/db/         schema Drizzle + cliente libSQL
lib/            utilidades transversales (utils, imagen)
```

Regla: **una sola dirección**. `components/` nunca importa `lib/db/` ni `lib/actions/`; los datos
entran por props desde la página. `lib/actions/` es la única puerta a la base.

## 3. Modelo de datos

```sql
users (
  id            text primary key,
  email         text not null unique,
  name          text not null,
  role          text not null check (role in ('attendee','organizer','admin')),
  password_hash text,                    -- null en usuarios creados por seed
  created_at    integer not null         -- epoch ms
);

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
  no se pueden ordenar ni comparar.
- `slug` es `not null unique`: hoy es `unique` pero opcional, y dos documentos sin slug colisionan.
- `tags` y `agenda` salen del array embebido a tablas propias: se pueden filtrar y ordenar por SQL.
- El cupo se controla contando reservas `confirmed` contra `events.capacity` dentro de la misma
  transacción que inserta, no en la UI.

## 4. Flujos

**Reserva (asistente).**
`BotonReserva` → server action `createBooking(eventId, email)` → validar sesión/email → abrir transacción
→ contar reservas confirmadas → si `capacity` alcanzado, error de dominio (`EVENT_FULL`) → insertar
`bookings` (el unique decide si ya existía) → revalidar la ruta.

**Publicación (organizador).**
Formulario multipart → server action `createEvent(formData)` → `requireRole('organizer','admin')` →
validar mime y tamaño del archivo **antes** de subirlo → subir a ImageKit → insertar `events` + `tags` +
`agenda` en una transacción.

**Check-in (organizador).**
Escaneo de QR con el `booking.id` firmado → server action `checkIn(bookingId)` → `requireRole` →
insertar en `check_ins` (el `unique` sobre `booking_id` hace la operación idempotente) → emitir evento
al tablero por SSE → el tablero recalcula reservados/presentes.

## 5. Errores y estados

- Las server actions devuelven un resultado discriminado (`{ ok: true, data } | { ok: false, code }`) con
  códigos de dominio (`EVENT_FULL`, `ALREADY_BOOKED`, `FORBIDDEN`). La UI traduce a español; el log del
  servidor guarda el detalle técnico.
- Cada ruta principal gana `loading.tsx`, `error.tsx` y `not-found.tsx` (hoy no existe ninguno; la página
  de detalle resuelve el 404 a mano).

## 6. Lo que se retira

| Elemento | Motivo |
| --- | --- |
| `database/event.model.ts`, `database/booking.model.ts` | Reemplazados por `lib/db/schema.ts` (ADR-001) |
| `lib/mongoose.ts` | Sin Mongo no hay conexión que cachear |
| `lib/constants.ts` (eventos hardcodeados) | Segunda fuente de verdad; pasa a `lib/db/seed.ts` |
| `next.config.ts` → `typescript.ignoreBuildErrors` | Oculta errores que `tsc` sí ve y hoy no reporta ninguno |
| `package-lock.json` | El proyecto usa pnpm |
| `NEXT_PUBLIC_BASE_URL` | Eliminado por ADR-003 |
