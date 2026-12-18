# 01 — Decisiones de arquitectura (ADR)

> **Fecha:** 2026-12-11 · Cada decisión incluye alternativas descartadas, consecuencias y **criterio de
> reversión**: el supuesto que, si deja de cumplirse, obliga a reabrirla.

Formato: contexto → decisión → alternativas → consecuencias → reversión.

---

## ADR-001 — SQLite/libSQL + Drizzle en lugar de MongoDB/Mongoose

**Estado:** aceptada · Implementada en F0 · **Reemplaza a:** MongoDB Atlas + Mongoose 9

**Contexto.** El dominio es relacional de manual: un evento tiene reservas, una reserva pertenece a un
evento y a un email, un check-in pertenece a una reserva. Hoy eso se expresa con `ref: 'Event'` y un
hook `pre('save')` que consulta el evento para verificar que exista: es la reimplementación manual de
una clave foránea. Además no hay migraciones: el schema vive solo en el código, y campos como `slug`
son `unique` pero no `required`, con lo que dos documentos sin slug chocan contra un índice único.

Al mismo tiempo, el proxy corporativo de la máquina de desarrollo **bloquea** `account.mongodb.com`
(conexión cortada), `neon.tech` y `supabase.com` (403 de la política). MongoDB Atlas no es una opción
para este entorno, y los dos Postgres administrados más obvios tampoco.

**Decisión.** Migrar a **SQLite** con `libSQL` y **Drizzle ORM**. En desarrollo, un archivo local; en
producción, Turso. El schema pasa a `lib/db/schema.ts` y las migraciones a `drizzle/`, versionadas en
git.

**Alternativas.**

| Alternativa | Por qué no |
| --- | --- |
| Seguir con Mongoose + Mongo en Docker local | Dev resuelto, producción sin opción gratuita alcanzable desde esta red. No arregla la falta de integridad ni de migraciones |
| Postgres en Docker local + Render/Railway en prod | Válido, pero el free tier de esos PaaS es con crédito o vence; más frágil que Turso para un portafolio que tiene que estar siempre arriba |
| Prisma en lugar de Drizzle | Buen ORM, pero arrastra un engine binario propio y un paso de generación; Drizzle es TypeScript puro sobre el driver y encaja mejor con RSC y edge |
| Firestore / DynamoDB | Lock-in de proveedor, sin SQL, y el problema de integridad referencial se agrava |

**Consecuencias.**

- Se gana integridad real (`UNIQUE(event_id, attendee_email)`, `FOREIGN KEY`), migraciones versionadas y
  un modelo que se lee sin conocimiento previo del ODM.
- Se pierde lo que Mongo ya tenía andando: `database/*.model.ts` y las queries de `lib/actions/` se
  reescriben. Es trabajo de F0, no gratuito.
- SQLite es un archivo: el desarrollo deja de depender de la red por completo.
- Turso es un servicio externo; si no está disponible, el entorno desplegado no funciona (el local sí).

**Reversión.** Si el despliegue elige un Postgres administrado accesible desde esta red, Drizzle no se
tira: cambia el dialecto y las migraciones se regeneran. Si se necesita un motor con escritura
concurrente intensa (miles de escrituras por segundo), SQLite deja de ser adecuado y hay que reabrir.

---

## ADR-002 — Fuentes self-hosted con `next/font/local`

**Estado:** aceptada

**Contexto.** `next/font/google` descarga la familia en tiempo de compilación. En esta red, el proxy
hacia `fonts.googleapis.com` **descarta paquetes sin resetear la conexión**: la petición nunca falla,
cuelga, y el servidor de desarrollo se queda en `Compiling /…` indefinidamente, sin error visible.

**Decisión.** Las fuentes viven en el repo (`app/fonts/*.woff2`) y se cargan con `next/font/local`,
manteniendo los mismos nombres de variable CSS (`--font-schibsted-grotesk`, `--font-martian-mono`) que
consume el `@theme inline` de `app/globals.css`.

La descarga se hace una sola vez con `scripts/fetch-google-font.sh`, que usa `$HTTPS_PROXY`, pide el
CSS de Google con `User-Agent` de navegador, extrae las URLs de los `woff2` y guarda la licencia OFL.

**Alternativas.**

| Alternativa | Por qué no |
| --- | --- |
| `next/font/google` con el proxy configurado | Next no respeta `HTTPS_PROXY` para esta descarga; seguiría colgando |
| `NEXT_FONT_GOOGLE_MOCKED_RESPONSES` | Pensado para tests; hay que mantener a mano el CSS y los binarios |
| Fuentes del sistema | Pierde la identidad visual y no es reproducible entre máquinas |
| Un `<link>` a Google Fonts en el HTML | Dependencia de red en cada visita, y bloqueada en esta red |

**Consecuencias.**

- El build y el desarrollo funcionan sin red; también en CI.
- Los binarios y las licencias (`OFL-<Familia>.txt`) se versionan en git. Ojo: el script siempre escribe
  `OFL.txt`, así que con dos familias hay que renombrar la segunda.
- Cambiar una familia implica correr el script de nuevo y editar el `localFont`.

