# 04 — Usuarios, roles y permisos

> **Fecha:** 2026-12-18 · **Estado:** describe lo implementado hasta F4 · **Flujos paso a paso por rol y caso de uso:** [`06-flujos-por-rol-y-caso-de-uso.md`](06-flujos-por-rol-y-caso-de-uso.md) · **Fuentes de verdad:**
> `lib/db/schema.ts` (roles), `lib/auth/permissions.ts` (matriz rol→permisos), `lib/auth/guards.ts`
> (`requireRole` / `requirePermission`) y `proxy.ts` (guardia optimista de rutas).

---

## 1. Quién interactúa con la aplicación

Hay **cuatro tipos de persona**, pero solo tres son roles guardados en la base (`users.role`):

| Persona | ¿Tiene cuenta? | Rol en la base | Cómo llega ahí |
| --- | --- | --- | --- |
| **Visitante anónimo** | No | — (sin sesión) | Entra directo al sitio |
| **Asistente** | Sí | `attendee` | Se registra en `/register` (único rol posible al registrarse) |
| **Organizador** | Sí | `organizer` | Un **admin** aprueba su solicitud de rol desde `/admin`, o un admin crea la cuenta con ese rol |
| **Admin** | Sí | `admin` | Cuenta seed de desarrollo (`admin@devevents.dev`) o un admin existente lo crea/promueve desde `/admin`. **Nunca** se obtiene registrándose |

> El registro público (`/register`) **siempre** crea `attendee` e ignora cualquier campo `role` que
> alguien intente inyectar. No existe un rol «viewer/lector»: ver eventos es público.

### Roles de desarrollo (solo base local)

Los crea `lib/db/seed.ts` con contraseña **solo si la base es local (`file:`) y fuera de producción**:

| Email | Contraseña | Rol |
| --- | --- | --- |
| `organizador@devevents.dev` | `dev-organizer-2026` | `organizer` |
| `admin@devevents.dev` | `dev-admin-2026` | `admin` |

En una base remota/producción el seed no crea esas contraseñas; el admin de arranque se define por
fuera (seed/BD) y desde ahí se crean o promueven las demás cuentas.

---

## 2. Qué puede hacer cada uno

### 2.1 Visitante anónimo (sin sesión)

- Ver la **home** (`/`) ahora es una vitrina: hero en español, **buscador** y hasta **6 eventos
  próximos** (`startsAt >= ahora`, orden ascendente) con badges «Últimos lugares»/«Cupo completo»;
  enlace «Ver todos los eventos».
- Explorar el **catálogo `/events`**: búsqueda `q`, filtros `tag` y `mode`, selector
  **Próximos/Pasados** (por defecto próximos), paginación de **9** con Anterior/Siguiente y estado
  vacío. Los eventos pasados se consultan con `?view=past` (orden descendente), no en la home.
- Ver el **detalle** de un evento (`/events/[slug]`): fecha, hora, ubicación, agenda, tags, organizador
  y eventos similares.
- Consumir la **API pública de solo lectura**: `GET /api/events` y `GET /api/events/[slug]`.
- Registrarse (`/register`) o iniciar sesión (`/login`).
- **No** puede: reservar (la reserva la hace una cuenta de Asistente), entrar a `/account`,
  `/panel` ni `/admin`. Si escribe esas rutas, `proxy.ts` lo manda a `/login?next=…` (o la página
  muestra «Acceso denegado»). El detalle le muestra «Iniciar sesión para reservar».
- La API ya no permite crear eventos (`POST /api/events` retirado; responde 405).

### 2.2 Asistente (`attendee`)

Todo lo del visitante, más:

- Iniciar/cerrar sesión (cookie de 7 días) y ver `/account`: nombre, email, rol y cerrar sesión.
- **Solicitar ser organizador** desde `/account` («Publicar eventos» → «Solicitar ser organizador»):
  crea una fila `pending` en `role_requests`. Reglas:
  - una sola solicitud pendiente por usuario (una segunda → 409);
  - se puede **cancelar** mientras está pendiente (se borra la fila);
  - solo se puede pedir `organizer`; pedir `admin` no está permitido;
  - mientras está pendiente, `/account` muestra «Solicitud pendiente» con la fecha.
