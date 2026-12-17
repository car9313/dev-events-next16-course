# Feature: F3 — Reservas

**Estado:** completada · **Inicio:** 2026-12-17 · **Cierre:** 2026-12-17 · **Plan:** `docs/03-plan-fases.md` §6
**Diseño:** `docs/superpowers/specs/2026-12-17-f3-bookings-design.md`
**Plan paso a paso:** `docs/superpowers/plans/2026-12-17-f3-bookings.md`

## Decisiones aprobadas por el usuario (2026-12-17)

- **F3.1 (P11):** reserva con sesión obligatoria; cualquier cuenta logueada reserva con el email de su
  cuenta; `bookings.user_id` nullable + índice; `UNIQUE(event_id, attendee_email)` se mantiene.
- **F3.2:** cupo atómico en SQL (INSERT/UPDATE condicional); `capacity null` sin límite; duplicado →
  `ALREADY_BOOKED`; emails normalizados.
- **F3.3:** no reservar ni cancelar eventos ya empezados; seed de eventos pasa a 2027.
- **F3.4:** cancelación solo de reserva propia; rebook reactiva la misma fila; el admin no cancela
  reservas ajenas.
- **F3.5:** UI en español en detalle (`/events/[slug]`), «Mis reservas» en `/account` y confirmados/cupo
  + export en `/panel`.
- **F3.6:** CSV en `GET /panel/events/[id]/export` (dueño/admin), columnas
  `nombre,email,estado,fecha_reserva,check_in`, BOM, escape y anti-fórmulas.
- **F3.7:** permisos `booking:create` / `booking:cancel` para los tres roles.
- **F3.8:** tests Node contra base en memoria + verificación manual; sin Testing Library/Playwright.

## Tasks

| ID | Tarea | Commit |
| --- | --- | --- |
| T1 | Schema `bookings.user_id` + índice (migración `0004`), permisos `booking:create/cancel`, `booking.actions.ts` con `createBooking` atómico y tests de cupo/carrera/duplicado | `1097c68` |
| T2 | `cancelBooking` con ownership y evento no iniciado; rebook reactiva la misma fila; tests | `34fce7f` |
| T3 | Contadores, `getMyBookings`/`getMyBookingForEvent`, CSV puro con escape/anti-fórmulas, `exportEventBookingsCsv` y Route Handler `export`; tests | `edb4f0e` |
| T4 | UI detalle (`BookEvent` + `CancelBookingButton`), «Mis reservas» en `/account`, confirmados/cupo + CSV en `/panel`, seed a 2027, docs y gate | cierre |

## Log

- **(2026-12-17, agente)** Arranque: PR #9 (F2.5) fusionado a `dev` (`5e5adab`), rama
  `feat/f3-bookings` creada desde `dev`. Diseño y plan escritos en el orden del plan de fases.
- **(2026-12-17, agente)** T1–T3 con TDD. Rulings: (1) el cupo se controla en la misma sentencia SQL
  condicional (`INSERT … SELECT` / `UPDATE … WHERE`) en vez de un `BEGIN` explícito: en libSQL una
  sola conexión no tolera transacciones concurrentes y la garantía de atomicidad es equivalente; el
  test de carrera (`Promise.all` de dos usuarios por cupo 1) devuelve una `ok` y una `EVENT_FULL`
  con una sola fila; (2) el rebook reactiva la fila `cancelled` existente (respeta el `UNIQUE` y
  conserva el histórico); (3) `user_id` queda nullable por la limitación de `ALTER TABLE ADD COLUMN
  NOT NULL` en SQLite y la app lo setea siempre.
- **(2026-12-17, agente)** T4: UI en español en detalle y `/account`; en el detalle el contador de
  confirmadas y los estados de la tarjeta se calculan en el servidor; el client usa `useActionState`
  + `router.refresh()` y `key` por estado de reserva para reiniciar el estado tras cancelar. El
  `Date.now()` que marcó el linter de pureza de React se movió a `isEventPast()` en `lib/datetime.ts`.
  Seed a 2027; también se actualizaron las fechas de los 6 eventos del seed en la base local (se
  conservó «Evento de Prueba» del usuario). Verificación manual con `next start -p 3100` + curl:
  detalle sin sesión (CTA login, contador 1/2), con reserva (confirmada + cancelar), `/account`
  («Mis reservas»), evento pasado («Este evento ya pasó»), `/panel` (reservas + Exportar CSV),
  CSV con `Content-Type`/`Content-Disposition`, BOM, fila `Test Booking` y check_in vacío; export
  sin cookie redirige por proxy (307), attendee 403, admin 200. Datos temporales borrados y base
  devuelta a sus 4 usuarios / 7 eventos (0 bookings). `pnpm verify` exit 0: 14 archivos / 167 tests.
