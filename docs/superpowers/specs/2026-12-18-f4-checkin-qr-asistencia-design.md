# F4 — Check-in por QR y asistencia en vivo: diseño

> **Fecha:** 2026-12-18 · **Fase:** F4 · **Rama:** `feat/f4-checkin-qr` (desde `dev` con F3.7 fusionada en
> `c3fb0b1`) · **Decisiones confirmadas por el usuario:** ventana 1A, fallback 2A, dependencia QR sí,
> pantalla dedicada 4A.

## 1. Objetivo y criterios de aceptación

- **HU-4:** como organizador quiero registrar la llegada de un asistente escaneando su QR y ver la
  asistencia en vivo.
- **Criterios:**
  1. Un QR firmado por reserva permite hacer check-in en **menos de 5 s** desde que se escanea.
  2. **Escanear dos veces la misma reserva no duplica ni rompe**: devuelve «ya registrado» con la
     hora original; hay una sola fila en `check_ins` (`UNIQUE(booking_id)`).
  3. El tablero refleja el check-in en **menos de 2 s sin recargar** (SSE) y muestra reservados,
     presentes, ausentes y % de asistencia.
  4. La exportación CSV y la tabla de gestión ya incluyen la columna `check_in` (F3 la dejó
     preparada); al hacer check-in se llena sola.

## 2. Alcance

**Dentro:**
- QR firmado por reserva confirmada, visible en `/account` («Ver mi QR» desplegable).
- Pantalla `/panel/events/[id]/asistencia` (dueño del evento o `admin`): escáner con cámara
  (`BarcodeDetector`) + fallback manual por **email** + tablero vivo + tabla de asistentes.
- Stream SSE autenticado en `/panel/events/[id]/asistencia/stream`.
- Permiso nuevo `attendance:checkin` (organizer y admin; attendee no).
- Links «Asistencia» desde `/panel` y `/panel/events/[id]`.

**Fuera:** check-in por invitado sin cuenta (no existe), validación de identidad con documento,
impresión de acreditaciones, expulsión de check-ins, QR rotativo/anti-captura, app nativa, y
WebSockets. El deploy (SSE en serverless) se evalúa en F5; local corre en un proceso Node.

## 3. Decisiones y alternativas

| Tema | Decisión | Alternativas descartadas |
| --- | --- | --- |
| Token QR | **HMAC-SHA256 con `AUTH_SECRET`** sobre payload `v1` `{v,b,e}` (bookingId + eventId) en base64url; firma en tiempo constante. Sin cambios de schema. | `booking.id` desnudo (adivinable, sin evento); token aleatorio en tabla (requiere migración y rotación). |
| Ventana (1A) | Abre en `startsAt`; cierra en `endsAt` si existe; si no hay `endsAt`, al final del día UTC de `startsAt` (23:59:59.999). Inclusive en ambos bordes. Fuera de ventana: 409 con código y mensaje claros. | Sin restricción (permitiría check-in meses antes y cancelar después); ventana configurable (más parámetros sin pedido). |
| Fallback (2A) | Email del asistente normalizado + búsqueda de reserva confirmada del evento; mismo check-in idempotente. | Tipear el token largo (impráctico); sólo lista de reservas (se agrega además como tabla visible). |
| Generar QR | Dependencia `qrcode-generator` (MIT, sin dependencias transitivas; 2.0.4) para la matriz; el SVG lo arma la app (sin `dangerouslySetInnerHTML`). | Codificador propio (complejo, riesgoso); API externa (rompe local/offline y privacidad). |
| Pantalla (4A) | Ruta dedicada `/panel/events/[id]/asistencia`: escáner + KPIs en vivo + tabla. | Incrustar todo en `/panel/events/[id]` (pantalla de gestión más cargada). |
| Tiempo real | **SSE** en route handler autenticado; el stream consulta la base cada ~1 s y emite un snapshot sólo si cambió (comparación JSON), con heartbeat cada ~15 s. | Bus en memoria (server action y route handler pueden no compartir módulo en Next); polling del cliente (más requests); WebSocket (no soportado en el runtime de Next). |
| Escaneo | `BarcodeDetector` nativo + `getUserMedia` (cámara trasera ideal). Si no existe o falla el permiso: mensaje claro y fallback email. | Librería de decodificación (pesada, sin necesidad para el alcance); subir foto del QR (extra). |
| Autorización | Permiso `attendance:checkin`; además ownership del evento (dueño o `event:manage:any`/admin). El email del QR identifica la reserva, no autentica al asistente. | `requireRole` suelto sin ownership (un organizer podría tocar eventos ajenos). |