**Reversión.** Si el entorno de compilación deja de tener proxy restrictivo, se puede volver a
`next/font/google` sin tocar el CSS, porque los nombres de variable no cambian.

---

## ADR-003 — Los componentes de servidor llaman server actions, no a la propia API

**Estado:** aceptada · **Reemplaza a:** `fetch(${NEXT_PUBLIC_BASE_URL}/api/events)` en RSC

**Contexto.** `EventsGrid` y `app/events/[slug]/page.tsx` pedían sus propios datos por HTTP usando
`process.env.NEXT_PUBLIC_BASE_URL`. Sin esa variable, la URL quedaba `undefined/api/events` y el render
explotaba con un `TypeError` que Next mostraba como *Application error* con un digest opaco
(`2197305865`), imposible de diagnosticar sin los logs del servidor.

**Decisión.** Las páginas y componentes de servidor importan las server actions de
`lib/actions/event.actions.ts` (`getAllEvents`, `getEventBySlug`) y las llaman como funciones. Las
rutas de `app/api/` quedan para **consumidores externos** (otros clientes, integraciones), no para el
propio árbol de React.

Las acciones devuelven documentos **planos** (`.lean()`), porque cruzar la frontera RSC con un
documento de Mongoose arrastra estado interno no serializable.

**Alternativas.**

| Alternativa | Por qué no |
| --- | --- |
| Mantener el `fetch` y exigir `NEXT_PUBLIC_BASE_URL` | Un salto de red a uno mismo, un secreto de configuración más que puede faltar, y rompe en build estático |
| Consultar el modelo directo desde el componente | Acopla la UI al ODM; las reglas de acceso y la forma de los datos terminan duplicadas en cada página |

**Consecuencias.**

- Un error de datos aparece en el log del servidor con su stack, no como digest.
- Se elimina `NEXT_PUBLIC_BASE_URL` del proyecto.
- Las rutas de `app/api/` siguen existiendo y hay que mantener su contrato si alguien las consume; si
  nadie lo hace, se convierten en deuda y se retiran en F2.

**Reversión.** Si el producto necesita que la UI consuma una API separada (por ejemplo, porque el
backend deja de ser Next), la decisión se invierte y las acciones pasan a ser un cliente HTTP.

---

## ADR-004 — `dashboard-paises` queda como proyecto separado

**Estado:** aceptada · **Reemplaza a:** la idea de fusionar ambos repos

**Contexto.** Existe un segundo proyecto de portafolio, `dashboard-react` (`dashboard-paises`): React 19
+ Vite + react-router 7, RBAC propio, TanStack Query/Table, vitest, Playwright, design system con tests
de contraste, CI y documentación por ADRs. Es un panel administrativo **interno** que consume una API
externa; este repo es un producto **público** con Next.

Fusionarlos implicaría dos arquitecturas de enrutado, dos modelos de sesión, dos despliegues y dos CI
para un mismo dominio inexistente: uno gestiona países, el otro eventos.

**Decisión.** Se mantienen separados. De `dashboard-paises` viajan **conceptos**, no código: el diseño de
RBAC (`resources`/`actions`/`permissions`), el script `verify`, la disciplina de tokens con test de
contraste y esta misma estructura de documentación.

**Alternativas.**

| Alternativa | Por qué no |
| --- | --- |
| Un solo repo con las dos apps | Duplica auth y deploy, y el reclutador ve un repo más grande, no un producto mejor |
| Portar el panel de países a Next | Semanas de trabajo para perder la SPA que ya está probada y en verde |
| Incrustar el dashboard como iframe | Deuda inmediata y ninguna señal de ingeniería |

**Consecuencias.**

- Dos historias complementarias: una de arquitectura y calidad, otra de producto y UX.
- Lo que se duplica es el `verify` y el CI, no el dominio. Aceptado.

**Reversión.** Si en el futuro el producto necesita un back-office interno grande, la SPA se conecta a
la API de este repo y ahí sí convergen.

---

## ADR-005 — Auth con roles y autorización en el borde del servidor

**Estado:** aceptada · Se implementa en F1 (concreción y mapeo de schema en ADR-007)

**Contexto.** Hoy `POST /api/events` es anónimo: cualquiera crea eventos y consume cuota de ImageKit.
No existen usuarios, ni sesiones, ni forma de distinguir al organizador del asistente.

**Decisión.** Autenticación con **email y contraseña** usando `better-auth` sobre Drizzle, con tres roles
(`attendee`, `organizer`, `admin`). La autorización se evalúa en el servidor, en cada server action y en
`proxy.ts` (el archivo de middleware de Next 16), con un helper `requireRole()`/`can()`. La UI usa el
mismo criterio solo para ocultar acciones.

Se elige email+contraseña —y no un proveedor OAuth— porque no agrega dependencia de red: esta red
bloquea dominios externos arbitrarios y un flujo OAuth fallaría en el peor momento.

**Alternativas.**

| Alternativa | Por qué no |
| --- | --- |
| Auth.js (NextAuth) | Sólido, pero su modelo está pensado para proveedores OAuth; con credenciales propias queda más ceremonia |
| Un `if` con un header secreto | No es autenticación |
| Sin roles, solo sesión | El organizador necesita un límite: sus eventos, no los ajenos |