- Cuando un admin aprueba, el usuario pasa a `organizer` y el cambio aplica en la siguiente
  petición (no hace falta re-login); si lo rechazan, sigue como `attendee`.
- **No** puede acceder a `/panel` (ve «Acceso denegado»), ni crear/editar/borrar eventos, ni entrar a
  `/admin`. Sus permisos son `role:request`, `booking:create` y `booking:cancel`.
- En F3 **reserva plazas** y las cancela (ver 2.5): el email de la reserva sale de su cuenta y
  ve «Mis reservas» en `/account`. Es el **único rol** con `booking:create` y `booking:cancel`.
- **Check-in (F4):** en `/account`, cada reserva confirmada con ventana no cerrada tiene «Ver mi QR»
  (QR firmado server-side). Antes de `startsAt` indica cuándo abre el check-in; en curso pide
  mostrarlo al organizador; cuando la ventana cerró muestra «Este evento ya pasó.» y ya no hay QR.
  El asistente **no** puede escanear ni hacer check-in por sí mismo; lo registra el organizador
  dueño o un admin.

### 2.3 Organizador (`organizer`)

Todo lo del visitante (ver eventos públicos, login, cuenta), más:

- En la **Navbar** ve «Panel» (`/panel`).
- `/panel` lista **solo sus propios eventos** (no ve los de otros organizadores en el panel).
- **Crear eventos** en `/panel/events/new` (formulario multipart): título, descripción, resumen,
  fecha/hora (hora de pared UTC), fin, lugar, ubicación, modalidad, audiencia, cupo, tags, agenda,
  slug opcional e imagen obligatoria.
- **Editar** sus eventos en `/panel/events/[id]/edit` e **imagen opcional**: si no se envía una nueva,
  se conserva la actual. La capacidad no puede quedar por debajo de las reservas confirmadas
  (error de campo; las canceladas no cuentan).
- **Borrar** sus eventos con confirmación en diálogo (hard delete; cascadea tags/agenda y reservas);
  el diálogo avisa cuántas reservas asociadas se eliminarán («También se eliminarán N reservas
  asociadas.»).
- La **imagen** se valida antes de tocar el almacén: JPEG, PNG o WebP, máximo 5 MB y firma de bytes
  coincidente con el MIME (un `.exe` renombrado a `.png` se rechaza sin consumir subida). Si hay
  credenciales de ImageKit se usa ImageKit; si no, solo en desarrollo se guarda en `public/uploads/`.
- El **organizador de sus eventos sale de la sesión**; el formulario no puede elegir otro dueño
  (`organizer`/`organizerId` se rechazan con 400).
- **No puede tocar eventos ajenos**: si intenta editar/borrar un evento de otro organizador recibe
  403 y nada cambia; un id inexistente o ajeno en la página de edición muestra «Evento no encontrado».
- **No reserva ni cancela plazas**: las reservas y cancelaciones son solo para cuentas de
  **Asistente**; el detalle le muestra «Las reservas se hacen con una cuenta de Asistente» y en el
  servidor recibe 403. Si tuviera una reserva histórica (de antes de ser promovido), la ve en
  «Mis reservas» en solo lectura, sin botón de cancelar.
- En `/panel` ve el **tablero de métricas** de sus eventos y en cada fila confirmadas/cupo,
  canceladas, barra de ocupación y **«Gestionar»**. El listado está **paginado de a 10**
  (`/panel?page=N`, Anterior/Siguiente); los KPIs globales salen de agregados SQL y aplican a todos
  los eventos, no solo a la página.
- **Gestión por evento** (`/panel/events/[id]`, dueño o admin): KPIs de confirmadas/total/canceladas/
  disponibles y ocupación, tabla de reservas (nombre, email, estado, fecha, check-in `—`), **Exportar
  CSV** (`/panel/events/[id]/export`), Ver/Editar/Eliminar. No accede a eventos ajenos (notFound).
  En el detalle público ve el link «Gestionar evento» solo si es el dueño. La tarjeta de confirmadas
  muestra cuántos presentes hay.