## 4. Modelo de datos

Sin migración: `check_ins` ya existe en `0000`:

```
check_ins (
  id text primary key,
  booking_id text not null unique references bookings(id) on delete cascade,
  checked_in_at integer not null,
  checked_in_by text not null references users(id)
)
```

Reglas:
- Filas de `check_ins` **sólo** para reservas `confirmed` dentro de la ventana.
- `UNIQUE(booking_id)` + `INSERT … ON CONFLICT(booking_id) DO NOTHING RETURNING id`: si no inserta,
  ya existía → `alreadyCheckedIn: true` (se devuelve la fila original, sin sobreescribir hora/actor).
- Una reserva `cancelled` no admite check-in (`BOOKING_CANCELLED`, 409).
- Eventos pasados sin `endsAt`: la ventana cierra el mismo día UTC a las 23:59:59.999.

## 5. Dominio puro

- `lib/auth/secret.ts` → `resolveAuthSecret()`: la lógica que hoy está en `auth.ts` (fallback dev,
  obligatorio en runtime de producción, permitido en `phase-production-build`). La usan better-auth y
  la firma del QR.
- `lib/checkin/token.ts`:
  - `signCheckInToken({ bookingId, eventId }, secret?)` → `v1.<payload>.<sig>`.
  - `verifyCheckInToken(token, expectedEventId?, secret?)` →
    `{ ok: true, payload } | { ok: false, reason: 'invalid' | 'wrong_event' }`.
  - Payload JSON `{ v: 1, b: bookingId, e: eventId }`; base64url; firma HMAC-SHA256 base64url;
    comparación con `timingSafeEqual`; límite de largo; nunca lanza ante input raro.
- `lib/checkin/window.ts`: `getCheckInWindow(startsAt, endsAt)`, `getCheckInAvailability(startsAt,
  endsAt, now)` → `'not_started' | 'open' | 'closed'`; sin `endsAt`, cierre = fin del día UTC.
- `lib/checkin/qr.ts`: `buildQrGraphic(text)` → `{ size, path }` usando `qrcode-generator`
  (corrección M, margen 4, path `Mx yh1v1h-1z` para módulos oscuros) y `buildQrSvg(text)`.
- `lib/checkin/attendance.ts`: `buildAttendanceBoard({ event, bookings, now })` →
  `EventAttendance` con `event`, `counts` (`reserved` = confirmadas; `present` = confirmadas con
  `checkedInAt`; `absent = reserved - present`; `cancelled`; `attendancePercent` redondeado o `null`
  si no hay reservadas), `window` (`state`, `opensAt`, `closesAt` ISO) y `bookings` con
  `checkedInAt` ISO o `null`.

## 6. Server actions y autorización

`lib/actions/checkin.actions.ts` (`'use server'`):

- Autorización interna `authorizeEvent(eventId)`:
  1. `requirePermission('attendance:checkin')` → 401 `UNAUTHENTICATED` / 403 `FORBIDDEN`.
  2. Evento inexistente → 404 `EVENT_NOT_FOUND`.
  3. Si no es admin (`event:manage:any`) y `organizerId !== user.id` → 403 `FORBIDDEN` (no revela
     datos del evento ajeno).
- `checkInByToken(eventId, token)`:
  - valida token con `expectedEventId = eventId`; inválido → 400 `INVALID_TOKEN`
    («El código QR no es válido.»); firma válida de otro evento → 409 `WRONG_EVENT`.
  - carga la reserva; inexistente → 404 `BOOKING_NOT_FOUND`; de otro evento →
    409 `WRONG_EVENT`; `cancelled` → 409 `BOOKING_CANCELLED`.
  - ventana: `not_started` → 409 `CHECKIN_NOT_STARTED`; `closed` → 409 `CHECKIN_CLOSED`.
  - inserta idempotente en `check_ins`; devuelve
    `{ ok: true, alreadyCheckedIn, checkIn: { bookingId, attendeeName, attendeeEmail, checkedInAt (ISO), checkedInBy } }`.