**Consecuencias.**

- La tabla `users` pasa a ser la fuente de identidad y `events.organizer_id` una FK real.
- Toda acción sensible gana un test negativo: sin sesión o con rol insuficiente, se rechaza y no se
  escribe nada.
- Recuperación de contraseña queda fuera de alcance (no hay proveedor de correo, ver `00-producto.md`).

**Reversión.** Si aparece un proveedor de identidad corporativo accesible, `better-auth` soporta
plugins de OAuth y los roles no cambian.

---

## ADR-006 — Archivo local en desarrollo, Turso en producción

**Estado:** aceptada · Implementada en F0 · En pausa para producción (ver ADR-010)

> **Actualización 2026-12-17:** el alta en Turso está bloqueada desde Cuba; el despliegue queda
> diferido a F5 y el desarrollo sigue en local. Ver ADR-010.

**Contexto.** El mismo código tiene que correr en una máquina detrás de un proxy restrictivo y en un
entorno desplegado.

**Decisión.** Un único cliente `@libsql/client` que apunta a `file:./.data/dev.db` en desarrollo y a
`TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN` en producción. El schema y las migraciones son idénticos;
cambia solo la URL. `.data/` queda en `.gitignore` y `.env.example` documenta las variables.

**Alternativas.**

| Alternativa | Por qué no |
| --- | --- |
| Turso también en desarrollo | Vuelve a meter la red en el ciclo de desarrollo, que es el problema que se quiere evitar |
| SQLite embebido en el deploy (Vercel) | El filesystem del deploy es efímero: las reservas se perderían |

**Consecuencias.**

- `pnpm dev` funciona sin conexión.
- La primera vez hay que aplicar migraciones y cargar el seed: `pnpm db:migrate && pnpm db:seed`.

**Reversión.** Si Turso desaparece o cambia de plan, cualquier Postgres administrado sirve con Drizzle
cambiando el dialecto (ver ADR-001).

---

## ADR-007 — Identidad con better-auth sobre el modelo existente

**Estado:** aceptada · Se implementa en F1 · Concreta ADR-005

**Contexto.** ADR-005 fijó email + contraseña con roles, pero dejaba abierto cómo se mapea la identidad
al schema de F0, quién puede ser `organizer` y qué pasa con el alta anónima de eventos
(`POST /api/events`).

**Decisión.**

- `better-auth` 1.7.x con adaptador Drizzle sobre el schema existente. La tabla `users` suma
  `email_verified`, `image` y `updated_at`, y pierde `password_hash` (el hash de credenciales vive en
  `accounts.password`, como espera better-auth). Se agregan `sessions`, `accounts` y `verifications`
  (migraciones `0001_add_auth_tables` + `0002_drop_password_hash`, generadas con `drizzle-kit`, sin
  tocar la `0000`).
- Email + contraseña, sesión en cookie de 7 días, mínimo 8 caracteres. Sin verificación de correo ni
  recuperación de contraseña (no hay proveedor de mail, ver [`00-producto.md`](00-producto.md) §5).
- Al registrarse se elige `attendee` u `organizer`. `admin` nunca se auto-asigna: solo por seed o BD.
- Los emails se normalizan (trim + minúsculas) en el borde del servidor: registro, login y reservas.
- La sesión se lee solo en el servidor. `lib/auth/` expone `requireUser()` y `requireRole()`, que
  devuelven resultado discriminado (`UNAUTHENTICATED` / `FORBIDDEN`). Las server actions son la única
  puerta: `createEventFromForm` toma el organizador de la sesión y deja de aceptar `organizerId` del
  formulario. `proxy.ts` hace una comprobación optimista de la cookie sobre `/panel` y `/account`,
  pero no reemplaza la verificación de cada action.
- El alta de eventos en la API HTTP (`POST /api/events`) se retira en F1: hoy no tiene consumidor.
  `GET /api/events` y `GET /api/events/[slug]` siguen públicos de solo lectura. Si aparece un cliente
  externo que necesite crear eventos, se reabre con sesión o API keys (decisión futura).
- Los usuarios del seed tienen contraseñas de desarrollo documentadas en el README, aplicadas solo
  cuando `NODE_ENV !== 'production'`; en producción esos usuarios no pueden iniciar sesión.

**Alternativas.**

| Alternativa | Por qué no |
| --- | --- |
| Sesión propia con cookies firmadas | Reimplementar hash, expiración y rotación: más código que auditar sin valor añadido |
| Auth.js con proveedor de credenciales | Más ceremonia y orientado a OAuth (ya descartado en ADR-005) |
| Tablas de identidad separadas de `users` | `events.organizer_id` ya referencia `users`; habría que duplicar identidad o migrar FKs |

**Consecuencias.**

- Una migración nueva y tests negativos en cada action sensible.
- El seed crea filas de `accounts` con hash de contraseña para los usuarios de desarrollo.
- Si más adelante se suma verificación por email u OAuth, better-auth lo cubre con plugins sin cambiar
  los roles.

**Reversión.** Si se necesita identidad corporativa (SSO), se agrega un plugin OAuth o se reemplaza el
proveedor manteniendo `users.role` y `requireRole()`.

---

