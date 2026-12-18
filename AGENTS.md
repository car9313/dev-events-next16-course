# AGENTS.md — DevEvents

> Punto de entrada para cualquier agente o persona que trabaje en este repo.
> **Última actualización: 2026-12-17.** Este archivo es corto a propósito: el detalle vive enlazado.

---

## 1. Qué es este proyecto

Plataforma de eventos para developers en **Next.js 16 (App Router, RSC) + React 19 + TypeScript**.
Dos superficies sobre el mismo dominio:

- **Público** — explorar eventos, ver el detalle, reservar una plaza.
- **Organizador** — crear y editar sus eventos, ver reservas, hacer check-in por QR y seguir la
  asistencia en vivo.

**Estado real hoy (2026-12-17):** **F0, F1, F2, F2.5 y F3 completadas** en `dev` (F0/F1 también en
`main`); **F3.5 (gestión por evento y métricas del organizador) y F3.6 (solo `attendee` reserva y
cancela)** completadas en la rama `feat/f3.5-panel-metricas` (PR pendiente a `dev`; 15 archivos de
test / 180 tests, `pnpm verify` en verde): copy «Reservar plaza» / «Tu reserva está confirmada»;
`/panel/events/[id]` con KPIs
del evento (confirmadas/cupo, total, canceladas, disponibles, ocupación), tabla de reservas y
export CSV; `/panel` con tablero de métricas (eventos próximos/pasados, confirmadas/canceladas,
ocupación media) y «Gestionar» por evento; detalle público con «Gestionar evento» solo para dueño o
admin; `organizer`/`admin` no reservan ni cancelan (403; ven «Las reservas se hacen con una cuenta
de Asistente»); al editar un evento la capacidad no puede quedar por debajo de las reservas
confirmadas (R2) y el diálogo de eliminar avisa cuántas reservas asociadas se borrarán (R4). Reserva con sesión de `attendee` y cupo atómico con `UNIQUE(event_id, attendee_email)`,
cancelación propia
con rebook y «Mis reservas» en `/account` (F3, ADR-012). También: `/admin` gestiona solicitudes de
rol, crea usuarios y cambia roles con auditoría (ADR-011), y `/panel` mantiene CRUD de eventos
propios con imagen validada por magic bytes. La parte pública lee de la base con **Drizzle +
libSQL** (ADR-001) y la identidad corre con **better-auth** sobre Drizzle (ADR-005, ADR-007). Falta
F4 (check-in QR y tablero) y F5 (calidad/deploy). **Se trabaja en local** con SQLite
(`.data/dev.db`); el deploy en la nube está diferido a F5 (Turso bloqueado desde Cuba; candidato
Cloudflare D1 + Workers; demo pública con Cloudflare Tunnel) — ver ADR-010.

## 2. Orden de lectura obligatorio

1. `AGENTS.md` (este archivo).
2. [`docs/00-producto.md`](docs/00-producto.md) — para quién es, alcance y no-alcance.
3. [`docs/02-arquitectura.md`](docs/02-arquitectura.md) — capas, modelo de datos y flujos.
4. [`docs/01-adr-stack.md`](docs/01-adr-stack.md) — las decisiones y por qué.
5. [`docs/03-plan-fases.md`](docs/03-plan-fases.md) — qué se construye en qué orden.
6. [`docs/04-usuarios-y-roles.md`](docs/04-usuarios-y-roles.md) — quién interactúa, roles, permisos y
   qué puede hacer cada uno (tocar auth/roles/panel/admin).
7. El diseño y el plan de la fase en curso, si existen: `docs/superpowers/specs/` y `docs/superpowers/plans/`.

## 3. Reglas duras

1. **Nunca `fetch` a la propia API desde un componente de servidor.** Se importa la server action
   (ADR-003). Un `fetch` a `localhost` o a una URL de entorno en RSC es el bug que ya costó un
   `Digest: 2197305865`.
2. **Auth y permisos se verifican en el servidor**, en cada server action y en `proxy.ts` (el
   middleware de Next 16). La UI solo oculta; nunca autoriza (ADR-005).
