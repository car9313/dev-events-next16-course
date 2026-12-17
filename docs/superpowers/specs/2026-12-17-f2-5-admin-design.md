# F2.5 — Administración y solicitudes de rol: diseño

> **Fecha:** 2026-12-17 · **Estado:** aprobado (Q1–Q9 recomendadas por el agente, aceptadas por el
> usuario) · **Rama:** `feat/f2.5-admin` desde `dev` (`a50d993`)

## 1. Intención y por qué

F1 dejó RBAC de servidor con tres roles fijos, pero el gobierno estaba incompleto: al registrarse el
usuario elegía libremente `organizer`, `admin` solo existía por seed/BD y no había UI para gestionar
usuarios ni solicitudes. F2.5 cierra ese agujero: registrarse crea siempre `attendee`; para publicar
eventos se **solicita** el rol de organizador y un `admin` lo aprueba o rechaza; existe `/admin` para
gestionar usuarios, solicitudes y ver auditoría. Además centraliza los permisos en una matriz
`rol → permisos` y las actions piden permisos (`requirePermission`) en lugar de nombres de rol.

## 2. Objetivos

- Registro solo `attendee` (sin selector de rol); `organizer`/`admin` seed siguen para pruebas locales.
- Solicitud de rol desde `/account` (solo `attendee`, una pendiente a la vez, cancelable); aprobación/
  rechazo por `admin`; el rol se aplica en la siguiente request (no requiere re-login).
- Matriz de permisos pura en `lib/auth/permissions.ts` (`can`, `requirePermission`); sin tabla de
  roles/permisos dinámica.
- `/admin` (solo `admin`): solicitudes pendientes, usuarios con cambio de rol confirmado y últimos
  movimientos de auditoría; `loading.tsx`, `error.tsx`, `not-found.tsx`.
- Guardas: un admin no cambia su propio rol; no se puede degradar al último admin; cada cambio de
  rol/aprobación/rechazo escribe en `audit_log`.
- Alta desde el admin (revisión 2026-12-17 pedida por el usuario): `createUserByAdmin` crea una
  cuenta nueva con nombre, email, contraseña inicial (mínimo 8) y rol (`attendee`/`organizer`/
  `admin`), inserta `users` + `accounts` con el hash de better-auth sin abrir sesión y audita
  `user_created`; la contraseña inicial la comparte el admin por fuera (no hay emails).
- Migración `0003`: `role_requests` y `audit_log`.

## 3. No-objetivos

- Roles personalizados/editables (Opción B) ni CRUD de roles/permisos.
- Emails de invitación o credenciales: la contraseña inicial la define el admin y se comparte por
  un canal seguro (no hay proveedor de correo).
- Emails transaccionales; borrado o suspensión de usuarios; métricas globales.
- Dependencias nuevas (`react-hook-form`, Zod, Radix, TanStack, Zustand) ni copiar código de
  `dashboard-react` (ADR-004).

## 4. Permisos y capas

- `lib/auth/permissions.ts` (puro, sin React): `PERMISSIONS` `as const` con
  `event:create`, `event:update`, `event:delete`, `event:manage:any`, `role:request`, `role:manage`,
  `user:manage`; matriz fija `attendee → [role:request]`, `organizer → [event:create, event:update,
  event:delete]`, `admin → todos + event:manage:any, role:manage, user:manage`; `can(role, perm)`.
- `lib/auth/guards.ts`: `requirePermission(perm)` devuelve el mismo resultado discriminado que
  `requireRole` (`ok: true, user` | `UNAUTHENTICATED` | `FORBIDDEN`).
- `event:update`/`event:delete` siguen con ownership dueño o `event:manage:any` (admin); el panel
  sigue listando propios (organizer) o todos (admin). UI: Navbar muestra «Admin» solo a `admin` y
  «Panel» a organizer/admin.
- Se toman de `dashboard-react` solo los conceptos: evaluador puro, separación menú/guard/UI oculta
  y estilo de tests negativos.

## 5. Datos (migración `0003`)

- `role_requests`: `id` pk, `user_id` FK users (cascade), `requested_role` (CHECK `organizer`),
  `status` (CHECK `pending|approved|rejected`, default `pending`), `reviewed_by` FK users nullable,
  `reviewed_at` nullable, `created_at`; índice por `user_id`.
- `audit_log`: `id` pk, `actor_id` FK users, `target_user_id` FK users, `action` text
  (`role_changed` | `request_approved` | `request_rejected`), `details` text nullable, `created_at`;
  índices por `created_at` y `target_user_id`.

## 6. Flujos y reglas

- **Registro**: `registerAction` ignora cualquier campo `role` del form y solo crea `attendee`; sin
  actualización de rol posterior.
- **Solicitud**: `requestOrganizerRole()` exige `role:request`; rechaza 409 si ya hay una pendiente;
  inserta `pending`. `cancelOrganizerRoleRequest()` borra la pendiente propia. `/account` muestra
  estado pendiente o el botón de solicitar/ cancelar.
- **Aprobar/rechazar**: `approveRoleRequest(id)` / `rejectRoleRequest(id)` exigen `role:manage`;
  404 si no existe; 409 si no está `pending`; aprobar actualiza `users.role = requested_role`,
  marca revisada y audita; rechazar solo marca y audita.
- **Cambiar rol**: `changeUserRole(targetUserId, newRole)` exige `user:manage`; valida rol en
  `USER_ROLES`; 400 si es el propio rol del admin (`CANNOT_CHANGE_OWN_ROLE`) o si ya tiene ese rol;
  404 si el usuario no existe; si degrada a un `admin` y es el último → 409 `LAST_ADMIN`; actualiza
  `updatedAt`, audita `role_changed` con `de antes → de después`.
- **Lecturas admin**: `getAdminUsers()` (sin password/hash), `getPendingRoleRequests()`,
  `getAuditLog(limit=20)` con nombres de actor/target; todas exigen `user:manage`.
- **Wrapper UI** (`useActionState`): `reviewRoleRequestAction` (hidden `requestId` + `decision`),
  `changeUserRoleAction` (hidden `userId`/`role`), `requestOrganizerRoleAction`,
  `cancelOrganizerRoleRequestAction`; en éxito `revalidatePath` + `redirect` (`/admin` o `/account`).
  Errores en español por `message`; confirmación de cambio de rol en dos pasos en cliente.

## 7. Archivos

- `lib/db/schema.ts` (+ migración `0003`), `lib/auth/permissions.ts`, `lib/auth/guards.ts`.
- `lib/auth/actions.ts`, `components/auth/RegisterForm.tsx`, `app/(auth)/register/page.tsx`
  (registro solo attendee).
- `lib/actions/event.actions.ts` (requirePermission + `event:manage:any`), `lib/actions/admin.actions.ts`.
- `app/account/page.tsx`, `components/account/RoleRequestPanel.tsx`.
- `app/admin/{layout,page,loading,error,not-found}.tsx`, `components/admin/*`, `components/Navbar.tsx`.
- Docs: ADR-011, arquitectura, plan de fases, `odd/tasks/f2.5-admin.md`.