## ADR-008 — Horas como «hora de pared» en UTC

**Estado:** aceptada · Implementada en F0

**Contexto.** Los eventos guardan `starts_at`/`ends_at` como epoch en ms y la UI formatea en UTC
(`lib/datetime.ts`). Los formularios de alta envían fecha y hora sin zona (`2026-03-15`, `09:00`). Si se
interpretaran en la zona local del servidor, el mismo evento se mostraría distinto según la máquina y
los tests dependerían del huso.

**Decisión.** Una hora sin zona se interpreta y se guarda como UTC: `09:00` en el formulario se guarda
como `09:00Z` y se vuelve a mostrar como `09:00`. Si el cliente manda un ISO con zona (`Z`, `+02:00`),
se respeta.

**Alternativas.**

| Alternativa | Por qué no |
| --- | --- |
| Guardar en la zona local del servidor | No es determinista y rompe tests/build en otra máquina |
| Guardar zona/offset por evento | Más columnas y UI de selector de zona; innecesario para el alcance actual |

**Consecuencias.**

- La hora que se ve en la UI es la que se cargó, sin corrimientos, y el formato es determinista.
- La zona real la describe `location`; un evento con asistentes en otra zona requiere conversión manual.

**Reversión.** Si el producto necesita eventos con hora por zona (o recordatorios), se agrega
`time_zone` a `events`, se guarda el instante real y se formatea con esa zona.

---

## ADR-009 — Tests de servidor contra base real; UI automatizada más adelante

**Estado:** aceptada · F1

**Contexto.** El gate de F0 usa Vitest en entorno Node contra SQLite migrado en memoria. La arquitectura
menciona Testing Library y Playwright, pero F1 toca sobre todo reglas de servidor (sesión, roles,
normalización, autorización de actions) y no conviene sumar dependencias de UI sin una necesidad
concreta.

**Decisión.** En F1 los tests son de Node contra la base real en memoria: reglas puras, guards
(`requireUser`/`requireRole`) con la sesión mockeada y las server actions con casos negativos (sin
sesión, rol insuficiente, sesión válida). No se instala Testing Library en F1. Los tests de componentes
y los E2E de Playwright se agregan en F2/F5 cuando haya flujos de UI que los justifiquen.

**Alternativas.**

| Alternativa | Por qué no |
| --- | --- |
| Testing Library + jsdom en F1 | Los formularios de auth son simples; la regla que importa vive en el servidor |
| Solo tests unitarios con mocks | Se perdería la verificación contra el DDL real que ya usa el repo |

**Consecuencias.**

- `vitest.config.ts` sigue con `include: ['**/*.test.ts']` y `environment: 'node'`.
- La verificación manual de registro/login/logout queda en la lista de revisión de F1.

**Reversión.** Cuando F2 agregue el formulario multipart de alta de eventos, se evalúa sumar Testing
Library para componentes de formulario o Playwright para los flujos completos (F5).

---

## ADR-010 — Desarrollo y demo en local; despliegue en la nube diferido a F5

**Estado:** aceptada · 2026-12-17

**Contexto.** ADR-006 asumió que el entorno desplegado usaría Turso. Al intentar crear la base, el
alta en Turso está bloqueada desde Cuba (servicio de EE. UU. con restricción geográfica).
Comprobaciones desde la máquina de desarrollo: Neon y Supabase responden 403 a través del proxy,
MongoDB 403 y Upstash/SQLite Cloud no responden. La cuenta de Cloudflare del dueño sí funciona
(dashboard y túnel disponibles). No hay tarjeta internacional ni forma verificada de crear cuentas en
otros proveedores desde Cuba.

**Decisión.**

- El proyecto se desarrolla y se prueba **en local** con SQLite (`.data/dev.db`). Las fases F0–F4 no
  dependen de una base remota.
- El despliegue en la nube queda **diferido a F5**. Candidato principal: **Cloudflare D1 (SQLite
  gestionado) + Workers/Pages con OpenNext**, usando la cuenta de Cloudflare existente; D1 no habla
  `libsql://`, así que requiere adaptar el driver de Drizzle (`drizzle-orm/d1`) y el adaptador de
  despliegue. Alternativa a evaluar si aparece un proveedor accesible: **Postgres administrado** con
  alta desde Cuba; implicaría cambiar el dialecto de Drizzle y regenerar migraciones (ADR-001).
- Para una demo pública temporal se puede exponer la app local con **Cloudflare Tunnel**
  (`cloudflared`): la base sigue siendo el `.data/dev.db` local, sin cuentas nuevas; la PC debe quedar
  prendida y la URL no es permanente.
- No se usa VPN ni ubicación falsa para saltar bloqueos geográficos: viola los términos de los
  proveedores y expone la cuenta a cierre.
- El soporte de `TURSO_DATABASE_URL`/`TURSO_AUTH_TOKEN` en `drizzle.config.ts` y `lib/db/client.ts`
  queda como camino opcional (activado por entorno) por si Turso o libSQL se vuelven accesibles.

**Alternativas.**

