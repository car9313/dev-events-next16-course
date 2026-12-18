# F4 — Check-in por QR y asistencia en vivo

**Estado:** en curso · **Inicio:** 2026-12-18 · **Plan:** `docs/03-plan-fases.md` §7

## Tasks

| ID | Tarea | Commit |
| --- | --- | --- |
| T1 | Dominio: token HMAC, ventana 1A, QR (`qrcode-generator`), snapshot de asistencia, permiso `attendance:checkin` | pendiente |
| T2 | Acciones `checkInByToken`/`checkInByEmail`/`getEventAttendance`, ownership/admin, SSE stream | pendiente |
| T3 | UI `/account` QR, `/panel/events/[id]/asistencia` (escáner + tablero), links panel, docs, gate y verificación manual | pendiente |

## Log

- **(2026-12-18, agente)** Flujo: brainstorming con el usuario; respuestas **1A** (check-in desde
  `startsAt` hasta `endsAt`; sin fin, hasta fin del día UTC), **2A** (fallback por email), **3 sí**
  (`qrcode-generator`), **4A** (ruta dedicada `/panel/events/[id]/asistencia`). PR #12 (F3.7)
  fusionado a `dev` (`c3fb0b1`); rama `feat/f4-checkin-qr` creada. `qrcode-generator@2.0.4`
  agregado. Diseño y plan escritos.
