# F4 — Plan de implementación: check-in QR y asistencia en vivo

> **Fecha:** 2026-12-18 · **Diseño:** `docs/superpowers/specs/2026-12-18-f4-checkin-qr-asistencia-design.md`
> **Rama:** `feat/f4-checkin-qr` · **Gate:** `pnpm verify`

## Task 1 — Dominio de check-in (TDD)

**Archivos:** `lib/auth/secret.ts`, `lib/checkin/token.ts`, `lib/checkin/window.ts`,
`lib/checkin/qr.ts`, `lib/checkin/attendance.ts`, `lib/auth/permissions.ts`, tests de cada uno,
`lib/auth/auth.ts`.

1. `lib/auth/secret.test.ts` (si hace falta) y mover `resolveSecret` a `resolveAuthSecret` en
   `lib/auth/secret.ts`; `auth.ts` lo importa sin cambiar comportamiento (fallback dev, error en
   prod runtime, permitido en `PHASE=phase-production-build`).
2. Escribir primero los tests:
   - `token.test.ts`: roundtrip con booking/event; token no es el id; alterar payload/firma falla;
     secreto distinto falla; basura/ vacío falla; evento esperado distinto → `wrong_event`; el
     payload no se puede reutilizar con otra versión.
   - `window.test.ts`: antes de `startsAt` → `not_started`; en `startsAt` → `open`; con `endsAt`
     dentro → `open`, pasado `endsAt` → `closed`; sin `endsAt`: mismo día UTC 23:59:59.999 `open`,
     00:00 del día siguiente `closed`; evento que cruza medianoche usa `endsAt`.
   - `qr.test.ts`: `buildQrGraphic` devuelve `size > 0` y `path` con módulos; determinista; textos
     distintos → paths distintos; `buildQrSvg` es `<svg ...>` con `viewBox` y sin el texto plano;
     texto vacío lanza.
   - `attendance.test.ts`: counts excluyen canceladas de reservados/ausentes; presentes sólo
     confirmadas con check-in; `attendancePercent` redondeado y `null` sin reservadas; estado de
     ventana; rows con ISO/null.
3. `permissions.test.ts`: agregar `attendance:checkin` (attendee false, organizer true, admin
   true dentro del loop existente; `permissionsFor('attendee')` no cambia).
4. Implementar mínimo hasta verde y typecheck.

**Check:** `pnpm test lib/checkin lib/auth/permissions.test.ts && pnpm typecheck`
**Commit:** `feat(checkin): add signed QR token, time window, QR matrix and attendance snapshot domain`

## Task 2 — Acciones, autorización y SSE

**Archivos:** `lib/actions/checkin.actions.ts`, `lib/actions/checkin.actions.test.ts`,
`app/panel/events/[id]/asistencia/stream/route.ts`, `lib/auth/permissions.ts`.

1. `checkin.actions.test.ts` (SQLite en memoria + migraciones, mock guards como en
   `booking.actions.test.ts`, mock `next/cache`): auth 401/403/ajeno, admin permitido;
   `checkInByToken` éxito con ventana abierta (evento iniciado y `endsAt` futuro) y fila
   `check_ins` con `checked_in_by`; doble escaneo → `alreadyCheckedIn: true` y una sola fila,
   misma hora; `Promise.all` dos check-ins simultáneos → una fila y ambos ok; antes de empezar
   `CHECKIN_NOT_STARTED`; después de cerrar `CHECKIN_CLOSED` (con y sin `endsAt`); cancelada
   `BOOKING_CANCELLED`; token inválido `INVALID_TOKEN`; token de otro evento `WRONG_EVENT`;
   `checkInByEmail` normaliza email, inválido `INVALID_EMAIL`, inexistente 404, cancelada, doble;
   `getEventAttendance` devuelve snapshot autorizado y rechaza ajeno/attendee/sin sesión.
2. Implementar `lib/actions/checkin.actions.ts`:
   - `authorizeEvent` con `requirePermission('attendance:checkin')` + ownership/admin.
   - `checkInByToken`, `checkInByEmail`, núcleo `performCheckIn` con
     `onConflictDoNothing({ target: checkIns.bookingId }).returning(...)`, ventana
     `getCheckInAvailability`, `revalidatePath` en éxito.
   - `getEventAttendance` (auth + query + `buildAttendanceBoard`).
