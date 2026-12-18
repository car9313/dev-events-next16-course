# 03 — Plan por fases y slices verticales

> **Fecha:** 2026-12-18 · **Estrategia:** cada fase entrega **slices verticales completos**
> (dominio → datos → server action → UI → prueba), no capas horizontales a medio terminar.

---

## 1. Reglas del plan

1. **Un slice termina cuando está probado y el gate está verde.** No se acumula deuda entre slices.
2. **Cada fase deja la app ejecutable**: al final de cualquier fase se puede hacer `pnpm dev` y usar lo
   construido.
3. **Gate único por fase:**

```bash
pnpm typecheck && pnpm lint && pnpm test && pnpm build
```

4. **Nada de "después lo pruebo".** La prueba del slice se escribe en el mismo slice.
5. **Un ADR nuevo si cambia una decisión** de [`01-adr-stack.md`](01-adr-stack.md).
6. **Cada fase es un documento de trabajo propio** con sus tareas y su bitácora, para poder retomar sin
   contexto previo.

### Plantilla de un slice

| Paso | Salida |
| --- | --- |
| Dominio | Tipos y reglas puras (`features/<x>/domain`), sin imports de transporte |
| Datos | Cambio de schema + migración generada y aplicada |
| Acción | Server action con validación y autorización |
| UI | Componente/página que consume la acción y muestra los estados |
| Prueba | Test de la regla (incluye el caso negativo) + verificación manual del flujo |

---

## 2. Estado de las fases