- `checkInByEmail(eventId, rawEmail)`:
  - normaliza email (`trim` + minúsculas) y valida formato básico → 400 `INVALID_EMAIL`.
  - busca la reserva del evento por email; si no existe → 404 `BOOKING_NOT_FOUND` («No hay una
    reserva con ese email en este evento.»); si existe delega en el mismo núcleo (idempotencia,
    cancelada, ventana).
- `getEventAttendance(eventId)` → `{ ok: true, data: EventAttendance } | { ok: false, status, code,
  message }`; misma autorización y ownership; se usa en la página RSC y en cada tick del SSE.
- Tras un check-in exitoso (o ya existente) se `revalidatePath` de `/account`,
  `/panel/events/${id}` y `/panel/events/${id}/asistencia` (la UI viva se actualiza por SSE; el
  refresh de RSC mantiene coherente la navegación).

**Errores HTTP:** todos los fallos llevan código de dominio y mensaje en español; nunca se devuelve
el error del driver. La UI muestra el `message` en `role="alert"`; los éxitos en `role="status"`.

## 7. SSE y cliente

- `app/panel/events/[id]/asistencia/stream/route.ts`:
  - `GET`: `getEventAttendance(id)`; si falla responde JSON con el status (401/403/404).
  - Si autoriza: `ReadableStream` con `Content-Type: text/event-stream; charset=utf-8`,
    `Cache-Control: no-cache, no-transform`, `X-Accel-Buffering: no`.
  - Envía el snapshot inicial como `event: attendance\ndata: <json>\n\n`; luego agenda ticks cada
    1 s (secuenciales, sin solaparse), reconsulta el snapshot y emite sólo si `JSON.stringify` cambió.
    Cada ~15 ticks manda comentario `: ping`. Limpia el timer y cierra en `request.signal` abort o
    cancelación del stream. `export const dynamic = 'force-dynamic'`; runtime Node.
- `components/panel/AttendanceBoard.tsx` (`'use client'`):
  - recibe `initial: EventAttendance` y `eventId`; `useState` del snapshot; `EventSource` a
    `${eventId}/asistencia/stream` (ruta relativa same-origin con cookie); en `attendance` parsea y
    actualiza; `onopen` → «En vivo»; `onerror` → «Reconectando…» (EventSource reconecta solo);
    `close()` en cleanup.
  - renderiza estado de ventana (abierto / abre el … / cerrado), tarjetas **Reservados**,
    **Presentes**, **Ausentes** y **% asistencia**, y tabla de reservas (nombre, email, estado,
    check-in) actualizada sin recargar; `aria-live="polite"` en el estado; números legibles.
- `components/panel/CheckInScanner.tsx` (`'use client'`):
  - Detecta `BarcodeDetector` + `getUserMedia`; si no hay soporte o permiso denegado muestra el
    aviso y deja visible el formulario manual.
  - Cámara: `getUserMedia({ video: { facingMode: { ideal: 'environment' } } })`, `<video muted
    playsInline>`, loop cada ~250 ms con `detector.detect(video)`; ignora el mismo código repetido
    durante una ventana corta (~2 s) y no llama dos veces en paralelo; libera las pistas al
    detenerse/desmontar.
  - Token detectado → `checkInByToken(eventId, raw)`; formulario manual `<input type="email">` →
    `checkInByEmail(eventId, email)`; resultados en `role="status"`/`role="alert"`, con copy claro:
    «Check-in registrado: …» o «Ya tenía check-in: … (no se duplicó)»; botón con estado pendiente
    (`disabled`, spinner `motion-reduce`); errores del servidor visibles.
  - Accesibilidad: botón para detener cámara, label del email, foco visible, textos en español,
    sin depender del color.
- `components/QrCode.tsx`: SVG server-compatible con `role="img"` y `aria-label`; fondo blanco,
  módulos `#030708` para escanear sobre tema oscuro.
- `app/account/page.tsx`: para cada reserva confirmada con check-in no cerrado, `<details>` «Ver mi
  QR» con `<QrCode value={token} …/>`; token firmado server-side. Mensaje según ventana
  (`not_started`: «El check-in abre…»; `open`: «Mostrá este QR…»; `closed`: «Este evento ya pasó.»).
  La cancelación sigue igual (sólo `attendee` y antes de `startsAt`). Se corrige el enlace vacío
  `/ #events` a `/events`.
