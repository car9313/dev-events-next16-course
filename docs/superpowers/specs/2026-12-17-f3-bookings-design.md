# F3 — Reservas: diseño

> **Fecha:** 2026-12-17 · **Estado:** aprobado (F3.1–F3.8 recomendadas por el agente, aceptadas por el
> usuario) · **Rama:** `feat/f3-bookings` desde `dev` (`5e5adab`)

## 1. Intención y por qué

Hoy reservar es un mock: `BookEvent` pide un email, muestra «Thank you for signing up!» y no guarda
nada; el contador de `/events/[slug]` está fijo en 10. La tabla `bookings` existe desde F0 pero nadie
la usa. F3 cierra el flujo **publicar → reservar → saber quién vino**: reserva con sesión, control de
cupo atómico, sin duplicados, cancelación propia, rebook y export CSV para el organizador; además
arregla los estados de UI (confirmada, duplicada, llena, evento pasado).

## 2. Decisiones aprobadas

- **F3.1 — Reserva con sesión (P11).** Cualquier cuenta logueada (`attendee`, `organizer`, `admin`)
  puede reservar; el email sale de la cuenta (no se escribe). Sin sesión se invita a iniciar sesión.
  `bookings` suma `user_id` (FK nullable a `users` para evitar `ADD COLUMN NOT NULL` en SQLite; la app
  lo setea siempre) + índice por usuario; se mantiene `UNIQUE(event_id, attendee_email)`. Descartado:
  invitado por email (sin verificación, cancelación débil, spam).
- **F3.2 — Cupo y concurrencia.** `createBooking` valida y escribe con **sentencias SQL atómicas**
  (subconsulta de cupo dentro del `INSERT … SELECT` / `UPDATE … WHERE`): dos peticiones por el último
  lugar no pueden pasar ambas, y el `UNIQUE` de `(event_id, attendee_email)` se mapea a
  `ALREADY_BOOKED`. `capacity null` = sin límite. Emails normalizados (trim + minúsculas).
  Ruling: se prefiere la sentencia atómica a un `BEGIN` explícito porque libSQL en memoria/single
  connection no tolera transacciones concurrentes anidadas y la garantía de cupo es la misma; el test
  de carrera de dos usuarios por el último lugar lo prueba.
- **F3.3 — Eventos pasados.** No se reserva ni se cancela si `startsAt < ahora`
  (`EVENT_PAST`, `CANCEL_NOT_ALLOWED`, 409). Los 6 eventos del seed pasan a fechas 2027 para que la
  demo tenga eventos futuros.
- **F3.4 — Cancelar y rebook.** Solo el dueño de la reserva cancela su reserva confirmada (pasa a
  `cancelled` y libera cupo); cancelar una ya cancelada → 409. Volver a reservar reactiva la misma
  fila (`cancelled → confirmed`) si hay cupo. El admin no cancela reservas ajenas.
- **F3.5 — UI en español en lo que F3 toca.**
  - Detalle `/events/[slug]`: contador real de confirmadas y cupo; tarjeta de reserva con estados
    (sin sesión → CTA login; puede reservar → botón «Reservar mi plaza» con el email de la cuenta;
    confirmada → «Tu plaza está confirmada» + «Cancelar reserva»; llena → «No quedan plazas»;
    pasada → «Este evento ya pasó»).
  - `/account`: sección **«Mis reservas»** con eventos propios, estado, link al detalle, cancelar si
    corresponde (evento futuro y confirmada) y estado vacío con CTA.
  - `/panel`: cada evento muestra confirmados / cupo (o solo confirmados si es sin límite) y un link
    «Exportar CSV» (dueño o admin).
- **F3.6 — Export CSV.** Route Handler `GET /panel/events/[id]/export` (descarga directa), protegido
  por sesión y ownership (dueño o admin; 401/403 JSON si no). Columnas:
  `nombre,email,estado,fecha_reserva,check_in` (join a `users` y `check_ins`), incluye canceladas,
  orden por fecha de reserva ascendente. BOM UTF-8, comillas/comas/saltos escapados y neutralización
  de fórmulas (`=`, `+`, `-`, `@`); `Content-Type: text/csv; charset=utf-8`,
  `Content-Disposition: attachment; filename="reservas-<slug>.csv"`. El armado del CSV es un helper
  puro testeable (`lib/bookings/csv.ts`).
- **F3.7 — Permisos.** Se agregan a la matriz `booking:create` y `booking:cancel` concedidos a los tres
  roles. Las cancelaciones verifican que la reserva sea del usuario de la sesión.
- **F3.8 — Tests y alcance.** Tests de servidor en Node contra base real en memoria (cupo lleno,
  `capacity null`, duplicado, carrera por el último lugar, evento pasado, cancelación propia/ajena,
  rebook, conteos, CSV con escape/fórmulas/permisos); verificación manual en navegador/curl; sin
  Testing Library/Playwright (ADR-009). Check-in queda en F4 (la columna del CSV sale vacía por
  ahora) y no hay emails transaccionales.

## 3. Archivos

- `lib/db/schema.ts` (+ migración `0004`), `lib/auth/permissions.ts`, `lib/auth/permissions.test.ts`.
- `lib/bookings/csv.ts` + `lib/bookings/csv.test.ts`.
- `lib/actions/booking.actions.ts` (`createBooking`, `cancelBooking`, `getMyBookings`,
  `getMyBookingForEvent`, `getConfirmedBookingCount`, `getConfirmedBookingCounts`,
  `exportEventBookingsCsv`, wrappers `createBookingAction`/`cancelBookingAction`) + tests.
- `app/panel/events/[id]/export/route.ts`.
- `components/BookEvent.tsx`, `components/CancelBookingButton.tsx`, `app/events/[slug]/page.tsx`,
  `app/account/page.tsx`, `app/panel/page.tsx`.
- `lib/db/seed.ts` (fechas 2027), docs (`docs/01-adr-stack.md` ADR-012, `docs/02-arquitectura.md`,
  `docs/03-plan-fases.md`, `docs/04-usuarios-y-roles.md`, `AGENTS.md`, `README.md`,
  `odd/tasks/f3-bookings.md`).
