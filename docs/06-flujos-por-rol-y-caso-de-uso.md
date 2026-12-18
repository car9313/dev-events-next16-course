# 06 — Flujos por rol y caso de uso

> **Fecha:** 2026-12-18 · **Estado:** describe la app implementada hasta **F4** (F0–F3.7 en `dev`;
> F4 en rama `feat/f4-checkin-qr`, PR #13). **Fuentes de verdad:** `app/**`, `components/**`,
> `lib/actions/**`, `lib/auth/**`, `lib/checkin/**`, `lib/bookings/**`, `lib/db/schema.ts`, `proxy.ts`.
> Si cambia el código o el comportamiento de negocio, este documento se actualiza en la misma rama/PR
> (regla obligatoria en `AGENTS.md` §3.10).

Este documento recorre **cada rol**, sus **casos de uso** y, en cada uno, **qué se ve en la UI, qué
server action/consulta corre, qué autenticación/autorización se exige, qué escribe en la base y qué
errores puede devolver**. Está pensado para defender el funcionamiento actual de la app y para
encontrar rápido dónde tocar algo.

---

## 1. Vista rápida de roles y permisos

Hay tres roles en `users.role` (`attendee`, `organizer`, `admin`) y un visitante sin sesión.
«Asistente de un evento» no es un rol: es una reserva (`bookings`) que puede tener cualquier cuenta
con rol `attendee`.

| Rol | Permisos (`lib/auth/permissions.ts`) | Rutas propias | No puede |
| --- | --- | --- | --- |
| **Visitante** (sin sesión) | Ninguno | `/`, `/events`, `/events/[slug]`, `/login`, `/register`, `GET /api/events`, `GET /api/events/[slug]` | `/account`, `/panel/**`, `/admin/**`; reservar; actions de mutación |
| **Asistente** (`attendee`) | `role:request`, `booking:create`, `booking:cancel` | Hereda público + `/account` (cuenta, solicitud de rol, «Mis reservas», QR) | `/panel/**`, `/admin/**`; crear/editar/borrar eventos; hacer check-in |
| **Organizador** (`organizer`) | `event:create`, `event:update`, `event:delete`, `attendance:checkin` | Hereda público + `/account` + `/panel/**`, `/panel/events/[id]/asistencia` | `/admin/**`; reservar/cancelar; tocar eventos ajenos; solicitar rol |
| **Admin** (`admin`) | Todos **salvo** `booking:create` y `booking:cancel`: incluye `event:manage:any`, `role:manage`, `user:manage`, `attendance:checkin` | Todo lo del organizador **sobre cualquier evento** + `/admin` | Reservar/cancelar; cambiar su propio rol |

> Matiz: la matriz de `admin` conserva `role:request`, pero `/account` solo renderiza el panel de
> solicitud para `user.role === 'attendee'`; en la UI un admin no tiene ese flujo.

### Cómo se hace cumplir en general

1. **Sesión:** cookie de better-auth (7 días). `getCurrentUser()` lee la sesión en el servidor y
   devuelve `{ id, email, name, role }`; si el rol guardado no es válido, **cae a `attendee`**.
2. **`proxy.ts` (optimista):** si no hay cookie de sesión y la ruta es `/panel/**`, `/admin/**` o
   `/account`, responde **307** a `/login?next=<ruta>`.
3. **Página/route handler (real):** cada página protegida llama `requireRole(...)` o
   `requirePermission(...)`; cada page del panel además usa consultas/acciones que verifican
   ownership. Si la cookie es inválida, `getCurrentUser()` devuelve `null` y la página redirige a
   login (cuando corresponde) o muestra «Acceso denegado».
4. **Server action (real):** vuelve a llamar `requirePermission(...)` (nunca confía en la UI) y,
   cuando el permiso es de organizador, verifica propiedad del evento salvo `event:manage:any`
   (admin). Los errores de autorización son `UNAUTHENTICATED` (401) / `FORBIDDEN` (403).
5. **UI:** solo oculta botones/links según `can(role, permiso)`; no es seguridad. El servidor
   siempre revalida.

---

## 2. Reglas transversales (afectan a todos los roles)

- **Fechas:** `startsAt`/`endsAt` se escriben y leen como **hora de pared en UTC** (ADR-008).
  `formatEventDate`/`formatEventTime` formatean en UTC para que el servidor y el build sean
  deterministas. Un `<input type="datetime-local">` no se usa: el formulario manda `date` + `time` y
  se normaliza con `Z`.
- **«Pasado» para reservar/cancelar:** un evento es pasado si `startsAt < ahora` (`isEventPast`). En
  ese estado no se reserva ni se cancela y el detalle muestra «Este evento ya pasó.».
- **Ventana de check-in (independiente de lo anterior):** abre en `startsAt`; cierra en `endsAt`
  (inclusive) o, si no hay `endsAt`, a las `23:59:59.999` UTC del día de `startsAt`. Un evento en
  curso (`startsAt < ahora`) **no** permite reservar/cancelar pero **sí** permite check-in.
- **Emails:** se normalizan con `normalizeEmail` (`trim` + `toLowerCase`) en registro, login,
  reservas y check-in manual. `users.email` y `bookings.attendee_email` se comparan ya normalizados.
- **Cupo:** `capacity null` = sin límite; `capacity > 0` = entero. La reserva se controla dentro de
  la misma sentencia SQL que inserta/reactiva; no hay chequeo «en memoria» que se pise con dos
  requests.
- **Idempotencia del check-in:** `UNIQUE(booking_id)` en `check_ins` + `ON CONFLICT DO NOTHING`.
- **Render dinámico:** home `/`, catálogo `/events`, detalle, `/account`, `/panel/**`, `/admin`, la
  página de asistencia y su stream leen la base por request (`force-dynamic` o cookies/headers). Un
  evento nuevo o un rol cambiado se ve en la siguiente request sin redeploy.
- **Mutaciones:** cada action con `revalidatePath(...)` de las vistas afectadas y la UI que usa
  `useActionState` suele hacer `router.refresh()`; las páginas del panel redirigen a `/panel` tras
  guardar/borrar.
- **Errores:** cada server action devuelve un resultado discriminado (`{ ok: true, ... }` |
  `{ ok: false, status, code, message, fieldErrors? }`); la UI muestra `message`/`fieldErrors` en
  español y nunca ve el error crudo del driver. Los route handlers (`export`, `stream`) traducen
  `status` a HTTP.

---

## 3. Visitante anónimo (sin sesión)

### V1 · Ver la home (`/`) — vitrina

**UI:** hero en español, formulario de búsqueda (`GET /events`, campo `q`), hasta 6 tarjetas y
«Ver todos los eventos» → `/events`.

**Flujo y acciones:**
1. `app/page.tsx` (dinámico) llama `getUpcomingEvents({ limit: 6 })` y
   `getConfirmedBookingCounts(ids)`.
2. `getUpcomingEvents` consulta `events` con `startsAt >= ahora`, orden `startsAt ASC, id ASC`,
   límite saneado 1–50 (6 por defecto) y adjunta tags/agenda con `attachDetails`.
3. `EventsGrid` (componente presentacional) pinta `EventCard`; por cada evento llama
   `getAvailabilityBadge(confirmadas, capacity)` y, si corresponde, muestra «Últimos lugares» o
   «Cupo completo».
4. No se consultan eventos pasados. Si no hay próximos: «Todavía no hay eventos próximos. Volvé
   pronto.».
5. Enviar el buscador lleva a `/events?q=…` (el formulario es un GET nativo, no una server action).

### V2 · Explorar el catálogo (`/events`)

**UI:** buscador `q`; selects de **Tag**, **Modalidad** y **Mostrar** (`Próximos`/`Pasados`),
botón «Aplicar filtros», «Limpiar filtros» cuando hay filtros, contador «N eventos», grilla y
paginación Anterior/Siguiente si hay más de una página.

**Flujo y acciones:**
1. `app/events/page.tsx` (dinámico) lee `q`, `tag`, `mode`, `view`, `page` de `searchParams`; toma
   el primer valor string; `view` por defecto `upcoming`; `page` inválida se toma como 1; `pageSize`
   fijo **9**.
2. En paralelo: `getEventsPage({ page, pageSize: 9, q, tag, mode, view })` y
   `getEventCatalogFacets()`.
3. `buildCatalogWhere` arma el `WHERE`: rango de `startsAt` según `view`; `q` con
   `instr(lower(título|descripción|location|venue), q)` sin comodines; `tag` exacto vía `EXISTS`
   sobre `event_tags`; `mode` con `lower(mode) = lower(...)` (case-insensitive, igualdad).
4. `getEventsPage`: cuenta total, `totalPages = max(1, ceil(total/9))`, limita `page` a
   `[1, totalPages]`, ordena asc (upcoming) o desc (past) con desempate `id`, aplica
   `LIMIT 9 OFFSET (page-1)*9` y adjunta tags/agenda.
5. `getConfirmedBookingCounts` solo se consulta en `upcoming`; `EventsGrid` muestra badges solo en
   próximos (`showBadges`).
6. Estados vacíos según `hasFilters` y `view`: «No encontramos eventos con esos filtros.» (con
   limpiar), «Todavía no hay eventos pasados.» o «Todavía no hay eventos próximos. Volvé pronto.».
7. La paginación se arma con `buildPageUrl(page)` conservando `q`, `tag`, `mode` y `view=past`
   (omite `page=1`). El formulario de filtros no manda `page`, así que aplicar filtros vuelve a la
   página 1.

### V3 · Ver el detalle (`/events/[slug]`)

**UI:** ficha del evento (imagen, descripción, resumen, fecha/hora, lugar, modalidad, audiencia,
agenda, tags, organizador), eventos similares y tarjeta de reserva.

**Flujo y acciones:**
1. `app/events/[slug]/page.tsx` llama `getEventDetailBySlug(slug)`: normaliza el slug (trim +
   minúsculas), busca el evento y resuelve el nombre del organizador. Si no existe → `notFound()`
   (404).
2. En paralelo consulta `getConfirmedBookingCount(evt.id)`, `getMyBookingForEvent(evt.id)` (si hay
   sesión) y `getSimilarEventsBySlug(slug)` (mismo tag, máximo 3; si falla devuelve `[]`).
3. Calcula `canBook` (`booking:create`), `canManage` (dueño con `event:update` o admin con
   `event:manage:any`) e `isPast` (`startsAt < ahora`).
4. La tarjeta `<BookEvent>` recibe los datos y decide qué mostrar:
   - sin sesión: «Ingresá con tu cuenta de Asistente para reservar una plaza.» + link
     `/login?next=/events/<slug>`;
   - evento pasado: «Este evento ya pasó.»;
   - con reserva confirmada: «Tu reserva está confirmada» + botón de cancelar solo si `attendee`;
   - con sesión que no puede reservar (organizer/admin): «Las reservas se hacen con una cuenta de
     Asistente.»;
   - cupo lleno (`capacity !== null && bookingCount >= capacity`): «No quedan plazas…» sin botón;
   - `attendee` con evento futuro y cupo: botón «Reservar plaza».
5. Si `canManage`, muestra «Gestionar evento» → `/panel/events/<event.id>`. Los eventos similares
   son tarjetas públicas.

### V4 · Consumir la API pública de solo lectura

- `GET /api/events` → `getAllEventsForApi()` (todos los eventos ordenados por `createdAt` desc,
  con tags/agenda) → `200 { message, events }`.
- `GET /api/events/[slug]` → normaliza slug; vacío → `400`; `getEventBySlug`; no existe → `404`;
  éxito → `200 { message, event }`.
- Errores internos → `500`. No hay `POST` (retirado en F1): esos métodos responden 405.
- No hay autenticación ni mutaciones: es de lectura externa.

### V5 · Registrarse (`/register`)

**UI:** formulario con nombre, email, contraseña y botón; errores de campo y resumen accesible.

**Flujo y acciones:**
1. Si ya hay sesión, la página redirige a `/`.
2. `RegisterForm` → server action `registerAction(prevState, formData)`.
3. Valida: nombre no vacío; email normalizado no vacío; contraseña ≥ 8. Errores → `fieldErrors`
   (`name`, `email`, `password`).
4. Llama `auth.api.signUpEmail({ name, email, password, headers })` de better-auth (que crea usuario
   y cuenta con hash de contraseña; `autoSignIn` activa la cookie de sesión).
5. **Ignora** cualquier `role` que mande el formulario: todo registro público nace `attendee`
   (`users.role` default); el rol se pide después desde `/account` y lo aprueba un admin.
6. Errores de better-auth mapeados: email existente → `fieldErrors.email`; contraseña corta/larga;
   email inválido; cualquier otro → mensaje genérico «No se pudo crear la cuenta…».
7. Éxito: `redirect('/account')`.

### V6 · Iniciar sesión (`/login`)

**UI:** email, contraseña; link a registro; conserva `next` de la URL.

**Flujo y acciones:**
1. Si ya hay sesión, la página redirige a `/`.
2. `LoginForm` → `loginAction`: normaliza email; exige email y contraseña (errores por campo);
   valida `next` con `safeNext` (solo rutas internas: empieza con `/` y no con `//`; si no, `/`).
3. Llama `auth.api.signInEmail` (mejor-auth emite la cookie de sesión de 7 días).
4. Cualquier fallo de credenciales devuelve **el mismo** mensaje genérico «Email o contraseña
   incorrectos.» (no revela si el email existe).
5. Éxito: `redirect(next)` (el destino original, p. ej. `/panel` o el detalle del evento).

### V7 · Intentar una ruta privada sin sesión

1. `proxy.ts` intercepta `/account`, `/panel/**`, `/admin/**` sin cookie → **307** a
   `/login?next=<pathname>`.
2. Si hubiera una cookie huérfana/vencida, el proxy deja pasar la request: la página vuelve a
   verificar con `getCurrentUser()`/`requireRole()` y redirige a `/login?next=…` (excepto que muestre
   Acceso denegado cuando el rol no alcanza).

### V8 · Cerrar sesión (también aplica a los otros roles)

- En la Navbar (cuando hay usuario) el formulario `action={logoutAction}` llama
  `logoutAction()` → `auth.api.signOut` → `redirect('/')`. La cookie se invalida/limpia; en la
  siguiente request las rutas privadas vuelven a redirigir a login.

---

## 4. Asistente (`attendee`)

Hereda todo lo del visitante y, con sesión, gana lo siguiente.

### A1 · Ver «Mi cuenta» y «Mis reservas» (`/account`)

**Flujo:**
1. `app/account/page.tsx` llama `getCurrentUser()`; si no hay sesión redirige a
   `/login?next=/account`.
2. Muestra nombre, email y rol (etiqueta es: Asistente / Organizador / Administrador).
3. Si es `attendee`, consulta `getMyPendingRoleRequest()` (permiso `role:request`) y muestra el
   panel de solicitud de rol.
4. Consulta `getMyBookings()` (requireUser + `bookings.userId = user.id`, orden por `events.startsAt`
   asc): cada tarjeta tiene título/enlace al detalle, fecha, horario, lugar, badge
   Confirmada/Cancelada y acciones.
5. En una reserva **confirmada** con ventana de check-in no cerrada calcula
   `getCheckInAvailability(...)` y firma `signCheckInToken({ bookingId, eventId })` para mostrar
   «Ver mi QR» (ver A4).
6. Cerrar sesión: formulario `logoutAction` (V8).

### A2 · Reservar una plaza (desde el detalle de un evento futuro)

**Precondiciones:** sesión `attendee`, evento no pasado, plaza disponible (o `capacity null`), y
no tener ya una reserva confirmada para ese evento.

**Flujo y acciones:**
1. En `/events/[slug]`, `BookEvent` muestra «Vas a reservar con `<email>`» y el botón «Reservar
   plaza»; el envío ejecuta `createBookingAction` con `eventId` oculto.
2. `createBookingAction` valida que `eventId` venga en el formulario y llama a `createBooking(eventId)`.
3. `createBooking`:
   - `requirePermission('booking:create')` → sin sesión 401; organizer/admin 403.
   - Busca el evento (`EVENT_NOT_FOUND` 404 si no existe).
   - `event.startsAt < ahora` → 409 `EVENT_PAST` «Este evento ya pasó.».
   - Toma el email de la **cuenta** (no de un campo del formulario) normalizado y `userId = user.id`.
   - Si ya existe fila `(eventId, attendeeEmail)`:
     - `confirmed` → 409 `ALREADY_BOOKED` «Ya tenés una reserva para este evento.»;
     - `cancelled` → intenta reactivarla con `UPDATE … SET status='confirmed', user_id=? WHERE id=?
       AND status='cancelled'` y subconsulta de cupo (`capacity IS NULL` o confirmadas < cupo).
       Si el update afecta 1 fila devuelve la reserva reactivada; si no, decide entre
       `ALREADY_BOOKED` y `EVENT_FULL`.
   - Si no existe fila: `INSERT INTO bookings … SELECT … WHERE (capacity IS NULL OR confirmadas <
     capacity)` con el email normalizado. El `UNIQUE(event_id, attendee_email)` de la base y la
     condición de cupo en la misma sentencia garantizan que dos requests simultáneas no pasen
     ambas; los errores únicos se mapean a `ALREADY_BOOKED` o `EVENT_FULL` tras releer.
4. `createBookingAction` en éxito llama `revalidatePath('/')`, `/account` y `/panel`, devuelve
   `{ ok: true, booking }`; `BookEvent` hace `router.refresh()` y la tarjeta pasa a «Tu reserva está
   confirmada» con el botón de cancelar.
5. Efectos en datos: una fila `bookings` `status='confirmed'`, `attendee_email` de la cuenta,
   `user_id` de la sesión. El contador público, el badge de la home/catálogo y las métricas del
   panel se recalculan en la siguiente lectura; el CSV del evento la incluye.

**Errores visibles:** `EVENT_PAST`, `EVENT_FULL` («No quedan plazas…»), `ALREADY_BOOKED`, 401/403;
el resto se muestra como `state.message` en `role="alert"`.

### A3 · Cancelar la reserva propia

**Precondiciones:** sesión `attendee`, dueño de la reserva (`bookings.userId = user.id`), evento no
iniciado (`startsAt >= ahora`), reserva `confirmed`.

**Flujo y acciones:**
1. Botón «Cancelar reserva» (`CancelBookingButton`) en el detalle si la reserva es confirmada, o en
   `/account` si es el dueño `attendee` y el evento no empezó.
2. `cancelBookingAction` lee `bookingId` y llama `cancelBooking(bookingId)`.
3. `cancelBooking`:
   - `requirePermission('booking:cancel')` (solo `attendee`; organizer/admin 403).
   - Busca la reserva con su evento; no existe → 404 `BOOKING_NOT_FOUND`.
   - `row.userId !== authz.user.id` → 403 `FORBIDDEN` «No podés cancelar una reserva ajena.».
   - `status !== 'confirmed'` → 409 `BOOKING_ALREADY_CANCELLED`.
   - `row.startsAt < ahora` → 409 `CANCEL_NOT_ALLOWED` «No se puede cancelar una reserva de un
     evento que ya pasó.».
   - `UPDATE bookings SET status='cancelled' WHERE id=? AND status='confirmed' AND user_id=?`; si
     no afecta 1 fila → 409 `BOOKING_ALREADY_CANCELLED`; relee y devuelve la reserva.
4. Éxito: `revalidatePath('/')`, `/account`, `/panel`; la UI refresca. La reserva queda en la misma
   fila como `cancelled`, libera cupo (deja de contar para `confirmed`), sigue visible en «Mis
   reservas» y en el CSV del evento.
5. Si vuelve a reservar más tarde (si sigue siendo `attendee` y el evento no empezó) se **reactiva
   la misma fila** (mismo `id`), no se crea otra.

### A4 · Ver su QR para el check-in (en `/account`)

**Precondiciones:** reserva `confirmed` propia y ventana de check-in no cerrada
(`getCheckInAvailability` ≠ `closed`).

**Flujo:**
1. `/account` firma por cada reserva elegible `signCheckInToken({ bookingId, eventId })` y renderiza
   `<details>` «Ver mi QR» con `<QrCode>` (SVG server-side) y el `aria-label` con el título del
   evento.
2. Si la ventana está `not_started`, el texto dice «El check-in abre cuando empiece el evento:
   `<fecha>` a las `<hora>` UTC.»; si está `open`, «Mostrá este QR al organizador para registrar tu
   llegada.»; si está `closed`, no hay QR y se muestra «Este evento ya pasó.».
3. El asistente **no** escanea ni llama a `checkIn*`: el QR lo muestra y lo registra el organizador
   dueño o un admin desde `/panel/events/[id]/asistencia`. El token es un pase estático firmado
   (no es el id desnudo); si se manipula, el escáner lo rechaza.

### A5 · Solicitar ser organizador (`/account` → `/admin`)

**UI:** bloque «Publicar eventos» con «Solicitar ser organizador»; si hay una solicitud pendiente,
muestra la fecha y «Cancelar solicitud».

**Flujo y acciones:**
1. `RoleRequestPanel` → `requestOrganizerRoleAction()` → `requestOrganizerRole()`:
   - `requirePermission('role:request')` (solo `attendee`; admin tiene el permiso en matriz pero no
     ve el panel; organizer no lo tiene).
   - Si ya existe una fila `pending` del usuario → 409 `REQUEST_PENDING` «Ya tenés una solicitud
     pendiente.».
   - Inserta en `role_requests` (`requested_role='organizer'`, `status='pending'`).
2. La action hace `revalidatePath('/account')` + `redirect('/account')`; el panel muestra el estado
   pendiente y `getMyPendingRoleRequest` la fecha.
3. Cancelar mientras está pendiente: `cancelOrganizerRoleRequestAction` →
   `cancelOrganizerRoleRequest` borra las filas pendientes de ese usuario; no marca `rejected` ni
   deja auditoría (la solicitud desaparece).
4. La aprobación/rechazo lo hace un admin en `/admin` (AD2). Al aprobar, `users.role` pasa a
   `organizer` y en la siguiente request el usuario ya tiene permisos de organizador y la UI cambia
   (Navbar «Panel», `/account` sin panel de solicitud). Si es rechazada, sigue `attendee`; la fila
   queda `rejected` como historial y puede volver a solicitar otra (no hay una pendiente).

### A6 · Límites del rol

- No entra a `/panel/**`: si escribe `/panel` ve «Acceso denegado»; `/panel/events/new`,
  `/panel/events/[id]/edit`, `/panel/events/[id]` y `/panel/events/[id]/asistencia` redirigen a
  `/panel` (o muestran Acceso denegado). Un acceso directo a acciones protegidas devuelve 403.
- `/admin` → «Acceso denegado» (el proxy solo exige cookie; la página verifica `user:manage`).
- No puede crear/editar/borrar eventos ni hacer check-in: `requirePermission` devuelve 403.
- Si es promovido a `organizer` conservando reservas históricas: «Mis reservas» sigue mostrando
  sus reservas; ya no ve el botón de cancelar y aparece el aviso «Las cancelaciones se hacen con
  una cuenta de Asistente.»; el servidor también rechazaría `cancelBooking` por permiso. Su QR de
  reserva confirmada con ventana abierta sigue disponible para mostrar, pero el check-in lo registra
  el organizador dueño/admin.

---

## 5. Organizador (`organizer`)

Hereda todo lo público y la cuenta, y agrega el panel de gestión de sus propios eventos.

### O1 · Ver el tablero `/panel`

**Flujo y acciones:**
1. `app/panel/page.tsx` llama `requireRole(['organizer','admin'])`. Sin sesión → redirect a
   `/login?next=/panel`; sesión de attendee → «Acceso denegado».
2. Parsea `searchParams.page`: si no es entero positivo usa 1. En paralelo llama
   `getOrganizerMetrics()` y `getOrganizerEventsPage({ page })` (ambas `requirePermission('event:create')`).
3. `getOrganizerMetrics` (SQL agregado): scope `organizerId = user.id` para organizer, sin filtro
   para admin. Calcula:
   - eventos totales/próximos/pasados según `startsAt >= ahora` / `< ahora`;
   - reservas confirmadas, canceladas y total (join `bookings` con `events` del scope);
   - ocupación media solo con eventos que tienen cupo: `confirmedWithCapacity / capacityTotal`
     redondeado y limitado a 100; si no hay cupo o no hay eventos con cupo → `null`; aparte cuenta
     `unlimitedEvents` (eventos sin límite).
4. `getOrganizerEventsPage`: `pageSize` 10 (acepta 1–50), cuenta total, `totalPages = max(1,
   ceil(total/10))`, limita `page` a `[1,totalPages]`, selecciona 10 eventos del scope ordenados
   `startsAt ASC, id ASC`, y calcula stats **solo de esos 10** agrupando reservas por evento.
   Cada fila trae `confirmed`, `cancelled`, `totalBookings`, `available`, `occupancyPercent`.
5. UI: tarjetas KPI globales; lista de eventos con link al detalle, botón **Gestionar**
   (`/panel/events/[id]`), **Asistencia** (`/panel/events/[id]/asistencia`), **Ver**, **Editar**,
   **Exportar CSV** y **Eliminar**; barra de ocupación por fila. Si no hay eventos, estado vacío.
6. Paginación: links `/panel?page=N-1|N+1` con Anterior/Siguiente deshabilitados como
   `<span aria-disabled>` en los extremos, «Página X de Y · N eventos».

### O2 · Crear un evento (`/panel/events/new`)

**UI:** formulario multipart con título*, descripción*, resumen, fecha*, hora de inicio, hora de
fin, lugar, ubicación, modalidad, audiencia, cupo, tags, agenda, slug e imagen*.

**Flujo y acciones:**
1. La página exige `requireRole(['organizer','admin'])`; si no, redirige a login o `/panel`.
2. `EventForm` usa `useActionState(createEventAction)`; al enviar, la server action llama
   `createEventFromForm(formData)`.
3. `createEventFromForm`:
   - `requirePermission('event:create')` (401/403).
   - Rechaza con 400 `ORGANIZER_FIELD_REJECTED` si el formulario trae `organizer`/`organizerId`; el
     dueño **siempre** es `authz.user.id`.
   - `parseEventFields`: valida título, descripción, fecha parseable (`date` + `time` normalizados
     como UTC); fin opcional (`endsAt` no puede ser anterior a `startsAt`); cupo vacío → `null`,
     entero > 0 obligatorio si se escribe; resumen vacío → descripción; lugar/ubicación/modos con
     defaults; tags separados por coma (split + trim + descarta vacíos); agenda una línea por ítem.
   - `resolveImage`: en creación exige archivo; valida MIME/tamaño/magic bytes con
     `validateImageFile` **antes** de guardar; luego `storeImage` (ImageKit si hay credenciales; si
     no, fallback local de desarrollo en `public/uploads/`; en producción sin credenciales falla).
   - `resolveSlug`: slug explícito normalizado y único (si no se escribe, se genera desde el título;
     si el título no produce slug, usa uno aleatorio; colisiones se resuelven con sufijo).
   - Inserta en `events` con `id` UUID, `organizerId = user.id` y luego `replaceTagsAndAgenda`
     inserta `event_tags` y `event_agenda` con `onConflictDoNothing`.
   - Errores de campo se devuelven en `fieldErrors` (se muestran inline y en `ErrorSummary`).
4. `createEventAction`: en éxito `revalidatePath('/')`, `revalidatePath('/panel')` y
   `redirect('/panel')`. No hay borrador: el evento queda visible en la home/catálogo si es futuro y
   en el panel.

### O3 · Editar un evento propio (`/panel/events/[id]/edit`)

1. La página llama `requireRole(['organizer','admin'])` y `getManagedEventById(id)`: este último
   exige el rol y devuelve el evento solo si es del usuario o si es admin; si no (ajeno o
   inexistente) → `notFound()`.
2. `EventForm mode="edit"` precarga todos los campos; la imagen es **opcional** (dejarla vacía
   conserva la actual); usa `updateEventAction` → `updateEventFromForm(eventId, formData)`.
3. `updateEventFromForm`:
   - `requirePermission('event:update')`; busca el evento: no existe → 404 `NOT_FOUND`; si no es
     admin y `organizerId !== user.id` → 403 `FORBIDDEN`.
   - Rechaza `organizer`/`organizerId` del formulario; parsea campos igual que en alta.
   - **R2:** si el nuevo cupo no es `null`, cuenta las reservas `confirmed` del evento; si
     `capacity < confirmadas` → 400 con `fieldErrors.capacity` «La capacidad no puede ser menor que
     las reservas confirmadas (N).». Las canceladas no cuentan. Se valida antes de tocar/validar
     imagen para no consumir una subida.
   - Imagen: si no se envía archivo conserva `existing.imageUrl`; si se envía valida y guarda la
     nueva.
   - Slug: vacío conserva el actual; si cambia, se normaliza y valida único excluyendo el propio
     evento.
   - `UPDATE events` (no toca `organizerId`: un admin que edita un evento ajeno conserva al dueño) y
     `replaceTagsAndAgenda(..., true)` que borra e inserta tags/agenda nuevos.
4. `updateEventAction` en éxito revalida `/`, `/events/<slug>` y `/panel` y redirige a `/panel`.
   Los errores vuelven al formulario con `fieldErrors`; `capacity` muestra el mensaje R2.

### O4 · Eliminar un evento propio (`/panel` o `/panel/events/[id]`)

1. Botón «Eliminar» abre `<dialog>` nativo (`DeleteEventButton`) con confirmación; si el evento
   tiene reservas, `formatBookingsDeletionWarning(bookingCount)` muestra «También se eliminará 1
   reserva asociada.» / «… N reservas asociadas.».
2. Confirmar envía `deleteEventAction` → `deleteEvent(eventId)`.
3. `deleteEvent`: `requirePermission('event:delete')`; busca `{ id, organizerId }`; no existe → 404
   `NOT_FOUND`; si no es admin y no es dueño → 403 `FORBIDDEN`.
4. `DELETE FROM events WHERE id=?`: es **hard delete**; las FK con `ON DELETE CASCADE` eliminan
   `event_tags`, `event_agenda`, `bookings` y `check_ins` asociados.
5. `deleteEventAction`: revalida `/` y `/panel` y redirige a `/panel`.

### O5 · Gestionar un evento (`/panel/events/[id]`)

1. Página con `requireRole(['organizer','admin'])` + redirects; llama `getEventManagement(id)`.
2. `getEventManagement`: `requirePermission('event:create')`; si el evento no existe o no es
   admin/dueño devuelve `null` → `notFound()`.
3. Consulta filas de reservas del evento con `LEFT JOIN users` (nombre) y `LEFT JOIN check_ins`
   (fecha de check-in); métricas calculadas en JS sobre esas filas:
   - `totalBookings` (confirmadas + canceladas), `confirmed`, `cancelled`;
   - `available = max(capacity - confirmed, 0)` o `null` sin cupo;
   - `occupancyPercent = min(100, round(confirmed/capacity*100))` o `null`;
   - `present` en la página = confirmadas con `checkedInAt` (hint de la tarjeta de confirmadas).
4. UI: 4 tarjetas KPI, `OccupancyBar`, tabla de reservas (nombre, email, estado, fecha de reserva
   UTC, check-in UTC o `—`), botones **Ver evento**, **Editar**, **Asistencia en vivo**,
   **Exportar CSV** y **Eliminar** (con `bookingCount` para R4).

### O6 · Exportar reservas CSV (`GET /panel/events/[id]/export`)

1. Route handler `GET` llama `exportEventBookingsCsv(id)`.
2. `exportEventBookingsCsv`: `requirePermission('event:create')`; exige evento existente; si no es
   admin/dueño → 403 `FORBIDDEN`; obtiene las reservas del evento (confirmadas y canceladas) con
   nombre de usuario y `check_in`.
3. `buildBookingsCsv`: antepone BOM UTF-8, cabecera `nombre,email,estado,fecha_reserva,check_in`;
   estados `confirmada`/`cancelada`; fechas ISO; neutraliza fórmulas al inicio (`= + - @` → prefijo
   `'`) y escapa comas/comillas/saltos.
4. Respuesta `200` con `Content-Type: text/csv; charset=utf-8` y `Content-Disposition: attachment;
   filename="reservas-<slug>.csv"`. Errores → JSON `{ message }` con status 401/403/404.

### O7 · Hacer check-in y seguir la asistencia en vivo (`/panel/events/[id]/asistencia`)

**Precondiciones:** organizador dueño del evento o admin; reserva `confirmed`; dentro de la ventana
de check-in (`startsAt..endsAt` o fin del día UTC si no hay `endsAt`).

**Flujo y acciones:**
1. Página `app/panel/events/[id]/asistencia/page.tsx`: `requireRole(['organizer','admin'])` con
   redirect a login (`next=…/asistencia`) o `/panel`; luego `getEventAttendance(id)`.
   `getEventAttendance` usa `authorizeEvent`:
   - `requirePermission('attendance:checkin')` (organizer/admin);
   - busca el evento (404 `EVENT_NOT_FOUND`); si no es admin y no es dueño → 403 `FORBIDDEN`;
   - consulta todas las reservas del evento (nombre, email, estado, `checkedInAt`) y arma el
     snapshot con `buildAttendanceBoard` (evento, counts, ventana y bookings).
   Si falla → `notFound()` en la página.
2. **Escáner (`CheckInScanner`):**
   - Detecta `BarcodeDetector` + `getUserMedia` en el navegador; si no hay soporte (o el permiso se
     niega) muestra el aviso y deja disponible la **entrada manual por email**.
   - «Activar cámara» pide `getUserMedia({ video: { facingMode: { ideal: 'environment' } } })`,
     asigna el stream al `<video>` y crea `new BarcodeDetector({ formats: ['qr_code'] })`. Un loop
     cada ~250 ms llama `detect(video)`; no llama dos veces en paralelo (`busyRef`) y aplica
     cooldown de ~3 s al mismo código. «Detener cámara»/desmontar corta el loop y las pistas.
   - Cuando hay `rawValue`, llama la server action `checkInByToken(eventId, code)`.
   - Fallback manual: formulario de email → `checkInByEmail(eventId, email)`.
   - Resultado en `role="status"`/`role="alert"`: «Check-in registrado: …», «Ya tenía check-in: …
     (No se duplicó)» o el mensaje de error del servidor.
3. **Núcleo `performCheckIn` (llamado por ambas actions):**
   - `checkInByToken`: valida el token HMAC con `verifyCheckInToken(token, eventId)`:
     firma/forma inválida → 400 `INVALID_TOKEN`; token válido de otro evento → 409 `WRONG_EVENT`;
     luego busca la reserva por `bookingId` (404 `BOOKING_NOT_FOUND`).
   - `checkInByEmail`: normaliza y valida formato de email (400 `INVALID_EMAIL`); busca la reserva
     por `(eventId, email)`; si no existe → 404 `BOOKING_NOT_FOUND` «No hay una reserva con ese
     email en este evento.».
   - Sobre la reserva: si es de otro evento → 409 `WRONG_EVENT`; si está `cancelled` → 409
     `BOOKING_CANCELLED`; `getCheckInAvailability` → `not_started` = 409 `CHECKIN_NOT_STARTED`;
     `closed` = 409 `CHECKIN_CLOSED`.
   - `INSERT INTO check_ins (id, booking_id, checked_in_at, checked_in_by) … ON CONFLICT(booking_id)
     DO NOTHING RETURNING id`. Si insertó → `alreadyCheckedIn:false`; si ya existía → relee la fila
     existente y devuelve `alreadyCheckedIn:true` con la **hora y el actor originales**. El
     `UNIQUE(booking_id)` garantiza una sola fila aun con dos requests concurrentes.
   - Éxito: `revalidatePath('/panel/events/:id')`, `.../asistencia` y `/account`; devuelve
     `checkIn` con `checkedInAt` ISO y `checkedInBy`.
4. **SSE (`GET /panel/events/[id]/asistencia/stream`):**
   - Reautoriza en cada conexión con `getEventAttendance(id)`: si falla responde JSON 401/403/404.
   - Si autoriza: `ReadableStream` con `Content-Type: text/event-stream; charset=utf-8`,
     `Cache-Control: no-cache, no-transform`, `X-Accel-Buffering: no`.
   - Envía el snapshot inicial como `event: attendance\ndata: <json>\n\n`; agenda ticks secuenciales
     cada ~1 s (el siguiente `setTimeout` recién termina el anterior), reconsulta `getEventAttendance`
     y emite otro `event: attendance` **solo si el JSON cambió**; cada ~15 ticks manda `: ping`.
   - Limpia el timer y cierra el stream en `request.signal` abort/cancel.
5. **Tablero (`AttendanceBoard`, cliente):**
   - Recibe `initial` del servidor y abre `EventSource('/panel/events/<id>/asistencia/stream')`.
   - `onopen` → «En vivo»; `onerror` → «Reconectando…» (EventSource reintenta); al recibir
     `attendance` actualiza el estado sin recargar.
   - Muestra ventana (abierto/abre el…/cerrado), tarjetas **Reservados** (confirmadas),
     **Presentes** (confirmadas con check-in), **Ausentes** (`reservados - presentes`), **%
     asistencia** (redondeado o `—` si no hay reservadas), canceladas como dato aparte y la tabla
     con nombre, email, estado y check-in (hora UTC o «Ausente»/`—`).
6. El CSV del evento (O6) ya incluye `check_in` con la fecha ISO del check-in o vacío.

### O8 · Límites del rol

- No reserva ni cancela: `BookEvent` muestra «Las reservas se hacen con una cuenta de Asistente»;
  las acciones devuelven 403. Sus reservas históricas (si fue promovido desde attendee) son de solo
  lectura.
- No ve ni toca eventos de otro organizador: `getOrganizerEventsPage`, `getEventManagement`,
  `exportEventBookingsCsv`, `getEventAttendance`, `updateEventFromForm` y `deleteEvent` filtran por
  dueño (o `event:manage:any`/admin). En páginas ajenas → `notFound()`/403.
- `/admin` le muestra «Acceso denegado» (no tiene `user:manage`/`role:manage`).
- No solicita rol (no tiene `role:request`).

---

## 6. Admin (`admin`)

Hereda lo público y todo el panel del organizador, pero con `event:manage:any` y el panel
`/admin`. No reserva ni cancela (403).

### AD1 · Entrar a `/admin`

1. `proxy.ts` redirige sin cookie a `/login?next=/admin`; con cookie inválida la página redirige a
   `/login?next=/admin` vía `requirePermission('user:manage')`.
2. Si el usuario autenticado no es admin (p. ej. organizer/attendee) → muestra «Acceso denegado»
   («El panel de administración es solo para administradores.»).
3. En paralelo carga `getPendingRoleRequests()`, `getAdminUsers()` y `getAuditLog()` (las tres
   vuelven a exigir permiso; si no, devuelven listas vacías).
4. La UI tiene tres secciones: **Solicitudes pendientes** (con Aprobar/Rechazar), **Usuarios**
   (formulario de alta + lista con cambio de rol) y **Últimos movimientos** (auditoría).

### AD2 · Aprobar o rechazar una solicitud de rol

1. En `/admin`, cada solicitud pendiente muestra nombre, email, fecha y `RequestActions` con dos
   botones (`decision=approve` / `decision=reject` en el mismo formulario).
2. `reviewRoleRequestAction` lee `requestId` y `decision`; si faltan o la decisión no es válida →
   mensaje. Llama `approveRoleRequest` o `rejectRoleRequest`.
3. Ambas: `requirePermission('role:manage')`; buscan la solicitud por id:
   - no existe → 404 `NOT_FOUND` «La solicitud no existe.»;
   - `status !== 'pending'` → 409 `REQUEST_NOT_PENDING` «La solicitud ya fue revisada.».
4. **Aprobar:** `UPDATE users SET role=requestedRole, updatedAt=now`; `UPDATE role_requests SET
   status='approved', reviewedBy=admin.id, reviewedAt=now`; inserta en `audit_log`
   `action='request_approved'`, `details='Solicitud aprobada: rol organizer'`.
5. **Rechazar:** `UPDATE role_requests SET status='rejected', reviewedBy=admin.id, reviewedAt=now`
   (no cambia `users.role`); inserta en `audit_log` `action='request_rejected'`,
   `details='Solicitud de rol organizer rechazada'`.
6. La action hace `revalidatePath('/admin')` y `redirect('/admin')`. El usuario afectado ve su nuevo
   rol/permisos en su siguiente request (no hay email ni notificación).

### AD3 · Crear un usuario

1. Formulario `CreateUserForm`: nombre, email, contraseña inicial (mínimo 8) y rol inicial
   (`attendee`, `organizer` o `admin`).
2. `createUserAction` lee los campos y llama `createUserByAdmin(name, email, password, role)`.
3. `createUserByAdmin`: `requirePermission('user:manage')`; valida nombre no vacío, email con
   formato básico, contraseña ≥ 8, rol dentro de `USER_ROLES`; errores → 400 `VALIDATION_ERROR`;
   comprueba email único (comparando normalizado); si existe → 409 `EMAIL_TAKEN` con
   `fieldErrors.email`.
4. Genera hash con `hashPassword` de better-auth; inserta `users` (id UUID, email normalizado, rol)
   y `accounts` (`providerId='credential'`, `accountId=userId`, `password=hash`) en dos inserts
   seguidos; no abre sesión del usuario nuevo ni cierra la del admin.
5. Inserta en `audit_log` `action='user_created'`, `details='Cuenta creada con rol <role>'`; la
   action revalida `/admin` y redirige. La contraseña inicial se comparte por fuera (no hay correo).
6. La lista de usuarios muestra todos (incluido el propio admin marcado «Vos»), con rol actual; no
   se muestran hashes ni contraseñas.

### AD4 · Cambiar el rol de otro usuario

1. En la lista de usuarios, para los demás aparece `ChangeUserRoleForm`: select de rol, «Cambiar
   rol», y confirmación en dos pasos («¿Confirmás cambiar el rol de … a …?» → «Confirmar cambio»).
   Para el propio admin no hay formulario (texto «No podés cambiar tu propio rol.»).
2. `changeUserRoleAction` lee `userId` y `role`; llama `changeUserRole(targetUserId, newRole)`.
3. `changeUserRole`: `requirePermission('user:manage')`; valida rol en `USER_ROLES` (400
   `VALIDATION_ERROR`); exige `targetUserId`; si es el propio admin → 400
   `CANNOT_CHANGE_OWN_ROLE`; busca el usuario → 404 `NOT_FOUND`; si ya tiene el rol → 400
   `SAME_ROLE`; si se intenta bajar al último admin (`target.role === 'admin'` y nuevo rol no admin
   con `count(admins) <= 1`) → 409 `LAST_ADMIN`; actualiza `users.role` y `updatedAt`; inserta
   auditoría `role_changed` con `details='<anterior> → <nuevo>'`.
4. Action revalida `/admin` y redirige; el cambio aplica a las sesiones del usuario objetivo en su
   siguiente request. No se puede degradar/ascender al propio admin por esta vía.

### AD5 · Ver la auditoría

- `getAuditLog(limit=20)` (permiso `user:manage`, límite saneado 1–100) hace join del actor y del
  objetivo en `users`, ordena por `createdAt DESC` y devuelve acción, detalle, fecha, nombres y
  email del objetivo.
- En `/admin`, «Últimos movimientos» etiqueta `user_created`, `role_changed`, `request_approved`,
  `request_rejected`; muestra actor → objetivo, detalle y fecha/hora UTC; si no hay filas, «Todavía
  no hay movimientos registrados.». No hay paginación de auditoría hoy (tope 20 por defecto).

### AD6 · Gestionar eventos de cualquier organizador

- En `/panel`, `getOrganizerMetrics` y `getOrganizerEventsPage` no filtran por `organizerId` cuando
  el rol es `admin`: tarjetas y listado cubren **todos** los eventos de la plataforma, con la misma
  paginación de 10.
- `getEventManagement`, `exportEventBookingsCsv`, `getEventAttendance`, `updateEventFromForm` y
  `deleteEvent` permiten cualquier evento por `event:manage:any` (o por el permiso + bypass de
  ownership).
- **Editar** un evento ajeno conserva al dueño original (`organizerId` nunca se reescribe en el
  update). **Crear** un evento como admin asigna `organizerId = admin.id` (la sesión), ya que el
  alta no tiene selector de dueño.
- **Eliminar** cualquier evento cascadea sus tags/agenda/reservas/check-ins igual que O4.
- **Exportar CSV** de cualquier evento (O6) y **asistencia/check-in** de cualquier evento (O7).
- En el detalle público ve «Gestionar evento» si `event:manage:any`.

### AD7 · Reservas y cuenta como admin

- No puede reservar ni cancelar: `createBooking`/`cancelBooking` exigen `booking:create`/
  `booking:cancel`, que no están en `ADMIN_PERMISSIONS`; la UI le muestra «Las reservas se hacen con
  una cuenta de Asistente» en lugar del botón. En el servidor recibe 403.
- `/account` sigue mostrando sus datos y, si tuviera reservas históricas propias (p. ej. cuenta
  promovida), «Mis reservas» en solo lectura; no ve el panel de solicitud de rol porque solo se
  renderiza para `attendee`.
- No puede cambiar su propio rol, no hay borrado/suspensión de usuarios, recuperación/cambio de
  contraseña, CRUD de roles/permisos ni envío de emails.

---

## 7. Tabla resumen de acciones (server/route) por caso

| Caso / rol | Entrada UI (componente/página) | Server action / función | Permiso | Escritura / efecto | Revalidación / redirección |
| --- | --- | --- | --- | --- | --- |
| Registro (visitante) | `RegisterForm` | `registerAction` → `auth.api.signUpEmail` | público | `users` (`attendee`), `accounts` (hash), sesión | `redirect('/account')` |
| Login (visitante) | `LoginForm` | `loginAction` → `auth.api.signInEmail` | público | sesión cookie 7d | `redirect(next)` seguro |
| Logout (cualquiera) | Navbar `<form>` | `logoutAction` → `auth.api.signOut` | sesión | borra sesión | `redirect('/')` |
| Ver home / catálogo / detalle | `app/page.tsx`, `app/events/page.tsx`, `app/events/[slug]/page.tsx` | `getUpcomingEvents`, `getEventsPage`, `getEventCatalogFacets`, `getEventDetailBySlug`, `getSimilarEventsBySlug` | público | lectura | request dinámica |
| API pública | `GET /api/events`, `GET /api/events/[slug]` | `getAllEventsForApi`, `getEventBySlug` | público | lectura | JSON 200/400/404 |
| Solicitar rol (attendee) | `RoleRequestPanel` | `requestOrganizerRoleAction` → `requestOrganizerRole` | `role:request` | insert `role_requests pending` | revalidate `/account`, redirect |
| Cancelar solicitud (attendee) | `RoleRequestPanel` | `cancelOrganizerRoleRequestAction` → `cancelOrganizerRoleRequest` | `role:request` | delete pending propio | revalidate `/account`, redirect |
| Reservar plaza (attendee) | `BookEvent` | `createBookingAction` → `createBooking` | `booking:create` | insert/reactiva `bookings confirmed` atómico | revalidate `/`, `/account`, `/panel`; refresh UI |
| Cancelar reserva (attendee dueño) | `CancelBookingButton` | `cancelBookingAction` → `cancelBooking` | `booking:cancel` | update `bookings cancelled` | revalidate `/`, `/account`, `/panel`; refresh UI |
| Ver QR (attendee) | `app/account/page.tsx` + `QrCode` | `signCheckInToken`, `getCheckInAvailability` | sesión dueño de reserva | lectura; ningún cambio de check-in | — |
| Crear evento (organizer/admin) | `EventForm` (`mode=create`) | `createEventAction` → `createEventFromForm` | `event:create` | `events`, `event_tags`, `event_agenda`; imagen validada | revalidate `/`, `/panel`; redirect `/panel` |
| Editar evento (dueño/admin) | `EventForm` (`mode=edit`) | `updateEventAction` → `updateEventFromForm` | `event:update` + ownership | update `events`, reemplaza tags/agenda; R2 cupo; R4 no aplica acá | revalidate `/`, `/events/<slug>`, `/panel`; redirect `/panel` |
| Borrar evento (dueño/admin) | `DeleteEventButton` | `deleteEventAction` → `deleteEvent` | `event:delete` + ownership | delete `events` + cascada | revalidate `/`, `/panel`; redirect `/panel` |
| Gestionar evento | `app/panel/events/[id]/page.tsx` | `getEventManagement` | `event:create` + ownership | lectura | — |
| Exportar CSV | `GET /panel/events/[id]/export` | `exportEventBookingsCsv` | `event:create` + ownership | lectura; CSV con `check_in` | descarga/JSON error |
| Check-in escaneando QR | `CheckInScanner` → `checkInByToken` | `checkInByToken` → `verifyCheckInToken` + `performCheckIn` | `attendance:checkin` + ownership | insert `check_ins` idempotente; `alreadyCheckedIn` | revalidate panel/asistencia/account |
| Check-in fallback email | `CheckInScanner` → `checkInByEmail` | `checkInByEmail` → `performCheckIn` | `attendance:checkin` + ownership | ídem; busca por email normalizado | ídem |
| Tablero en vivo | `AttendanceBoard` + `EventSource` | `GET .../asistencia/stream` → `getEventAttendance` (tick ~1 s) | `attendance:checkin` + ownership en cada conexión | lectura | SSE `event: attendance` sólo si cambia |
| Aprobar/rechazar solicitud (admin) | `RequestActions` | `reviewRoleRequestAction` → `approveRoleRequest`/`rejectRoleRequest` | `role:manage` | update `users.role`/`role_requests` + `audit_log` | revalidate `/admin`; redirect `/admin` |
| Crear usuario (admin) | `CreateUserForm` | `createUserAction` → `createUserByAdmin` | `user:manage` | insert `users` + `accounts` (hash) + `audit_log` | revalidate `/admin`; redirect `/admin` |
| Cambiar rol (admin) | `ChangeUserRoleForm` | `changeUserRoleAction` → `changeUserRole` | `user:manage` | update `users.role`, `audit_log` | revalidate `/admin`; redirect `/admin` |
| Ver auditoría/usuarios (admin) | `/admin` | `getAuditLog`, `getAdminUsers`, `getPendingRoleRequests` | `user:manage`/`role:manage` | lectura | — |

> Las funciones internas (`createEventFromForm`, `createBooking`, `checkInByToken`, etc.) son las que
> hacen las validaciones y escrituras; las acciones con sufijo `Action` son las que usa la UI con
> `useActionState` y las que revalidan/redirigen. Los tests de acciones llaman a las primeras contra
> SQLite en memoria; los de UI no existen a propósito (ADR-009).

---

## 8. Transiciones de estado

```
users.role:    attendee ──(admin aprueba solicitud)──▶ organizer
               attendee/organizer/admin ──(admin cambia rol)──▶ attendee|organizer|admin
               (nunca cambia el propio rol del admin; nunca se queda sin admin)

role_requests: pending ──(admin aprueba)──▶ approved
               pending ──(admin rechaza)──▶ rejected
               pending ──(attendee cancela)──▶ eliminada

bookings:      (sin fila) ──(reserva)──▶ confirmed
               confirmed ──(cancela antes de startsAt)──▶ cancelled
               cancelled ──(rebook antes de startsAt y con cupo)──▶ confirmed (misma fila)

check_ins:     (sin fila) ──(check-in en ventana y reserva confirmed)──▶ registrada
               registrada ──(segundo escaneo)──▶ igual, alreadyCheckedIn=true (misma fila/hora)

events:        (sin fila) ──(alta)──▶ publicado (activo)
               activo ──(edición)──▶ activo (mismos tags/agenda reemplazados)
               activo ──(borrado)──▶ eliminado + cascada tags/agenda/bookings/check_ins
               próximo (startsAt >= ahora) ──(pasa startsAt)──▶ en curso/pasado para reservas;
               ventana de check-in: not_started ─(startsAt)─▶ open ─(endsAt o fin día UTC)─▶ closed
```

---

## 9. Códigos de error por dominio

| Dominio | Código | HTTP | Cuándo / mensaje |
| --- | --- | --- | --- |
| Auth | `UNAUTHENTICATED` / `FORBIDDEN` | 401 / 403 | `requireUser`/`requireRole`/`requirePermission`; mensajes de sesión/permiso |
| Eventos | `VALIDATION_ERROR` | 400 | campos inválidos; `fieldErrors` por campo |
| Eventos | `ORGANIZER_FIELD_REJECTED` | 400 | el form intenta mandar `organizer`/`organizerId` |
| Eventos | `NOT_FOUND` | 404 | evento inexistente en editar/borrar |
| Eventos | `FORBIDDEN` | 403 | organizer ajeno tocando evento ajeno |
| Reservas | `EVENT_NOT_FOUND` / `BOOKING_NOT_FOUND` | 404 | evento/reserva inexistente |
| Reservas | `EVENT_PAST` / `EVENT_FULL` / `ALREADY_BOOKED` | 409 | evento ya empezó, sin cupo o reserva confirmada previa |
| Reservas | `BOOKING_ALREADY_CANCELLED` / `CANCEL_NOT_ALLOWED` | 409 | reserva ya cancelada o evento ya iniciado |
| Check-in | `INVALID_TOKEN` | 400 | token ausente/manipulado/formato inválido; «El código QR no es válido.» |
| Check-in | `WRONG_EVENT` | 409 | QR válido de otro evento o reserva de otro evento |
| Check-in | `INVALID_EMAIL` | 400 | fallback manual con email mal formado |
| Check-in | `BOOKING_NOT_FOUND` | 404 | email sin reserva en ese evento (o booking inexistente) |
| Check-in | `BOOKING_CANCELLED` | 409 | reserva cancelada; no admite check-in |
| Check-in | `CHECKIN_NOT_STARTED` / `CHECKIN_CLOSED` | 409 | fuera de la ventana de check-in |
| Check-in | `CHECKIN_FAILED` | 500 | no se pudo releer la fila de check-in tras el insert |
| Admin | `REQUEST_PENDING` | 409 | segunda solicitud pendiente del mismo usuario |
| Admin | `NOT_FOUND` / `REQUEST_NOT_PENDING` | 404 / 409 | solicitud o usuario inexistente; solicitud ya revisada |
| Admin | `VALIDATION_ERROR` | 400 | campos inválidos al crear usuario/rol |
| Admin | `EMAIL_TAKEN` | 409 | email ya registrado al crear usuario |
| Admin | `CANNOT_CHANGE_OWN_ROLE` / `SAME_ROLE` | 400 | admin intenta cambiarse a sí mismo o al mismo rol |
| Admin | `LAST_ADMIN` | 409 | se intenta degradar al último admin |

Los códigos son parte del contrato de las server actions (tests); la UI muestra siempre el
`message` en español y, cuando aplica, `fieldErrors` junto a cada campo.

---

## 10. Dónde está cada pieza

| Archivo | Qué contiene |
| --- | --- |
| `proxy.ts` | Guardia optimista de cookie en `/panel/:path*`, `/admin/:path*`, `/account` |
| `lib/auth/auth.ts` + `secret.ts` | better-auth sobre Drizzle; `resolveAuthSecret` (también firma QR) |
| `lib/auth/actions.ts` | `registerAction`, `loginAction`, `logoutAction`, `safeNext` |
| `lib/auth/guards.ts` + `permissions.ts` + `session.ts` | Guards 401/403, matriz rol→permisos, `getCurrentUser` |
| `lib/actions/event.actions.ts` | `getUpcomingEvents`, `getEventsPage`, facetas, detalle/similares, `createEventFromForm`, `updateEventFromForm`, `deleteEvent`, wrappers `*Action` |
| `lib/actions/booking.actions.ts` + `lib/bookings/*` | `createBooking`, `cancelBooking`, «mis reservas», contadores, `getEventManagement`, métricas SQL/paginación, export CSV |
| `lib/actions/checkin.actions.ts` + `lib/checkin/*` + `lib/auth/secret.ts` | `checkInByToken`, `checkInByEmail`, `getEventAttendance`; token HMAC, ventana, QR, snapshot |
| `lib/actions/admin.actions.ts` | Solicitudes de rol, aprobar/rechazar, crear usuario, cambiar rol, listas, auditoría |
| `app/account/page.tsx` + `components/account/RoleRequestPanel.tsx` | Cuenta, «Mis reservas», «Ver mi QR», solicitud de rol |
| `app/panel/**`, `components/panel/**` | Tablero paginado, CRUD de eventos, gestión, asistencia y tabla |
| `app/admin/page.tsx`, `components/admin/**` | Panel de administración |
| `app/events/page.tsx`, `app/events/[slug]/page.tsx`, `app/page.tsx`, `components/Event*` | Público: home, catálogo, detalle y tarjetas |
| `app/api/events/**` | API pública de solo lectura |
| `app/panel/events/[id]/export/route.ts` | Descarga CSV |
| `app/panel/events/[id]/asistencia/{page.tsx,stream/route.ts}` | Pantalla de asistencia y SSE autenticado |
| `lib/db/schema.ts` + `drizzle/0000–0004` | Tablas, índices, CHECKs, UNIQUE y FK en cascada (sin migración nueva en F4) |

---

## 11. Límites actuales (y qué queda para F5)

- **Sin emails transaccionales:** no hay invitaciones, recuperación ni cambio de contraseña; el
  admin crea cuentas con contraseña inicial y la comparte por fuera. Un usuario no puede cambiar su
  propia contraseña hoy.
- **Sin borrado/suspensión de usuarios** ni CRUD de roles/permisos (roles fijos en schema/matriz).
- **Reservas:** un solo email por evento (`UNIQUE(event_id, attendee_email)`), sin lista de espera
  ni reservas de invitados; `capacity null` es sin límite.
- **Check-in:** QR estático firmado con `AUTH_SECRET` (rotar el secreto invalida pases y sesiones);
  sin revocación individual ni rotación de pase; `BarcodeDetector` depende del navegador (fallback
  email cubre el flujo); el SSE consulta la base cada ~1 s por conexión y está pensado para el
  proceso Node local; comportamiento en serverless y límites de conexión se revisan en F5.
- **Calidad/deploy:** accesibilidad/cobertura/tokens y despliegue (Cloudflare D1 + Workers/OpenNext
  o Postgres accesible desde Cuba, o demo por Cloudflare Tunnel) quedan para F5 (ADR-010).