- `app/panel/events/[id]/asistencia/page.tsx`: `requireRole(['organizer','admin'])` + redirect login
  si no hay sesión / `/panel` si no es rol; `getEventAttendance(id)`; `notFound()` si no autorizado
  o ajeno (mismo patrón que gestión); header con volver al evento/panel, título y estado;
  `CheckInScanner` + `AttendanceBoard`, CSV link.
- `/panel/events/[id]`: botón «Asistencia en vivo» → `/panel/events/[id]/asistencia`; hint de
  presentes en la tarjeta de confirmadas.
- `/panel`: link «Asistencia» por evento.

## 8. Riesgos y bordes

- **Token estático**: si se comparte el QR alguien podría usarlo antes; el check-in sólo lo ejecuta
  el organizador dueño/admin durante la ventana; el riesgo es inherente al pase QR. Rotación/revocación
  fuera de alcance.
- **Cambio de `AUTH_SECRET`**: invalida QR y sesiones; documentado.
- **Cámara**: requiere contexto seguro (`localhost` o HTTPS); en el túnel de F5 será HTTPS.
  `BarcodeDetector` no está en todos los navegadores; el fallback por email cubre el flujo.
- **Evento en curso**: `isEventPast` (startsAt) sigue rigiendo reservas/cancelaciones, pero el QR y
  el check-in usan la ventana propia (`getCheckInAvailability`), así que un evento en curso sí
  permite check-in.
- **SSE en serverless** (F5): el stream con polling a BD funciona local; el límite de duración de
  conexiones en Workers/Pages se evalúa en F5 (posible fallback a polling corto).
- **Duplicados**: la base decide con `UNIQUE(booking_id)`; el servidor tolera carreras con
  `ON CONFLICT DO NOTHING` y relectura.
- **Reserva reactivada**: al cancelar y rebookear se conserva la misma fila `booking_id`; si ya
  tuviera un check-in (no puede pasar en la ventana válida porque cancelar exige antes de empezar),
  el `UNIQUE` sigue siendo la fuente de verdad.

## 9. Pruebas y verificación

- Unitarias Node (Vitest): `token.test.ts`, `window.test.ts`, `qr.test.ts`, `attendance.test.ts`,
  `permissions.test.ts` actualizado.
- Acciones contra SQLite en memoria: `lib/actions/checkin.actions.test.ts` (éxito, idempotencia
  secuencial y concurrente, ventana antes/después/sin `endsAt`, cancelada, token inválido/ajeno,
  email inválido/inexistente/cancelado, auth 401/403/ajeno, admin, `getEventAttendance`).
- Gate: `pnpm verify`.
- Manual: `pnpm dev` (o `next start`) → cuenta attendee con reserva confirmada ve «Ver mi QR»;
  organizer dueño en `/panel/events/[id]/asistencia` escanea/usa email; doble check-in no duplica;
  tablero cambia sin recargar; evento ajeno/attendee no accede; CSV muestra `check_in`; SSE con
  `curl -N` recibe snapshot inicial y actualizaciones al insertar check-in.

## 10. Archivos

**Nuevos:**
- `lib/auth/secret.ts`
- `lib/checkin/token.ts`, `window.ts`, `qr.ts`, `attendance.ts` + tests
- `lib/actions/checkin.actions.ts` + test
- `components/QrCode.tsx`
- `components/panel/CheckInScanner.tsx`, `AttendanceBoard.tsx`
- `app/panel/events/[id]/asistencia/page.tsx`
- `app/panel/events/[id]/asistencia/stream/route.ts`
- `docs/superpowers/specs/2026-12-18-f4-checkin-qr-asistencia-design.md`
- `docs/superpowers/plans/2026-12-18-f4-checkin-qr-asistencia.md`
- `odd/tasks/f4-checkin-qr.md`

**Modificados:**
- `package.json`, `pnpm-lock.yaml` (`qrcode-generator`)
- `lib/auth/auth.ts` (usa `resolveAuthSecret`)
- `lib/auth/permissions.ts` + test
- `app/account/page.tsx`
- `app/panel/events/[id]/page.tsx`, `app/panel/page.tsx`
- Docs: `docs/01-adr-stack.md` (ADR-014), `docs/02-arquitectura.md`, `docs/03-plan-fases.md`,
  `docs/04-usuarios-y-roles.md`, `AGENTS.md`, `README.md`