- **Asistencia en vivo** (`/panel/events/[id]/asistencia`, dueño o admin): escáner QR con
  `BarcodeDetector` y cámara (Chrome/Edge en localhost o HTTPS; si no hay soporte/permiso, aviso y
  **entrada manual por email**), tablero en vivo por SSE (reservados, presentes, ausentes, %
  asistencia y tabla) y link «Exportar CSV». También entra desde «Asistencia» en `/panel`. Sólo
  eventos propios: un evento ajeno o inexistente da «Evento no encontrado»/403 en acciones.
  - **Reglas de check-in:** sólo reservas `confirmed`; reserva cancelada → 409; evento antes de
    `startsAt` → «El check-in abre cuando empieza el evento.»; después de `endsAt` (o del final del
    día UTC del inicio si no hay `endsAt`) → «El check-in de este evento ya cerró.». Escanear dos
    veces la misma reserva devuelve «Ya tenía check-in: … No se duplicó» con la hora original (una
    sola fila `check_ins`). Un QR manipulado → «El código QR no es válido.»; uno de otro evento →
    «Este QR pertenece a otro evento.».
- **No** accede a `/admin` (solo admin). No puede solicitar rol (ya es organizador).
- Permisos: `event:create`, `event:update`, `event:delete`, `attendance:checkin` (la propiedad del
  evento se verifica aparte; el bypass total es de admin con `event:manage:any`). No tiene permisos
  de reserva.

### 2.4 Admin (`admin`)

Todo lo del organizador, más las capacidades de administración:

- En la **Navbar** ve «Admin» (`/admin`) y «Panel» (`/panel`).
- En `/panel` ve **todos los eventos** de la plataforma con sus métricas agregadas y puede
  editar/borrar/gestionar cualquiera; al editar un evento ajeno **conserva el dueño original**.
- **Gestionar** cualquier evento en `/panel/events/[id]` (KPIs, reservas, export CSV) y ver «Gestionar
  evento» en cualquier detalle público.
- **Asistencia en vivo y check-in** de cualquier evento (`/panel/events/[id]/asistencia`): mismo
  escáner, fallback por email, tablero SSE y CSV; `checked_in_by` guarda al admin que registró el
  check-in. Puede hacer check-in en eventos de cualquier organizador.
- `/admin` (solo `admin`; un organizer/attendee recibe «Acceso denegado»):
  - **Solicitudes pendientes**: nombre, email, fecha y pedido; botones **Aprobar** (pasa el usuario a
    `organizer`, marca la solicitud como `approved`, guarda `reviewed_by`/`reviewed_at`) y **Rechazar**
    (no cambia el rol, marca `rejected`). Si la solicitud ya fue revisada → 409.
  - **Usuarios**: lista sin datos de credenciales; **cambiar rol** de otros usuarios
    (`attendee`/`organizer`/`admin`) con confirmación en dos pasos. Reglas: no puede cambiar su
    propio rol (400), no puede poner el mismo rol que ya tiene (400), no se degrada al último admin
    (guard defensivo), usuario inexistente → 404.
  - **Crear usuario**: nombre, email, contraseña inicial (mínimo 8) y rol inicial (incluido
    Administrador). Crea `users` + `accounts` con el hash de better-auth sin abrir la sesión del nuevo
    usuario; email normalizado y único (409 si existe). La contraseña inicial la comparte el admin
    por fuera (no hay envío de emails).
  - **Últimos movimientos**: auditoría de las acciones de administración (ver abajo).
- **Auditoría** (`audit_log`): cada aprobación, rechazo, cambio de rol y creación de usuario guarda
  actor, objetivo, acción (`request_approved`, `request_rejected`, `role_changed`, `user_created`),
  detalle y fecha. Se muestra en `/admin`.
- **No reserva ni cancela plazas** (solo el rol `attendee` puede; 403 para el admin). Conserva
  todas las capacidades de organización y administración, y **exporta CSV** de reservas de cualquier
  evento.
- **No** puede: cambiar su propio rol; crear roles/permisos personalizados (los roles son fijos);
  borrar o suspender usuarios (no implementado); editar contraseñas de usuarios existentes (no hay
  flujo de cambio de contraseña todavía).