| Alternativa | Por qué no (hoy) |
| --- | --- |
| Turso desde Cuba | Alta bloqueada por ubicación; no se evade con VPN |
| Vercel + Neon/Supabase | Neon y Supabase bloqueados por la red/región; Vercel sin verificar desde Cuba |
| VPS con Docker + SQLite | Requiere hosting y pago internacional accesibles desde Cuba; no hay opción gratuita verificada |
| D1 + Workers | Buen candidato gratis con cuenta existente; exige migrar driver y despliegue (F5) |
| Demo vía túnel Cloudflare | No es 24/7; la PC debe estar prendida; sirve para mostrar la app ya |

**Consecuencias.**

- Los datos de desarrollo viven en `.data/dev.db` (git-ignored); el seed solo crea las cuentas dev
  con contraseña conocida cuando la base es local y `NODE_ENV !== 'production'`.
- La guía de Vercel/Turso del README queda como referencia condicional, no como camino actual.
- F5 redefine sus tareas de despliegue: probar D1 + Workers (o el Postgres accesible que aparezca) y
  documentar la URL.
- Si se arranca desde otra máquina, `pnpm db:migrate && pnpm db:seed` reconstruye la base local.

**Reversión.** Si Turso (u otro libSQL accesible) deja de bloquear el alta desde Cuba, el código ya
está listo para apuntar `TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN` sin cambios. Si se elige D1 o
Postgres, se cambia driver/dialecto en `lib/db/client.ts`, `drizzle.config.ts`, `lib/auth/auth.ts` y
se regeneran las migraciones.

---

## ADR-011 — RBAC con permisos centralizados, solicitudes de rol y auditoría

**Estado:** aceptada · Implementada en F2.5

**Contexto.** F1 dejó roles fijos (`attendee`, `organizer`, `admin`) pero el gobierno estaba
incompleto: el registro permitía auto-asignarse `organizer`, `admin` solo existía por seed/BD y no
había UI para gestionar usuarios ni solicitudes. El producto define la persona **Admin**
("gestionar usuarios y roles"), pero el plan de fases no tenía su panel. Además las actions pedían
nombres de rol en vez de capacidades.

**Decisión.**

- Matriz fija **rol → permisos** en `lib/auth/permissions.ts` (`event:create`, `event:update`,
  `event:delete`, `event:manage:any`, `role:request`, `role:manage`, `user:manage`), con `can(role,
  permission)` puro; `requirePermission()` en `lib/auth/guards.ts`. Sin tablas de roles/permisos
  dinámicas: el producto tiene tres personas fijas. Los conceptos (evaluador puro, capas
  menú/guard/UI oculta, tests negativos) se toman de `dashboard-react` (ADR-004), sin copiar código
  ni dependencias.
- **Auto-registro cerrado:** `/register` crea siempre `attendee` e ignora cualquier campo `role`.
- **Solicitud de rol:** un `attendee` pide `organizer` desde `/account` (una pendiente por vez,
  cancelable); `admin` aprueba o rechaza. No se puede pedir `admin`.
- **Panel `/admin`:** solo `admin` (`user:manage`/`role:manage`): solicitudes pendientes, usuarios con
  cambio de rol confirmado, alta de usuarios y últimos movimientos de auditoría. El admin puede
  **crear cuentas** indicando nombre, email, contraseña inicial y rol (Asistente/Organizador/
  Administrador): se inserta `users` + `accounts` con el hash de better-auth (sin abrir sesión del
  usuario nuevo) y se audita `user_created`. La contraseña inicial la comparte el admin por un canal
  seguro; no hay envío de emails (revisión pedida por el usuario el 2026-12-17).
- **Guardas:** un admin no cambia su propio rol; no se degrada al último admin (guard defensivo);
  todo cambio de rol/aprobación/rechazo se registra en `audit_log` (actor, target, acción,
  detalle, fecha). El cambio de rol aplica en la siguiente request porque `getCurrentUser()` lee
  `users.role` de la base en cada una.
- **Migración `0003`:** `role_requests` (FK users, CHECK `requested_role = organizer`, CHECK estado
  `pending|approved|rejected`, default `pending`) y `audit_log`.

**Alternativas.**

| Alternativa | Por qué no |
| --- | --- |
| Opción B: roles/permisos dinámicos editables en UI | Producto con 3 personas fijas y no-multi-tenant; CRUD de roles y tablas de permisos serían complejidad sin pago |
| Solo cerrar el registro y promover por BD (C) | Deja sin panel Admin ni flujo de solicitud; no cubre la persona del producto |
| Sin alta de usuarios desde el admin (solo auto-registro + promoción) | No permite dar de alta a alguien que no se registró; se agrega el alta con contraseña inicial definida por el admin, auditada y sin abrir sesión del usuario nuevo |

**Consecuencias.**

- Registrarse never otorga privilegios: para publicar eventos hay que pedir el rol y esperar
  aprobación de un admin.
- Las actions de eventos piden `event:create/update/delete` y el bypass de dueño es
  `event:manage:any` (admin); las lecturas de panel mantienen `requireRole`.
- `admin@devevents.dev` (seed local) es el admin de arranque; si en el futuro se agrega borrado de
  usuarios, el guard `LAST_ADMIN` ya defiende la invariante.