| Fase | Alcance | Estado |
| --- | --- | --- |
| **F0** | Infraestructura: Drizzle + libSQL, migraciones, seed, gate, CI | ✅ completada (rama `feat/f0-infra`, fusionada a `main` en `d9d9735`) |
| **F1** | Auth con roles y autorización en el servidor | ✅ completada (fusionada a `main` en PR #5; `main` y `dev` al día) |
| **F2** | Panel del organizador: CRUD de eventos propios, imagen validada | ✅ completada (fusionada a `dev` en PR #8) |
| **F2.5** | Administración y solicitudes de rol: RBAC por permisos, `/admin`, auditoría | ✅ completada (fusionada a `dev` en PR #9) |
| **F3** | Reservas con cupo, sin duplicados, cancelación y export CSV | ✅ completada (fusionada a `dev` en PR #10) |
| **F3.5** | Gestión por evento y métricas del organizador | ✅ completada (fusionada a `dev` en PR #11) |
| **F3.6** | Regla de reserva: solo el rol `attendee` reserva y cancela | ✅ completada (fusionada a `dev` en PR #11) |
| **F3.7** | Home vitrina, catálogo `/events` con filtros/paginación y panel paginado con métricas SQL | ✅ completada (fusionada a `dev` en PR #12, `c3fb0b1`) |
| **F4** | Check-in por QR + tablero de asistencia en vivo | ✅ completada (rama `feat/f4-checkin-qr`, pendiente de PR a `dev`) |
| **F5** | Calidad y despliegue: tokens, a11y, cobertura y deploy (local primero, ver ADR-010) | ⏳ propuesta |

---

## 3. F0 — Infraestructura

**Objetivo.** Que el repo tenga una base de datos con integridad y un gate que impida romperla.

- `lib/db/schema.ts` con el modelo de [`02-arquitectura.md`](02-arquitectura.md) §3.
- `lib/db/client.ts` (libSQL) y `lib/db/seed.ts` (eventos de ejemplo, reemplaza `lib/constants.ts`).
- `drizzle.config.ts` + `drizzle/` con la primera migración aplicada.
- Se retiran `database/`, `lib/mongoose.ts` y las referencias de `lib/actions/` y `app/api/` a Mongoose.
- `.env.example` con `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `AUTH_SECRET`, `IMAGEKIT_*`.
- Scripts `typecheck`, `test`, `verify`, `db:generate`, `db:migrate`, `db:seed`.
- Vitest configurado con al menos un test real.
- `.github/workflows/ci.yml` corriendo el gate en cada push.
- Se elimina `typescript.ignoreBuildErrors` y `package-lock.json`.

**Criterio de aceptación.** Clonar, `pnpm install`, `pnpm db:migrate`, `pnpm db:seed`, `pnpm dev`, y la
home lista los eventos **sin conexión a internet**. `pnpm verify` en verde. CI en verde.

**Riesgo principal.** La migración toca todas las lecturas; se hace de una sola vez y con el seed
cubriendo el caso "base vacía".

---

## 4. F1 — Autenticación y roles

**Objetivo.** Que exista una identidad y que el servidor la verifique.

**Estado:** ✅ completada (2026-12-16) — 65 tests, `pnpm verify` en verde (typecheck, lint, test,
build). Verificación manual con `pnpm dev`: seed login, registro, cuenta, panel y redirects.

**Diseño:** [`superpowers/specs/2026-12-16-f1-auth-design.md`](superpowers/specs/2026-12-16-f1-auth-design.md) ·
**Plan paso a paso:** [`superpowers/plans/2026-12-16-f1-auth.md`](superpowers/plans/2026-12-16-f1-auth.md) ·
**Bitácora:** `odd/tasks/f1-auth.md`.

**Decidido.**

- `better-auth` 1.7.x sobre Drizzle, email + contraseña, sesión en cookie de 7 días, mínimo 8
  caracteres, sin verificación de correo ni recuperación de contraseña (ADR-005, ADR-007).
- Schema: `users` suma `email_verified`, `image`, `updated_at` y pierde `password_hash`; se agregan
  `sessions`, `accounts` y `verifications` (migraciones `0001` y `0002` generadas con `drizzle-kit`).
- Roles `attendee` | `organizer` | `admin`: al registrarse se elige `attendee` u `organizer`; `admin`
  solo por seed o BD.
- Emails normalizados (trim + minúsculas) en registro, login y reservas.
- `lib/auth/`: instancia de better-auth, `getCurrentUser()`, `requireUser()` y `requireRole()`; toda
  action sensible pasa por ahí. `proxy.ts` (nombre de Next 16) protege `/panel` y `/account` de forma
  optimista.
- `createEventFromForm` toma el organizador de la sesión y deja de aceptar `organizerId` del formulario.
  Se retira `POST /api/events`; `GET` sigue público de solo lectura.
- Pantallas `/register`, `/login` y `/account` en español; Navbar refleja la sesión y el rol.
- Usuarios del seed con contraseña de desarrollo documentada, aplicada solo fuera de producción.
- Tests de servidor en Node contra base real en memoria; sin Testing Library en F1 (ADR-009).
- El panel (F2) vive bajo `/panel`.
- Copy en español solo en las superficies que F1 toca; el resto se limpia en F2.

**Criterio de aceptación.** Un visitante no puede crear ni editar eventos por ningún camino (UI, action
ni API). Un `organizer` no puede tocar eventos de otro organizador. Registro, login, logout y cuenta
funcionan a mano; `pnpm verify` en verde.

---

## 5. F2 — Panel del organizador

**Objetivo.** Que el organizador publique sin intervención de nadie.

**Estado:** ✅ completada (2026-12-17) — rama `feat/f2-panel`; 10 archivos de test / 101 tests,
`pnpm verify` en verde.

**Diseño:** [`superpowers/specs/2026-12-17-f2-panel-design.md`](superpowers/specs/2026-12-17-f2-panel-design.md) ·
**Plan paso a paso:** [`superpowers/plans/2026-12-17-f2-panel.md`](superpowers/plans/2026-12-17-f2-panel.md) ·
**Bitácora:** `odd/tasks/f2-panel.md`.

**Decidido.**

- Panel bajo `/panel`: lista de eventos propios (todos para `admin`), alta en `/panel/events/new`,
  edición en `/panel/events/[id]/edit` y borrado con confirmación (`<dialog>` nativo).
- Permisos: dueño o `admin`; otro organizador/`attendee` 403; sin sesión 401. El organizador sale de
  la sesión (se siguen rechazando `organizer`/`organizerId` del formulario).
- Sin borradores: el schema no tiene estado; se ajustó el criterio de aceptación.
- Imagen: JPEG, PNG o WebP, máximo 5 MB, con firma de bytes (magic bytes) coincidente con el MIME
  declarado, validada **antes** de tocar el almacén. Almacén: ImageKit si están las `IMAGEKIT_*`;
  si no, fallback local de desarrollo en `public/uploads/` (git-ignored); en producción sin
  credenciales falla con error claro.
- Errores de dominio en español por campo (`fieldErrors`) con resumen enfocable y errores inline;
  `loading.tsx`, `error.tsx` y `not-found.tsx` en el panel.
- Slug: derivado del título con desempate si no se escribe; explícito se valida único; en edición
  vacío conserva el actual y uno nuevo se valida único excluyendo el propio evento.
- Borrado: hard delete con confirmación; cascadea tags/agenda (y futuras reservas).
- Pendiente de decidir: reserva como invitado o con sesión de `attendee` (F3, ver F1).

**Criterio de aceptación.** Un organizador crea, edita y borra su evento; ningún organizador puede
ver ni tocar eventos de otro. Un archivo `.exe` renombrado a `.png` se rechaza sin consumir una
subida.

---

## 5.1 F2.5 — Administración y solicitudes de rol

**Objetivo.** Cerrar el gobierno de roles: que registrarse no otorgue privilegios y que un `admin`
gestione solicitudes, usuarios y auditoría desde `/admin`.

**Estado:** ✅ completada (2026-12-17) — rama `feat/f2.5-admin`; 12 archivos de test / 136 tests,
`pnpm verify` en verde.

**Diseño:** [`superpowers/specs/2026-12-17-f2-5-admin-design.md`](superpowers/specs/2026-12-17-f2-5-admin-design.md) ·
**Plan:** [`superpowers/plans/2026-12-17-f2-5-admin.md`](superpowers/plans/2026-12-17-f2-5-admin.md) ·
**Bitácora:** `odd/tasks/f2.5-admin.md`.

**Decidido.**

- Matriz fija rol→permisos en `lib/auth/permissions.ts` + `requirePermission()`; sin roles dinámicos.
- `/register` solo crea `attendee` (ignora `role`); solicitud de `organizer` desde `/account` (una
  pendiente, cancelable) y aprobación/rechazo por un admin; `admin` no se puede pedir.
- `/admin` (solo admin): solicitudes pendientes, usuarios con cambio de rol confirmado (no el
  propio) y últimos movimientos; `loading/error/not-found`; Navbar muestra «Admin» solo al admin.
- Cada cambio/aprobación/rechazo se audita en `audit_log`; el rol aplica en la siguiente request.
- El admin también crea usuarios (nombre, email, contraseña inicial y rol) desde `/admin`; se guarda
  el hash en `accounts` y se audita `user_created`. La contraseña inicial se comparte por fuera (no
  hay envío de emails).
- Migración `0003`: `role_requests` y `audit_log` (ADR-011).

**Criterio de aceptación.** Registrarse nunca da rol organizador ni admin; un attendee solicita y
un admin aprueba/rechaza; solo un admin accede a `/admin`; los cambios quedan auditados y una sesión
sin permisos recibe 401/403 en el servidor.

---

## 6. F3 — Reservas

**Objetivo.** Que reservar sea correcto bajo condiciones reales.

**Estado:** ✅ completada (2026-12-17) — rama `feat/f3-bookings`; 14 archivos de test / 167 tests,
`pnpm verify` en verde.

**Diseño:** [`superpowers/specs/2026-12-17-f3-bookings-design.md`](superpowers/specs/2026-12-17-f3-bookings-design.md) ·
**Plan:** [`superpowers/plans/2026-12-17-f3-bookings.md`](superpowers/plans/2026-12-17-f3-bookings.md) ·
**Bitácora:** `odd/tasks/f3-bookings.md` · **ADR:** ADR-012.

**Decidido.**

- Reserva con sesión obligatoria (P11; revisado en F3.6): **solo `attendee`** reserva y cancela con
  el email de su cuenta; `organizer`/`admin` reciben 403 y no ven el botón; `bookings.user_id`
  (FK nullable, la app siempre la setea) + índice; se mantiene `UNIQUE(event_id, attendee_email)`.
- Cupo atómico en la misma sentencia SQL (`INSERT … SELECT`/`UPDATE` con subconsulta de cupo): dos
  usuarios por el último lugar → una gana y la otra `EVENT_FULL`; `capacity null` sin límite;
  duplicado → `ALREADY_BOOKED`; emails normalizados.
- Eventos pasados: no se reserva (`EVENT_PAST`) ni se cancela (`CANCEL_NOT_ALLOWED`); seed de eventos
  actualizado a 2027.
- Cancelación solo de la reserva propia (admin no cancela ajenas); rebook reactiva la misma fila
  (`cancelled → confirmed`) si hay cupo; canceladas no cuentan para cupo.
- Export CSV dueño/admin en `GET /panel/events/[id]/export`: `nombre,email,estado,fecha_reserva,check_in`,
  incluye canceladas, BOM, escape y neutralización de fórmulas.
- Permisos `booking:create` y `booking:cancel` solo para `attendee` (F3.6); el resto de permisos
  no cambia.
- UI en español: detalle con contador real y estados (sin sesión/reservar/confirmada/llena/pasada),
  «Mis reservas» en `/account`, confirmados/cupo y «Exportar CSV» en `/panel`.

**Criterio de aceptación.** Dos pestañas reservando el último lugar a la vez: una gana, la otra
`EVENT_FULL`. Repetir el mismo email/usuario devuelve `ALREADY_BOOKED` sin escribir una segunda fila.

---

## 6.1 F3.5 — Gestión por evento y métricas del organizador

**Objetivo.** Que el organizador administre cada evento en su propia página (KPIs, reservas, export) y
vea un tablero de métricas de sus eventos; aclarar el copy de reserva.

**Estado:** ✅ completada (2026-12-17) — rama `feat/f3.5-panel-metricas`; 14 archivos de test / 174
tests, `pnpm verify` en verde.

**Diseño:** [`superpowers/specs/2026-12-17-f3-5-panel-metricas-design.md`](superpowers/specs/2026-12-17-f3-5-panel-metricas-design.md) ·
**Plan:** [`superpowers/plans/2026-12-17-f3-5-panel-metricas.md`](superpowers/plans/2026-12-17-f3-5-panel-metricas.md) ·
**Bitácora:** `odd/tasks/f3.5-panel-metricas.md`.

**Decidido.**

- Copy: «Reservar plaza», «Tu reserva está confirmada», «Reservá una plaza».
- `/panel/events/[id]` (dueño o admin): cabecera con estado próximo/pasado, Ver/Editar/Eliminar/Exportar
  CSV; KPIs confirmadas `X / cupo`, total, canceladas y disponibles; barra de ocupación
  `role="progressbar"`; tabla de reservas (nombre, email, estado, fecha, check-in `—` hasta F4).
  Otro organizador o inexistente → `notFound()`.
- `/panel`: tarjetas de Eventos (próximos/pasados), Reservas confirmadas (total/canceladas),
  Canceladas y Ocupación media (solo eventos con cupo; eventos sin límite aparte); cada fila con
  `Confirmadas / cupo`, canceladas, barra de ocupación y «Gestionar».
- `getEventManagement(eventId)` y `getOrganizerDashboard()` con `requirePermission('event:create')` y
  ownership; el admin ve todos los eventos. Detalle público muestra «Gestionar evento» solo al dueño
  o admin.
- Sin librerías de gráficos; el KPI de check-in/asistencia llega en F4.

**Criterio de aceptación.** Un organizador ve sus métricas globales y por evento (confirmadas,
canceladas, total, disponibles, ocupación), la lista de reservas de cada evento y exporta el CSV;
no accede a la gestión de eventos ajenos; el copy de reserva no es ambiguo.

---

## 6.2 F3.6 — Regla de reserva: solo Asistente

**Estado:** ✅ completada (2026-12-17) — incluida en la rama `feat/f3.5-panel-metricas` (PR #11).

**Decisión (Opción A, usuario):** `booking:create` y `booking:cancel` se conceden **solo al rol
`attendee`**. `organizer` y `admin` reciben `403 FORBIDDEN` en `createBooking`/`cancelBooking`; en la UI
no ven «Reservar plaza»: el detalle les muestra «Las reservas se hacen con una cuenta de
Asistente» (el dueño/admin conserva «Gestionar evento»). Las lecturas «mis
reservas» usan `requireUser()`: si una cuenta promovida tiene reservas históricas las ve en solo
lectura, sin botón de cancelar. El panel, metas, tabla de reservas y export CSV no cambian para
organizer/admin.

**R2 y R4 (aplicadas tras confirmación del usuario, 2026-12-17):**
- **R2:** `updateEventFromForm` rechaza con 400 `fieldErrors.capacity` si la capacidad no nula es menor
  que las reservas confirmadas (`La capacidad no puede ser menor que las reservas confirmadas (N).`);
  las canceladas no cuentan; se valida antes de validar/guardar la imagen o escribir.
- **R4:** `DeleteEventButton` recibe `bookingCount` (total de reservas del evento) y el diálogo muestra
  «También se eliminará 1 reserva asociada.» / «También se eliminarán N reservas asociadas.»; sigue
  siendo hard delete en cascada.

Gate: 15 archivos / 180 tests.

---

## 6.3 F3.7 — Home vitrina, catálogo `/events` y paginación del panel

**Objetivo.** Que la home muestre lo importante (próximos y búsqueda), que exista un catálogo real
con filtros y paginación, y que el panel escale con páginas de 10 y métricas SQL.

**Estado:** ✅ completada (2026-12-18) — fusionada a `dev` en PR #12 (`c3fb0b1`); 16 archivos de
test / 191 tests, `pnpm verify` en verde.

**Diseño:** [`superpowers/specs/2026-12-18-f3-7-home-catalogo-design.md`](superpowers/specs/2026-12-18-f3-7-home-catalogo-design.md) ·
**Guía de uso:** [`05-home-y-catalogo.md`](05-home-y-catalogo.md) ·
**Plan:** [`superpowers/plans/2026-12-18-f3-7-home-catalogo.md`](superpowers/plans/2026-12-18-f3-7-home-catalogo.md) ·
**Bitácora:** `odd/tasks/f3.7-home-catalogo.md` · **ADR:** ADR-013.

**Decidido.**

- Home: hero en español + buscador (`GET /events?q=`), `getUpcomingEvents({ limit: 6 })` (solo
  `startsAt >= ahora`, asc), `EventsGrid` presentacional con badges, CTA «Ver todos los eventos» →
  `/events`. Sin eventos pasados.
- Catálogo `/events`: `getEventsPage` con `q` (sin distinguir mayúsculas, `instr`, comodines
  literales), `tag`, `mode` (case-insensitive), `view=upcoming|past`, pageSize 9, clamp de página,
  facets de tags/modos; filtros y paginación por URL; estados vacíos.
- Badges `getAvailabilityBadge`: «Cupo completo» / «Últimos lugares» (≤3 o ≤10% del cupo) según
  confirmadas; solo en próximos.
- Panel: `getOrganizerMetrics()` con `SUM(CASE WHEN …)`/joins y `getOrganizerEventsPage({ page })
  de a 10 con stats por fila; `/panel?page=N` con Anterior/Siguiente y «Página X de Y».
- `Navbar` y `ExploreBtn` apuntan a `/events`.

**Criterio de aceptación.** La home lista como máximo 6 próximos (nunca pasados) y busca desde el
hero; `/events` filtra por texto/tag/modalidad y alterna próximos/pasados con páginas clamps; el
panel pagina de a 10 con KPIs globales en SQL; los badges de cupo reflejan las confirmadas.

---

## 7. F4 — Check-in por QR y asistencia en vivo

**Objetivo.** La pieza que diferencia el producto: registrar llegadas con QR y ver la asistencia en
vivo.

**Estado:** ✅ completada (2026-12-18) — rama `feat/f4-checkin-qr` (pendiente de PR a `dev`); 21
archivos de test / 233 tests, `pnpm verify` en verde.

**Diseño:** [`superpowers/specs/2026-12-18-f4-checkin-qr-asistencia-design.md`](superpowers/specs/2026-12-18-f4-checkin-qr-asistencia-design.md) ·
**Plan:** [`superpowers/plans/2026-12-18-f4-checkin-qr-asistencia.md`](superpowers/plans/2026-12-18-f4-checkin-qr-asistencia.md) ·
**Bitácora:** `odd/tasks/f4-checkin-qr.md` · **ADR:** ADR-014.

**Decidido (respuestas del usuario: 1A, 2A, sí a `qrcode-generator`, 4A).**

- **QR firmado sin estado:** `v1.<payload>.<hmac>` (HMAC-SHA256 con `AUTH_SECRET` sobre
  `{v:1, b:bookingId, e:eventId}`), verificación en tiempo constante; `wrong_event`/`INVALID_TOKEN`.
  Sin migración: `check_ins` ya existía con `UNIQUE(booking_id)` y `checked_in_by`.
- **Ventana 1A:** desde `startsAt` hasta `endsAt` (inclusive); sin `endsAt`, fin del día UTC del
  inicio (23:59:59.999). Fuera de ventana: `CHECKIN_NOT_STARTED` / `CHECKIN_CLOSED` (409).
- **`/account`:** reservas confirmadas con ventana no cerrada muestran «Ver mi QR» (`<details>`) con
  SVG server-side generado con `qrcode-generator` (MIT, sin dependencias transitivas).
- **Escaneo 2A:** `BarcodeDetector` + `getUserMedia` (cámara trasera ideal, loop 250 ms, dedupe ~3 s,
  sin solaparse); si no hay soporte/permiso, aviso claro y **fallback manual por email** normalizado.
- **Servidor:** permiso nuevo `attendance:checkin` (organizer/admin) + ownership/admin; reserva
  confirmada; `INSERT … ON CONFLICT(booking_id) DO NOTHING` → doble escaneo devuelve
  `alreadyCheckedIn: true` con hora/actor originales; `getEventAttendance` con
  `buildAttendanceBoard` (reservados/presentes/ausentes/%/ventana).
- **Pantalla 4A:** `/panel/events/[id]/asistencia` (dueño/admin) con escáner + tablero vivo + tabla +
  CSV; links «Asistencia» desde `/panel` y `/panel/events/[id]`.
- **SSE:** `/panel/events/[id]/asistencia/stream` autenticado; snapshot inicial y luego consulta cada
  ~1 s, emite sólo si el JSON cambió; `: ping` cada ~15 s; limpieza por abort/cancel. El cliente
  `EventSource` actualiza sin recargar y muestra «En vivo»/«Reconectando…».
- **CSV:** la columna `check_in` ya existía y se llena con los check-ins (sin cambios de formato).

**Criterio de aceptación.** Escanear dos veces la misma reserva no duplica ni rompe (una sola fila,
misma hora); el tablero refleja el check-in en menos de 2 segundos sin recargar (test de stream y
verificación manual); un evento ajeno/attendee no accede; el CSV muestra los check-ins.

---

## 8. F5 — Calidad y despliegue

- Tokens de diseño con test de contraste (patrón tomado de `dashboard-paises`, ADR-004).
- Revisión de accesibilidad: foco, contraste, navegación por teclado en el escaneo.
- Cobertura mínima acordada sobre `lib/actions/` y `features/*/domain`.
- Deploy según ADR-010 (diferido desde F0–F4): probar **Cloudflare D1 + Workers con OpenNext**
  usando la cuenta de Cloudflare existente, o un **Postgres accesible desde Cuba** si aparece (implica
  cambiar dialecto Drizzle y regenerar migraciones). Turso/Vercel quedan descartados por ahora: el
  alta de Turso está bloqueada desde Cuba y Neon/Supabase dan 403 en la red.
- Demo pública temporal con **Cloudflare Tunnel** sobre la app local: la base sigue siendo
  `.data/dev.db`; no requiere cuentas nuevas ni pagos.
- E2E de Playwright del flujo completo: reservar → check-in → tablero.
- README real: qué es, cómo se levanta, variables de entorno, capturas.

**Criterio de aceptación.** Hay una URL desplegada (o demo por túnel documentada) que permite
reservar y hacer check-in; el CI corre E2E.

---

## 9. Fuera de este plan

Pagos, multi-tenant, emails transaccionales, app móvil e i18n. Ver
[`00-producto.md`](00-producto.md) §5.