- Permisos: todos los de la matriz salvo `booking:create` y `booking:cancel` (`event:create`,
  `event:update`, `event:delete`, `event:manage:any`, `attendance:checkin`, `role:request` —aunque la
  UI no le ofrece solicitar rol—, `role:manage`, `user:manage`).

### 2.5 Asistentes a un evento (reservas F3 y check-in F4 implementados)

«Asistente de un evento» **no es un rol de cuenta**: es una **relación** entre una persona y un
evento. No hay que crear un rol nuevo ni cambiar `users.role` cuando alguien reserva.

- **Rol de cuenta** (`users.role`): qué puede hacer la persona en la aplicación (`attendee`,
  `organizer`, `admin`).
- **Reserva** (`bookings`, F3): una fila `event_id` + `attendee_email` + `user_id` (`status`
  `confirmed`/`cancelled`, `UNIQUE(event_id, attendee_email)`) y control de cupo atómico contra
  `events.capacity`. **Solo las cuentas con rol `attendee` reservan y cancelan** (decisión
  2026-12-17, opción A; `organizer`/`admin` reciben 403 y no ven «Reservar plaza»). El email de la
  reserva sale de la cuenta; sin sesión se pide iniciar sesión. `capacity null` = sin límite.
- **Cancelación**: solo el dueño de la reserva y solo si el evento no empezó; la fila queda
  `cancelled`, libera cupo y no cuenta para el límite. Volver a reservar reactiva la misma fila.
- **Asistencia real** (`check_ins`, F4): una fila por reserva (`UNIQUE(booking_id)`), creada por el
  organizador dueño (o admin) al escanear el QR o ingresar el email en la pantalla de asistencia;
  `checked_in_by` referencia al usuario que hizo el check-in. El check-in es idempotente y la ventana
  es `startsAt`..`endsAt` (o fin del día UTC del inicio) con bordes inclusivos (ADR-014).
- Quién ve la lista de reservas de un evento: el **organizador dueño** o un **admin**, en
  `/panel/events/[id]` (tabla con nombre, email, estado, fecha y check-in; columna llenada por F4) y
  vía export CSV (`nombre,email,estado,fecha_reserva,check_in`). `/panel` muestra el tablero de
  métricas (confirmadas, total, canceladas, ocupación media) y por fila confirmadas/cupo + ocupación.
  El tablero en vivo (`/panel/events/[id]/asistencia`) muestra reservados, presentes, ausentes y %
  de asistencia, actualizado por SSE en ~1 s sin recargar.

P11 quedó resuelto: reserva con sesión y **solo rol `attendee`**; el email de la reserva es el de la
cuenta y el rol no cambia. «Mis reservas» en `/account` lista las propias (confirmadas y canceladas);
una cuenta promovida las ve en solo lectura, sin cancelar.

---

## 3. Matriz de permisos (`lib/auth/permissions.ts`)

| Permiso | Para qué | `attendee` | `organizer` | `admin` |
| --- | --- | :---: | :---: | :---: |
| `role:request` | Solicitar el rol de organizador | ✅ | — | ✅ |
| `event:create` | Crear eventos | — | ✅ | ✅ |
| `event:update` | Editar eventos propios | — | ✅ | ✅ |
| `event:delete` | Borrar eventos propios | — | ✅ | ✅ |
| `event:manage:any` | Editar/borrar eventos de cualquier organizador y ver todos en `/panel` | — | — | ✅ |
| `booking:create` | Reservar una plaza en un evento | ✅ | — | — |
| `booking:cancel` | Cancelar la reserva propia | ✅ | — | — |
| `attendance:checkin` | Escanear/registrar check-in y ver la asistencia en vivo de eventos propios (o todos si es admin) | — | ✅ | ✅ |
| `role:manage` | Aprobar/rechazar solicitudes de rol | — | — | ✅ |
| `user:manage` | Listar/crear usuarios, cambiar roles y ver auditoría | — | — | ✅ |

Cómo se hace cumplir:

1. **Server actions**: `requirePermission(permiso)` (o `requireRole` para las lecturas de panel) en
   cada action sensible; el resultado es `{ ok: true, user }` o `{ ok: false, code }` con
   `UNAUTHENTICATED` (401) / `FORBIDDEN` (403). Las páginas del panel/admin también verifican y
   redirigen o muestran «Acceso denegado».