**Reversión.** Si hiciera falta roles personalizados por organización, se agregan tablas
`roles`/`permissions`/`role_permissions`/`user_roles` y `can()` pasa a leerlas; la UI y los guards
que piden permisos no cambian.

---

## ADR-012 — Reservas con sesión, cupo atómico y rebook sobre la misma fila

**Estado:** aceptada · Implementada en F3

**Contexto.** F3 definió P11 (abierta desde F1): reservar con sesión o como invitado por email. Hasta
ahora `BookEvent` era un mock, el contador de `/events/[slug]` estaba fijo en 10 y `bookings` no
sabía qué usuario reservaba. El cupo tiene que resistir dos reservas simultáneas por el último lugar y
el `UNIQUE(event_id, attendee_email)` tiene que impedir duplicados aunque el cliente lo intente dos
veces.

**Decisión.**

- **Reserva con sesión y solo rol `attendee` (P11; revisado el 2026-12-17 a pedido del usuario).**
  Solo las cuentas con rol `attendee` reservan y cancelan; `organizer` y `admin` reciben `FORBIDDEN`
  (403) si lo intentan y en el detalle ven «Las reservas se hacen con una cuenta de Asistente».
  El email sale de la cuenta y se normaliza. Sin sesión se invita a iniciar sesión. Si un usuario
  promovido conserva una reserva histórica, la ve en «Mis reservas» en solo lectura y no puede
  cancelarla. `bookings` suma `user_id` nullable con FK a `users` (para poder agregarla con
  `ALTER TABLE` en SQLite; la app la setea siempre) e índice `bookings_user_idx`. Se mantiene
  `UNIQUE(event_id, attendee_email)`.
- **Cupo atómico sin `BEGIN`.** `createBooking` controla el cupo en la misma sentencia SQL que
escribe: `INSERT … SELECT … WHERE (capacity IS NULL OR count(confirmed) < capacity)` y
`UPDATE … SET confirmed WHERE status='cancelled' AND (mismo control)`. SQLite serializa las
escrituras; dos reservas por el último lugar no pueden pasar ambas. El error del `UNIQUE` se mapea a
`ALREADY_BOOKED` releyendo la fila. Alternativa descartada: transacción explícita de Drizzle, que
en libSQL en memoria/conexión única puede chocar con transacciones concurrentes y no agrega garantía
sobre la sentencia condicional.
- **Cancelación y rebook.** Solo el dueño de la reserva cancela (admin no cancela reservas ajenas)
y solo si el evento no empezó (`CANCEL_NOT_ALLOWED`); cancelar una ya cancelada da 409. Volver a
reservar reactiva la misma fila (`cancelled → confirmed`) si hay cupo; las canceladas no cuentan para
el cupo. Eventos pasados (`startsAt < ahora`) no se reservan (`EVENT_PAST`).
- **Cupo al editar (R2).** `updateEventFromForm` rechaza con 400 y error de campo `capacity` si se
  intenta bajar la capacidad por debajo de las reservas confirmadas: «La capacidad no puede ser
  menor que las reservas confirmadas (N).»; no cuentan las canceladas y la validación corre antes de
  resolver/subir imagen o escribir.
- **Borrado con reservas (R4).** `DeleteEventButton` recibe `bookingCount` (total de reservas del
  evento) y el diálogo de confirmación agrega «También se eliminará 1 reserva asociada.» /
  «También se eliminarán N reservas asociadas.»; el borrado sigue siendo hard delete en cascada.
- **CSV para el dueño/admin.** `GET /panel/events/[id]/export` devuelve `text/csv` con BOM,
columnas `nombre,email,estado,fecha_reserva,check_in`, incluye canceladas, escapa comillas/comas/saltos
y neutraliza fórmulas (`=`, `+`, `-`, `@`). El armado vive en un helper puro (`lib/bookings/csv.ts`).
- **Permisos.** `booking:create` y `booking:cancel` solo para `attendee`; el resto de permisos de
  eventos/administración no cambia. Las lecturas «mis reservas» usan `requireUser()` (cualquier
  sesión lee solo las propias).
- **UI.** Detalle con contador real y estados (sin sesión, reservar, confirmada, llena, pasada);
«Mis reservas» en `/account`; confirmados/cupo y «Exportar CSV» en `/panel`. El seed pasa a fechas
2027 para que la demo tenga eventos futuros.

**Alternativas.**

| Alternativa | Por qué no |
| --- | --- |
| Invitado por email sin cuenta | Sin verificación de correo, cancelación débil y spam fácil |
| `BEGIN` explícito alrededor de contar e insertar | En libSQL una sola conexión no tolera transacciones concurrentes; la condición dentro de la sentencia ya es atómica |
| Borrar la fila al cancelar | Perdería el histórico y el `UNIQUE` de rebook; `cancelled` + reactivación conserva auditoría |
| Cualquier cuenta logueada reserva (organizer/admin incluidos) | Revisión 2026-12-17 (opción A): mezcla los roles del producto, permite ocupar cupo o reservar el evento propio; se restringió a `attendee` (403 al resto) |
| Nueva fila al rebook | Choca con `UNIQUE(event_id, attendee_email)` |

**Consecuencias.**

