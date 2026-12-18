# F4 — Check-in por QR y asistencia en vivo

**Estado:** completada · **Inicio:** 2026-12-18 · **Cierre:** 2026-12-18 · **Plan:** `docs/03-plan-fases.md` §7

## Tasks

| ID | Tarea | Commit |
| --- | --- | --- |
| T1 | Dominio: token HMAC, ventana 1A, QR (`qrcode-generator`), snapshot de asistencia, permiso `attendance:checkin` | `5f510ea` |
| T2 | Acciones `checkInByToken`/`checkInByEmail`/`getEventAttendance`, ownership/admin, SSE stream | `3a8d2e2` |
| T3 | UI `/account` QR, `/panel/events/[id]/asistencia` (escáner + tablero), links panel, docs, gate y verificación manual | cierre |

## Log

- **(2026-12-18, agente)** Flujo: brainstorming con el usuario; respuestas **1A** (check-in desde
  `startsAt` hasta `endsAt`; sin fin, hasta fin del día UTC), **2A** (fallback por email), **3 sí**
  (`qrcode-generator`), **4A** (ruta dedicada `/panel/events/[id]/asistencia`). PR #12 (F3.7)
  fusionado a `dev` (`c3fb0b1`); rama `feat/f4-checkin-qr` creada. `qrcode-generator@2.0.4`
  agregado. Diseño y plan escritos.
- **(2026-12-18, agente)** T1 con TDD: tests primero (fallo) y luego implementación:
  `resolveAuthSecret` extraído a `lib/auth/secret.ts`; `token.ts` HMAC-SHA256 payload `v1` con
  `timingSafeEqual` y `wrong_event`; `window.ts` ventana 1A inclusive con fin de día UTC; `qr.ts`
  matriz `qrcode-generator` y path SVG propio; `attendance.ts` snapshot con counts/porcentaje/null;
  permiso `attendance:checkin` en organizer/admin. 25 tests de dominio/permisos verdes.
- **(2026-12-18, agente)** T2 con TDD: `lib/actions/checkin.actions.ts` con `authorizeEvent`
  (permiso + ownership/admin), `checkInByToken`/`checkInByEmail` (token inválido/ajeno, cancelada,
  ventana, `ON CONFLICT DO NOTHING RETURNING`, `alreadyCheckedIn`), `getEventAttendance`; stream SSE
  en `app/panel/events/[id]/asistencia/stream/route.ts` con snapshot inicial, tick secuencial ~1 s,
  sólo cambios, heartbeat y limpieza; alias `@` agregado a `vitest.config.ts` para probar el route
  handler real. 21 tests de acciones/SSE verdes (incluye doble escaneo, concurrencia y actualización
  del stream en < 2 s).
- **(2026-12-18, agente)** T3 UI y docs: `QrCode.tsx`; `/account` con «Ver mi QR» para reservas
  confirmadas con ventana no cerrada e hints por estado; `CheckInScanner.tsx` (`BarcodeDetector` +
  `getUserMedia`, dedupe 3 s, limpieza, fallback manual email, avisos accesibles);
  `AttendanceBoard.tsx` (`EventSource`, «En vivo»/«Reconectando…», tarjetas y tabla);
  `/panel/events/[id]/asistencia` (dueño/admin, redirects/notFound); links «Asistencia en vivo» y
  «Asistencia» en gestión y `/panel`; hint de presentes. Docs: ADR-014, `02-arquitectura` (flujo y
  rutas), `03-plan-fases` (F3.7 fusionada, F4 completada), `04-usuarios-y-roles` (QR, check-in,
  matriz), `AGENTS.md` y `README.md`.
- **(2026-12-18, agente)** Gate final `pnpm verify` → **exit 0**: typecheck, lint, **21 archivos de
  test / 233 tests**, build (rutas `/panel/events/[id]/asistencia` y `.../stream` presentes).
- **(2026-12-18, agente)** Verificación manual con `next start -p 3100` + `curl`: alta temporal de
  attendee vía better-auth, evento temporal del seed organizer con ventana abierta (`now-5m` a
  `now+2h`) y reserva confirmada. `/account` (attendee) 200 con «Ver mi QR», `aria-label="Código QR
  de tu reserva para F4 Check-in Manual"`, SVG `viewBox="0 0 57 57"` y «Mostrá este QR».
  `/panel/events/[id]/asistencia` (organizer) 200 con «Registrar llegada», «Tablero de asistencia»,
  Reservados/Presentes/Ausentes y «Exportar CSV». Attendee en la ruta de asistencia no ve el escáner
  (redirige a `/panel` → «Acceso denegado»); stream anónimo → 307 a `/login?next=…`. SSE con
  `curl -N` + cookie del organizer: snapshot inicial `"reserved":1,"present":0,"absent":1` y, tras
  insertar un check-in, segundo `event: attendance` con `"present":1,"absent":0` (~1 s después).
  CSV con `check_in=2026-12-18T15:49:26.339Z`; `/panel/events/[id]` mostró «1 presentes» y `/panel`
  el link «Asistencia en vivo de F4 Check-in Manual». Datos temporales, cookies y sesiones
  eliminados; base de vuelta a 4 usuarios / 8 eventos / 1 reserva / 0 check-ins del usuario; proceso
  temporal de 3100 detenido.