2. **`proxy.ts`**: guardia optimista por cookie sobre `/panel/**`, `/admin/**` y `/account`; si no hay
   cookie, redirige a `/login?next=…`. No reemplaza la verificación real (la cookie puede ser
   inválida o vencida).
3. **UI**: la Navbar y los botones solo se muestran según rol/permisos; ocultar no es seguridad.

Fechas: la sesión se lee solo en el servidor (`getCurrentUser()` lee `users.role` de la base en cada
petición; si el valor no fuera un rol válido, cae a `attendee`). Un cambio de rol aplica en la
siguiente petición.

---

## 4. Recorridos completos

| Camino | Resultado |
| --- | --- |
| `/register` (nombre, email, contraseña) | Crea la cuenta como `attendee`; sesión de 7 días; redirige a `/account`. Cualquier `role` enviado se ignora |
| Asistente → `/account` → «Solicitar ser organizador» | Crea `role_requests` `pending`; se puede cancelar. Repetir → 409 |
| Admin → `/admin` → Aprobar solicitud | Usuario pasa a `organizer`; solicitud `approved`; `audit_log` `request_approved` |
| Admin → `/admin` → Rechazar solicitud | Usuario sigue `attendee`; solicitud `rejected`; `audit_log` `request_rejected` |
| Admin → `/admin` → Cambiar rol de otro usuario | Actualiza `users.role` + `updatedAt`; `audit_log` `role_changed` con `de → a` |
| Admin → `/admin` → Crear usuario | Crea `users` + `accounts` (hash); `audit_log` `user_created`; puede nacer con cualquier rol |
| Organizador → `/panel` → alta/edición/borrado | Solo sus eventos; validación de campos/imagen antes de guardar; `created`/`updated` en la base |
| Asistente → detalle del evento → «Reservar plaza» | Crea `bookings` confirmada con email de la cuenta y `user_id`; `EVENT_FULL`/`ALREADY_BOOKED`/`EVENT_PAST` según reglas; contador real actualizado. Organizer/admin: 403 y mensaje «Las reservas se hacen con una cuenta de Asistente» |
| Dueño de la reserva → detalle o `/account` → «Cancelar reserva» | Pasa a `cancelled` y libera cupo (evento no iniciado); rebook reactiva la misma fila |
| Dueño o admin → `/panel` → «Exportar CSV» | Descarga `reservas-<slug>.csv`; una reserva ajena (organizer) o un attendee recibe 403 |
| Dueño o admin → `/panel/events/[id]` | KPIs del evento (confirmadas/cupo, total, canceladas, disponibles, ocupación) y tabla de reservas; otro organizer/inexistente → «Evento no encontrado» |
| Dueño o admin → `/panel` | Tablero de métricas globales (eventos próximos/pasados, confirmadas, canceladas, ocupación media) y «Gestionar» por evento |
| Dueño o admin → `/panel/events/[id]/asistencia` | Escáner QR (o email manual) + tablero SSE (reservados/presentes/ausentes/%); doble escaneo no duplica; fuera de ventana/cancelada/QR inválido → 409/400 con mensaje |
| Dueño o admin → `/panel/events/[id]/export` | CSV con `check_in` (fecha/hora ISO del check-in o vacío) |
| Attendee → `/account` → reserva confirmada → «Ver mi QR» | QR firmado visible si la ventana no cerró; en curso permite mostrarlo al organizador; cerrado muestra «Este evento ya pasó.» |
| Cualquiera sin sesión → `/panel`, `/admin`, `/account` | 307 a `/login?next=…` |
| Asistente u organizador → `/admin` | «Acceso denegado» (la sesión es válida, falta permiso) |

---

## 5. Límites actuales y próximos pasos

- **Roles fijos**: para agregar un rol nuevo hay que tocar `USER_ROLES` (schema + migración), la
  matriz y la UI; no hay CRUD de roles/permisos (Opción A, ADR-011). Si se necesitara, el camino es
  tablas `roles`/`permissions` y hacer que `can()` las lea.
- **Sin emails**: no hay invitaciones ni recuperación de contraseña; el admin crea cuentas con
  contraseña inicial. Un flujo de «cambiar mi contraseña» y de recuperación queda para F5 si aparece
  un proveedor de correo.