- Las reservas y las cancelaciones quedan ligadas a `users.id`; `attendee_email` es el email de la
cuenta en el momento de reservar.
- El organizador dueño o un admin exportan el CSV; un organizador ajeno/attendee reciben 403.
- El check-in real y la columna `check_in` con datos quedan para F4.

**Reversión.** Si se aceptara reserva como invitado, se deja `user_id` nullable (ya lo es) y se
agrega identificación por token de reserva; si se necesitara reserva en espera/lista, se agrega un
estado `waitlisted` y se cambia el conteo de cupo.

---

## ADR-013 — Home vitrina, catálogo paginado y panel paginado con métricas SQL

**Estado:** aceptada · Implementada en F3.7

**Contexto.** La home listaba **todos** los eventos (incluidos pasados ya no reservables) y el CTA
«Explorar eventos» apuntaba a un ancla porque `/events` no existía. `/panel` traía todas las filas
gestionadas y calculaba los KPIs globales en JS sobre todas ellas; con muchos eventos el HTML y las
consultas crecen sin cota. Tampoco había aviso de disponibilidad en las tarjetas.

**Decisión.**

- **Home = vitrina.** `getUpcomingEvents({ limit: 6 })` trae solo futuros (`startsAt >= ahora`),
  orden ascendente, máximo 6; buscador `GET /events?q=` visible; CTA «Ver todos los eventos» →
  `/events`. Sin eventos pasados en la home y copy en español.
- **Catálogo `/events`.** `getEventsPage({ page, pageSize=9, q, tag, mode, view })`: `q` por
  `instr(lower(…))` en título/descripción/lugar/venue (sin comodines), `tag` exacto con `EXISTS`
  sobre `event_tags`, `mode` sin distinguir mayúsculas, `view=upcoming|past` (asc/desc); página fuera
  de rango se limita a la última; `total/totalPages`; facets de tags/modos distintos para los
  selects. La paginación conserva los filtros en la URL.
- **Badges de disponibilidad.** `getAvailabilityBadge(confirmadas, cupo)` (puro): sin cupo → `null`;
  `available === 0` → «Cupo completo»; `available ≤ 3` o `≤ 10%` → «Últimos lugares»; si no, `null`.
  `EventCard` acepta `badge` y `EventsGrid` es presentacional; se muestran solo en próximos.
- **Panel paginado + métricas en SQL.** `getOrganizerEventsPage({ page, pageSize=10 })` con stats
  solo de la página (mismo scope dueño/admin); `getOrganizerMetrics()` agrega con
  `SUM(CASE WHEN …)`/joins sobre todos los eventos gestionados (eventos/próximos/pasados, cupo total,
  sin límite, confirmadas/canceladas, confirmadas en eventos con cupo para la ocupación media). Se
  mantiene `getOrganizerDashboard()` por compatibilidad y tests. `/panel?page=N` con
  Anterior/Siguiente y «Página X de Y».

**Alternativas.**

| Alternativa | Por qué no |
| --- | --- |
| Home con todos los eventos o scroll infinito | Catalogo disfrazado de home, HTML sin cota y mala accesibilidad; la home muestra poco y deriva a `/events` |
| «Cargar más» en la home | Innecesario con 6 tarjetas; el catálogo paginado cubre el resto |
| Recomendaciones personalizadas o destacados manuales | Requieren historial/columna `featured`; sin datos suficientes se simularía relevancia. Se evaluará en F5 |
| Virtualizar filas en cliente | Trae igual todos los datos; la paginación SQL acota la respuesta |

**Consecuencias.**

- Los eventos pasados quedan accesibles en `/events?view=past` y por URL de detalle, no en la home.
- `/events` es la ruta que faltaba desde F0 y reemplaza al ancla `#events` del Navbar/CTA.
- Las métricas del panel son independientes de la página y las consultas acotadas a 10 filas.

**Reversión.** Si se necesita feed infinito, se cambia la paginación de `/events` por cursor
(`startsAt + id`) sin tocar filtros ni UI de filtros. Si se agrega `featured`, se suma una sección
curada en la home con datos reales.

---

## ADR-014 — Check-in por QR firmado, ventana del evento y asistencia en vivo por SSE

**Estado:** aceptada · Implementada en F4

**Contexto.** La tabla `check_ins` ya existía desde `0000` con `UNIQUE(booking_id)` (idempotencia) y
`checked_in_by`, y el CSV/tabla de gestión ya leían `checked_in_at`, pero no había forma de emitir
un pase, escanearlo ni ver la asistencia en vivo. La pantalla de check-in se usa de pie, con el
celular del organizador, muchas veces sin buena cámara; el organizador puede estar en un evento en
curso y el tablero debe reflejar cada llegada sin recargar.

**Decisión.**

- **Token firmado sin estado.** `v1.<payload-base64url>.<hmac-base64url>` con payload JSON
  `{ v: 1, b: bookingId, e: eventId }` y HMAC-SHA256 con `AUTH_SECRET` (`resolveAuthSecret`
  compartido con better-auth; fallback solo dev, obligatorio en runtime de producción). Verificación
  con `timingSafeEqual`; un token válido de otro evento devuelve `wrong_event` (409) y cualquier
  firma/forma rota es `INVALID_TOKEN` (400). No se usa el `booking.id` desnudo y no hay migración.