3. SSE `app/panel/events/[id]/asistencia/stream/route.ts`:
   - GET async params; `getEventAttendance`; 401/403/404 JSON si falla.
   - Stream SSE con snapshot inicial, ticks secuenciales de 1 s con comparación JSON, heartbeat
     `: ping` cada 15 s, limpieza por abort/cancel; headers correctos; `dynamic='force-dynamic'`.
4. Tests verdes y typecheck.

**Check:** `pnpm test lib/actions/checkin.actions.test.ts && pnpm typecheck`
**Commit:** `feat(checkin): add authorized check-in actions and live SSE attendance stream`

## Task 3 — UI, rutas y documentación

**Archivos:** `components/QrCode.tsx`, `components/panel/CheckInScanner.tsx`,
`components/panel/AttendanceBoard.tsx`, `app/account/page.tsx`,
`app/panel/events/[id]/asistencia/page.tsx`, `app/panel/events/[id]/page.tsx`,
`app/panel/page.tsx`, docs.

1. `QrCode.tsx`: SVG accesible; `app/account/page.tsx`:
   - firma token por reserva confirmada; `<details>` «Ver mi QR» con `<QrCode>` cuando la ventana
     no está cerrada; hints según `getCheckInAvailability`; se mantiene la cancelación sólo
     `attendee` antes de `startsAt`; corregir enlace vacío a `/events`.
2. `CheckInScanner.tsx`:
   - detección de `BarcodeDetector`; cámara con `getUserMedia({ facingMode: { ideal: 'environment' }
     })`; loop 250 ms con dedupe temporal (~2 s) y sin llamadas solapadas; limpieza de tracks al
     detener/desmontar; avisos de falta de soporte/permiso; fallback manual email; resultados
     accesibles (`role="status"`/`role="alert"`), botones deshabilitados pendientes.
3. `AttendanceBoard.tsx`:
   - props `initial` y `eventId`; `EventSource` al stream; `onopen` «En vivo», `onerror`
     «Reconectando…»; cleanup; tarjetas reservados/presentes/ausentes/% asistencia; estado de
     ventana; tabla actualizada; `aria-live` en estado.
4. `app/panel/events/[id]/asistencia/page.tsx`:
   - `requireRole(['organizer','admin'])` con redirects (login/panel); `getEventAttendance`;
     `notFound()` si falla por ajeno/inexistente; header volver a gestión/panel, título, link CSV;
     layout responsive escáner + tablero.
5. Links en `/panel/events/[id]` («Asistencia en vivo», hint de presentes) y en `/panel`
   («Asistencia» por fila).
6. Docs:
   - `docs/01-adr-stack.md` ADR-014 (token HMAC, ventana 1A, fallback email, `qrcode-generator`,
     SSE con polling a BD, permiso `attendance:checkin`).
   - `docs/02-arquitectura.md`: flujo de check-in detallado, mapa de rutas
     `/panel/events/[id]/asistencia` + `/stream`, permiso en matriz/notas.
   - `docs/03-plan-fases.md`: F3.7 fusionada a `dev` (`c3fb0b1`), F4 completada con enlaces y
     bitácora; estado de la tabla.
   - `docs/04-usuarios-y-roles.md`: QR en `/account` (asistente), check-in/asistencia para dueño y
     admin, matriz con `attendance:checkin`, sección 2.5 actualizada, límites.
   - `AGENTS.md`, `README.md`: estado F4 completada, mención de check-in/asistencia y dependencia.
   - `odd/tasks/f4-checkin-qr.md`: log y verificación.
7. Gate `pnpm verify` y verificación manual:
   - `pnpm verify`.
   - `next start -p 3100` (con AUTH_SECRET de prueba) y curl: `/account` con attendee muestra QR;
     `/panel/events/[id]/asistencia` organizer 200; attendee/ajeno 403/notFound; stream SSE recibe
     `event: attendance`; insertar check-in en SQLite y ver el segundo snapshot en < 2 s; doble
     check-in no duplica; CSV incluye `check_in`. Limpiar datos temporales/sesiones y detener
     servidor; no tocar datos del usuario.
8. Commit y push de la rama; PR a `dev`; esperar CI.

**Check:** `pnpm verify` en verde + verificación manual registrada en la bitácora.