- **Métricas (F3.5/F4)**: hay agregados de reservas/cupo/ocupación y conteos de asistencia/check-in;
  no hay series históricas ni gráficos (tarjetas y barras CSS); `attendance:checkin` quedó cubierto.
- **Sin borrado/suspensión de usuarios**; el guard `LAST_ADMIN` ya está preparado para cuando exista.
- **Reservas (F3)**: implementadas con sesión obligatoria, cupo atómico, cancelación propia y CSV;
  no hay lista de espera ni reservas de invitados.
- **Check-in (F4)**: implementado para dueño del evento o admin, con QR firmado HMAC, fallback por
  email, ventana 1A e idempotencia en `check_ins`; sin revocación/rotación individual de QR (pase
  estático) y sin validación de documento. `BarcodeDetector` depende del navegador; el fallback por
  email cubre el resto. El SSE con polling a la base está pensado para el proceso Node local (el
  comportamiento en serverless se evalúa en F5).
- **Métricas globales del admin** (mencionadas en la persona Admin del producto) no están
  implementadas todavía.

---

## 6. Dónde vive cada cosa

| Archivo | Responsabilidad |
| --- | --- |
| `lib/db/schema.ts` | `USER_ROLES`, `REQUESTABLE_ROLES`, tablas `users`, `role_requests`, `audit_log`, CHECKs |
| `lib/auth/permissions.ts` | Constantes de permisos, matriz rol→permisos, `can(role, permiso)` |
| `lib/auth/guards.ts` | `requireUser`, `requireRole`, `requirePermission` (401/403) |
| `lib/auth/session.ts` | `getCurrentUser`, `AuthUser`, `UserRole` |
| `lib/auth/actions.ts` | Registro (siempre `attendee`), login, logout |
| `lib/actions/admin.actions.ts` | Solicitud/cancelación de rol, aprobar/rechazar, crear usuario, cambio de rol, lecturas admin, auditoría |
| `lib/actions/event.actions.ts` | CRUD de eventos propios con `requirePermission` y ownership |
| `lib/actions/booking.actions.ts` + `lib/bookings/csv.ts` | `createBooking` atómico, `cancelBooking`, «mis reservas», contadores y export CSV |
| `lib/checkin/{token,window,qr,attendance}.ts` + `lib/actions/checkin.actions.ts` | Token HMAC, ventana 1A, QR, snapshot; `checkInByToken`, `checkInByEmail`, `getEventAttendance` con permisos y ownership |
| `components/panel/CheckInScanner.tsx`, `AttendanceBoard.tsx`, `components/QrCode.tsx` | Escáner cámara+email, tablero SSE cliente y QR SVG |
| `app/panel/events/[id]/asistencia/{page.tsx,stream/route.ts}` | Pantalla de asistencia (dueño/admin) y stream SSE autenticado |
| `lib/auth/secret.ts` | `resolveAuthSecret()` compartido por better-auth y la firma de QR |
| `app/panel/events/[id]/export/route.ts` | Descarga CSV de reservas (dueño/admin) |
| `app/panel/events/[id]/page.tsx` | Gestión del evento: KPIs, ocupación y tabla de reservas |
| `components/panel/MetricCard.tsx` + `OccupancyBar.tsx` | Tarjetas KPI y barra de ocupación accesible |
| `proxy.ts` | Guardia optimista de cookie en `/panel/**`, `/admin/**`, `/account` |
| `app/admin/**` | Panel de administración (solicitudes, usuarios, alta, auditoría, boundaries) |
| `app/panel/page.tsx` | Tablero paginado (10) + métricas SQL; alta/edición/borrado |
| `app/events/page.tsx` | Catálogo público con filtros y paginación |
| `lib/events/availability.ts` + `components/EventCard.tsx` | Badge de disponibilidad y tarjeta con badge |
| `app/account/page.tsx` + `components/account/RoleRequestPanel.tsx` | Cuenta y solicitud de rol |
| `docs/01-adr-stack.md` (ADR-005, ADR-007, ADR-011, ADR-012, ADR-014) | Decisiones de identidad, roles, RBAC, reservas y check-in |