- **Ventana (decisión 1A).** Abre en `startsAt`; cierra en `endsAt` si existe; si no hay `endsAt`,
  al final del día UTC del inicio (`23:59:59.999`). Bordes inclusivos. Antes → `CHECKIN_NOT_STARTED`;
  después → `CHECKIN_CLOSED` (409, mensajes en español). El evento en curso sigue siendo «pasado»
  para reservar/cancelar (`isEventPast`), pero sí admite check-in dentro de su ventana.
- **Pases en `/account`.** Cada reserva confirmada con ventana no cerrada muestra «Ver mi QR»
  (`<details>`) con un SVG server-side (fondo blanco, módulos oscuros, `role="img"`).
- **Generación del QR.** Dependencia `qrcode-generator@2.0.4` (MIT, sin dependencias transitivas)
  sólo para la matriz (corrección M); la app arma el path SVG y el componente React, sin inyectar
  HTML de la librería ni usar servicios externos.
- **Escaneo y fallback (decisión 2A).** `CheckInScanner` usa `BarcodeDetector` nativo + `getUserMedia`
  (`facingMode: { ideal: 'environment' }`) con loop cada 250 ms, dedupe temporal (~3 s) y sin
  llamadas solapadas; si el navegador no lo soporta o se niega el permiso, muestra el aviso y queda
  la **entrada manual por email** (`checkInByEmail`: email normalizado → reserva confirmada del
  evento → mismo check-in idempotente).
- **Servidor y permisos.** Nuevo permiso `attendance:checkin` (organizer y admin; attendee no). Cada
  acción autoriza permiso + evento existente + dueño o `event:manage:any` (admin), y devuelve 401/403
  sin fugar datos de eventos ajenos. `checkInByToken`/`checkInByEmail` rechazan reservas canceladas,
  validan la ventana y hacen `INSERT … ON CONFLICT(booking_id) DO NOTHING RETURNING id`; si no
  inserta, devuelven `alreadyCheckedIn: true` con la hora/actor originales de la fila existente.
  `getEventAttendance` arma el snapshot con `buildAttendanceBoard` (reservados = confirmadas,
  presentes = confirmadas con check-in, ausentes = diferencia, canceladas aparte, % redondeado o
  `null`).
- **Pantalla y SSE (decisión 4A).** Ruta dedicada `/panel/events/[id]/asistencia` (dueño/admin):
  escáner + tablero vivo + tabla + link CSV. Stream en
  `/panel/events/[id]/asistencia/stream` (route handler autenticado en cada conexión, `force-dynamic`,
  Node). Cada conexión consulta la base cada ~1 s (ticks secuenciales, sin solaparse), emite el
  snapshot inicial como `event: attendance` y sólo reemite si el JSON cambió; comentario `: ping`
  cada ~15 ticks; limpia `setTimeout` al cancelar o abortar. El cliente `EventSource` (misma cookie)
  actualiza las tarjetas/tabla y muestra «En vivo» / «Reconectando…».

**Alternativas.**

| Alternativa | Por qué no |
| --- | --- |
| QR con `booking.id` desnudo o token aleatorio en tabla | Adivinable/falsificable o requiere migración y rotación; el HMAC sin estado ya vincula reserva y evento |
| Permitir check-in en cualquier momento | Permite check-in meses antes y deja reservas canceladas con check-in; la ventana propia lo evita |
| Fallback tipeando el token | Imposible de dictar por teléfono; el email normalizado ya está en la reserva |
| API externa de generación de QR o codificador propio | Rompe offline/privacidad o es complejo y riesgoso; `qrcode-generator` es chico y auditable |
| Bus de eventos en memoria | En Next el server action y el route handler pueden no compartir módulo; el polling SQL funciona en dev y en un proceso Node |
| Polling del cliente o WebSocket | Más requests o sin soporte en el runtime; SSE encaja con el flujo unidireccional |
| Incrustar escáner/tablero en `/panel/events/[id]` | Pantalla de gestión cargada; la ruta dedicada es más clara el día del evento |

**Consecuencias y riesgos.**

- No hay migración nueva: `check_ins` y el `check_in` del CSV ya estaban preparados.
- Cambiar `AUTH_SECRET` invalida los QR emitidos (y las sesiones). El QR es un pase estático: quien
  lo tenga puede mostrarlo; el organizador dueño/admin controla cuándo se escanea y la ventana.
- `BarcodeDetector` no existe en todos los navegadores (y exige localhost o HTTPS): el fallback por
  email y la lista visible cubren el flujo.
- El SSE con polling a la base está pensado para el proceso Node local; el límite de conexiones
  largas en serverless se revisará en F5 (posible fallback a polling corto).
- Cada cliente conectado hace ~1 consulta SQL por segundo mientras la pantalla está abierta.

**Reversión.** Si se necesitara revocar/rotar pases individuales, se guarda un `token_version` o
nonce en `bookings` con migración y se incluye en el HMAC. Si el SSE no rinde en serverless, se
reemplaza por un endpoint de snapshot consultado por intervalo desde el cliente. Si se retira
`qrcode-generator`, sólo cambia `buildQrGraphic` (`lib/checkin/qr.ts`).