3. **Todo cambio de schema va con migración de `drizzle-kit` versionada.** `db:push` es solo para
   explorar en local y nunca toca el entorno desplegado.
4. **Gate único antes de dar algo por terminado:**
   ```bash
   pnpm typecheck && pnpm lint && pnpm test && pnpm build
   ```
   Si el gate no está verde, el trabajo no está terminado.
5. **Gestor de paquetes: pnpm.** `package-lock.json` se elimina en F0; no se reintroduce npm.
6. **Idioma:** documentos, UI y mensajes de error en español. Código, identificadores y mensajes de
   commit en inglés.
7. **Este repo no se fusiona con `dashboard-paises`** (ADR-004). Son dos piezas de portafolio con
   historias distintas.
8. **Fuentes self-hosted.** No reintroducir `next/font/google` (ADR-002): el proxy corporativo cuelga
   el build.
9. **Ramas:** `main` es producción y solo recibe releases desde `dev`; `dev` es la rama de
   integración. Cada fase nace de `dev` como `feat/fX-<nombre>` (p. ej. `feat/f2-panel`) y se
   integra con PR a `dev`. Los arreglos urgentes de producción salen de `main` en una rama
   `fix/...` y vuelven a `dev`.

## 4. Dónde vive qué

| Ruta | Contenido |
| --- | --- |
| `app/` | Rutas (RSC), layouts y route handlers |
| `app/api/` | API HTTP pública (consumo externo, no interna) |
| `components/` | UI sin lógica de negocio |
| `lib/actions/` | Server actions: el único camino entre UI y datos |
| `lib/auth/` | Sesión, guards (`requireUser`/`requireRole`) y actions de autenticación (F1) |
| `lib/db/` | Cliente libSQL y schema Drizzle (F0) |
| `drizzle/` | Migraciones generadas, versionadas en git (F0, F1) |
| `docs/` | Producto, arquitectura, ADRs y plan; diseño y plan de implementación por fase en `docs/superpowers/` |
| `odd/tasks/` | Bitácora de trabajo por fase (`f0-infra.md`, `f1-auth.md`) |
| `scripts/` | Utilidades de desarrollo (descarga de fuentes, `db:check`) |

## 5. Comandos

```bash
pnpm dev            # servidor de desarrollo
pnpm build          # build de producción
pnpm lint           # eslint

# a partir de F0
pnpm typecheck      # tsc --noEmit
pnpm verify         # typecheck + lint + test + build
pnpm db:generate    # genera migración desde lib/db/schema.ts
pnpm db:migrate     # aplica migraciones pendientes
pnpm db:seed        # carga los eventos de ejemplo
pnpm db:check       # prueba que los constraints existen de verdad (rol, estado, unique, FK)
```

## 6. Trabajo pendiente conocido

Ver [`docs/03-plan-fases.md`](docs/03-plan-fases.md). **F0 y F1 cerradas**; pendiente: F2 panel del
organizador, F3 reservas con cupo, F4 check-in QR, F5 calidad y deploy.

---

## 7. Protocolo de entrega por fase

Cómo se reporta el trabajo. No es opcional: define cuándo se puede pasar a la fase siguiente.

1. **Ninguna fase termina en silencio.** Al cerrarla se informa qué se hizo y se explica **en modo
tutor**: qué problema resolvía cada pieza, por qué se eligió así y qué alternativa se descartó. El
objetivo no es solo que funcione, sino que quien lee pueda defenderlo.
2. **Ninguna fase termina sin lista de revisión.** Qué mirar, con qué comando y qué resultado esperar,
para que el dueño del repo lo compruebe antes de autorizar la siguiente.
3. **La base se verifica a mano antes de construir encima.** Antes de avanzar sobre la comunicación con
la base de datos y el manejo de variables de entorno se avisa explícitamente para que se compruebe el
funcionamiento en la máquina. Ninguna fase posterior arranca sin ese visto bueno.
4. **El gate no se negocia.** `pnpm verify` en verde es la condición para reportar una fase como
terminada. Si algo quedó en rojo, se dice qué y por qué, nunca se presenta como terminado.
