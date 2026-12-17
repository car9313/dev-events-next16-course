# 04 — Usuarios, roles y permisos

> **Fecha:** 2026-12-17 · **Estado:** describe lo implementado hasta F2.5 · **Fuentes de verdad:**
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

- Ver la **home** (`/`) con los próximos eventos ordenados por fecha.
- Ver el **detalle** de un evento (`/events/[slug]`): fecha, hora, ubicación, agenda, tags, organizador
  y eventos similares.
- Consumir la **API pública de solo lectura**: `GET /api/events` y `GET /api/events/[slug]`.
- Registrarse (`/register`) o iniciar sesión (`/login`).
- **No** puede: reservar todavía (F3), entrar a `/account`, `/panel` ni `/admin`. Si escribe esas
  rutas, `proxy.ts` lo manda a `/login?next=…` (o la página muestra «Acceso denegado»).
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
  `/admin`. Sus permisos son solo `role:request`.
- En F3 (reservas) el rol `attendee` se usará para reservar; la decisión de reservar con sesión o
  como invitado por email está pendiente de confirmar.

### 2.3 Organizador (`organizer`)

Todo lo del visitante (ver eventos públicos, login, cuenta), más:

- En la **Navbar** ve «Panel» (`/panel`).
- `/panel` lista **solo sus propios eventos** (no ve los de otros organizadores en el panel).
- **Crear eventos** en `/panel/events/new` (formulario multipart): título, descripción, resumen,
  fecha/hora (hora de pared UTC), fin, lugar, ubicación, modalidad, audiencia, cupo, tags, agenda,
  slug opcional e imagen obligatoria.
- **Editar** sus eventos en `/panel/events/[id]/edit` e **imagen opcional**: si no se envía una nueva,
  se conserva la actual.
- **Borrar** sus eventos con confirmación en diálogo (hard delete; cascadea tags/agenda y futuras
  reservas).
- La **imagen** se valida antes de tocar el almacén: JPEG, PNG o WebP, máximo 5 MB y firma de bytes
  coincidente con el MIME (un `.exe` renombrado a `.png` se rechaza sin consumir subida). Si hay
  credenciales de ImageKit se usa ImageKit; si no, solo en desarrollo se guarda en `public/uploads/`.
- El **organizador de sus eventos sale de la sesión**; el formulario no puede elegir otro dueño
  (`organizer`/`organizerId` se rechazan con 400).
- **No puede tocar eventos ajenos**: si intenta editar/borrar un evento de otro organizador recibe
  403 y nada cambia; un id inexistente o ajeno en la página de edición muestra «Evento no encontrado».
- **No** accede a `/admin` (solo admin). No puede solicitar rol (ya es organizador).
- Permisos: `event:create`, `event:update`, `event:delete` (la propiedad del evento se verifica aparte;
  el bypass total es de admin con `event:manage:any`).

### 2.4 Admin (`admin`)

Todo lo del organizador, más las capacidades de administración:

- En la **Navbar** ve «Admin» (`/admin`) y «Panel» (`/panel`).
- En `/panel` ve **todos los eventos** de la plataforma y puede editar/borrar cualquiera; al editar
  un evento ajeno **conserva el dueño original**.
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
- **No** puede: cambiar su propio rol; crear roles/permisos personalizados (los roles son fijos);
  borrar o suspender usuarios (no implementado); editar contraseñas de usuarios existentes (no hay
  flujo de cambio de contraseña todavía).
- Permisos: todos los de la matriz (`event:create`, `event:update`, `event:delete`,
  `event:manage:any`, `role:request` —aunque la UI no le ofrece solicitar rol—, `role:manage`,
  `user:manage`).

### 2.5 Asistentes a un evento (F3/F4 — todavía no implementado)

«Asistente de un evento» **no es un rol de cuenta**: es una **relación** entre una persona y un
evento. No hay que crear un rol nuevo ni cambiar `users.role` cuando alguien reserva.

- **Rol de cuenta** (`users.role`): qué puede hacer la persona en la aplicación (`attendee`,
  `organizer`, `admin`).
- **Reserva** (`bookings`, F3): una fila `event_id` + `attendee_email` (`status` `confirmed`/
  `cancelled`, `UNIQUE(event_id, attendee_email)`) y control de cupo contra `events.capacity`. La UI de
  reserva hoy es un mock: no persiste nada hasta F3.
- **Asistencia real** (`check_ins`, F4): una fila por reserva (`UNIQUE(booking_id)`), creada por el
  organizador (o admin) al escanear el QR; `checked_in_by` referencia al usuario que hizo el check-in.
- Quién ve la lista de asistentes/reservas de un evento: el **organizador dueño** o un **admin**
  (export CSV y tablero en F3/F4).

Lo normal será que reserve un usuario con rol `attendee` (el rol por defecto al registrarse), pero la
reserva no lo convierte en otro rol. Queda por decidir en F3 (P11): si reservar exige sesión de
`attendee` (recomendado: el email sale de la cuenta y habilita «mis reservas»/cancelación) o si se
permite como invitado solo con email; si se permite sesión para cualquiera, un `organizer`/`admin`
también podría reservar en eventos de otros sin cambiar su rol.

---

## 3. Matriz de permisos (`lib/auth/permissions.ts`)

| Permiso | Para qué | `attendee` | `organizer` | `admin` |
| --- | --- | :---: | :---: | :---: |
| `role:request` | Solicitar el rol de organizador | ✅ | — | ✅ |
| `event:create` | Crear eventos | — | ✅ | ✅ |
| `event:update` | Editar eventos propios | — | ✅ | ✅ |
| `event:delete` | Borrar eventos propios | — | ✅ | ✅ |
| `event:manage:any` | Editar/borrar eventos de cualquier organizador y ver todos en `/panel` | — | — | ✅ |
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
- **Sin borrado/suspensión de usuarios**; el guard `LAST_ADMIN` ya está preparado para cuando exista.
- **Reservas (F3)**: hoy la tarjeta de reserva no persiste nada. Cuando se implemente, confirmar si
  reservar exige sesión de `attendee` o es como invitado por email; el rol `attendee` y `/account`
  quedan listos para «mis reservas».
- **Check-in (F4)**: lo hará un `organizer` sobre sus eventos (o `admin`); `check_ins.checked_in_by`
  ya referencia a `users(id)`.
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
| `proxy.ts` | Guardia optimista de cookie en `/panel/**`, `/admin/**`, `/account` |
| `app/admin/**` | Panel de administración (solicitudes, usuarios, alta, auditoría, boundaries) |
| `app/panel/**` | Panel del organizador (lista, alta, edición, borrado, boundaries) |
| `app/account/page.tsx` + `components/account/RoleRequestPanel.tsx` | Cuenta y solicitud de rol |
| `docs/01-adr-stack.md` (ADR-005, ADR-007, ADR-011) | Decisiones de identidad, roles y RBAC |
