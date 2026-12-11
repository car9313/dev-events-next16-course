# 01 — Decisiones de arquitectura (ADR)

> **Fecha:** 2026-12-11 · Cada decisión incluye alternativas descartadas, consecuencias y **criterio de
> reversión**: el supuesto que, si deja de cumplirse, obliga a reabrirla.

Formato: contexto → decisión → alternativas → consecuencias → reversión.

---

## ADR-001 — SQLite/libSQL + Drizzle en lugar de MongoDB/Mongoose

**Estado:** propuesta · **Reemplaza a:** MongoDB Atlas + Mongoose 9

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

**Estado:** propuesta · Depende de F1

**Contexto.** Hoy `POST /api/events` es anónimo: cualquiera crea eventos y consume cuota de ImageKit.
No existen usuarios, ni sesiones, ni forma de distinguir al organizador del asistente.

**Decisión.** Autenticación con **email y contraseña** usando `better-auth` sobre Drizzle, con tres roles
(`attendee`, `organizer`, `admin`). La autorización se evalúa en el servidor, en cada server action y en
`middleware.ts`, con un helper `requireRole()`/`can()`. La UI usa el mismo criterio solo para ocultar
acciones.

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

**Estado:** propuesta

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
