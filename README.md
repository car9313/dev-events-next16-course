# DevEvents

Plataforma de eventos para developers: explorar eventos, ver el detalle y reservar una plaza.
Construida con **Next.js 16 (App Router, RSC) + React 19 + TypeScript**, con **SQLite/libSQL** y
**Drizzle ORM**.

## Qué es DevEvents

Dos superficies sobre el mismo dominio de eventos:

- **Público:** home vitrina en español con buscador y hasta 6 próximos (sin pasados), catálogo
  `/events` con búsqueda `q`, filtros por tag/modalidad, Próximos/Pasados, paginación de 9 y badges
  («Últimos lugares» / «Cupo completo»), y detalle del evento con agenda, tags, organizador y
  eventos similares. Los eventos pasados se consultan en `/events?view=past`.
- **Organizador:** panel `/panel` con tablero de métricas globales (en SQL) y listado paginado de a
  10, alta/edición/borrado de eventos propios con imagen validada, gestión por evento
  (`/panel/events/[id]`) con KPIs, tabla de reservas y export CSV, y **asistencia en vivo**
  (`/panel/events/[id]/asistencia`): check-in escaneando el QR firmado (o por email como fallback),
  tablero SSE con reservados/presentes/ausentes/% y tabla actualizada sin recargar.
- **Administración:** `/admin` con solicitudes de rol, creación de usuarios, cambio de rol y
  auditoría; también puede hacer check-in y ver la asistencia de cualquier evento.

**Roles:** visitante (solo lectura), `attendee` (reserva y cancela sus reservas), `organizer` (crea y
administra sus eventos) y `admin` (gestiona solicitudes, usuarios y roles). El registro público
siempre crea `attendee`; para ser organizador se solicita desde `/account` y un admin lo aprueba.
Solo `attendee` reserva y cancela; el cupo se descuenta de forma atómica y no se permiten dos
reservas confirmadas del mismo email en un evento (si se cancela, se puede volver a reservar).

**Estado:** F0–F4 completadas (auth y roles, panel del organizador, administración, reservas con
cupo y export CSV, gestión por evento y métricas, home/catálogo y paginación del panel, check-in por
QR y asistencia en vivo). Pendiente: **F5** (calidad y despliegue). Detalle en
[`docs/03-plan-fases.md`](docs/03-plan-fases.md).

## Requisitos

- Node.js 22 o superior
- pnpm 12

## Arranque

```bash
pnpm install
pnpm db:migrate   # crea .data/dev.db y aplica las migraciones
pnpm db:seed      # carga 6 eventos y 2 usuarios de ejemplo
pnpm dev
```

Abrí <http://localhost:3000>.

### Usuarios de desarrollo

El seed crea dos usuarios de ejemplo con contraseña **solo con base local (`file:`) y fuera de
producción**, para que esas credenciales nunca lleguen a una base remota:

| Email | Contraseña | Rol |
| --- | --- | --- |
| `organizador@devevents.dev` | `dev-organizer-2026` | `organizer` |
| `admin@devevents.dev` | `dev-admin-2026` | `admin` |

El registro público siempre crea `attendee` (no se puede elegir rol al registrarse). Para crear
eventos, la cuenta solicita ser organizador desde `/account` y un `admin` aprueba la solicitud;
`admin` nunca se auto-asigna.

En desarrollo no hace falta configurar nada: la base es un archivo local (`.data/dev.db`) y la app
funciona **sin conexión a internet**. Las fuentes también están versionadas en `app/fonts/`, así que
el build no descarga nada.

## Variables de entorno

Copiá `.env.example` a `.env.local`. En desarrollo el archivo puede quedar vacío.

| Variable | Cuándo | Para qué |
| --- | --- | --- |
| `TURSO_DATABASE_URL` | Remoto (opcional) | URL de la base libSQL/Turso; el deploy está diferido a F5 (ADR-010) |
| `TURSO_AUTH_TOKEN` | Remoto (opcional) | Token de Turso |
| `AUTH_SECRET` | Deploy y F1 | Firma de sesión de better-auth; en desarrollo hay fallback, en producción es obligatoria |
| `BETTER_AUTH_URL` | Deploy (opcional) | URL pública de la app; si falta, better-auth la deriva del request |
| `IMAGEKIT_PUBLIC_KEY` / `IMAGEKIT_PRIVATE_KEY` / `IMAGEKIT_URL_UPLOAD` | Alta de eventos | Subida de imágenes |

## Scripts

```bash
pnpm dev            # servidor de desarrollo
pnpm build          # build de producción
pnpm lint           # eslint
pnpm typecheck      # tsc --noEmit
pnpm test           # vitest
pnpm verify         # typecheck + lint + test + build
pnpm db:generate    # genera una migración desde lib/db/schema.ts
pnpm db:migrate     # aplica migraciones pendientes
pnpm db:seed        # datos de ejemplo (idempotente)
pnpm db:check       # verifica contra la base que los constraints rechazan lo inválido
pnpm db:studio      # explorador de la base
```

## Despliegue (estado actual)

El desarrollo y las demos son **en local con SQLite** (`.data/dev.db`). El despliegue en la nube
queda **diferido a F5**; la decisión completa está en ADR-010 (`docs/01-adr-stack.md`).

- **Demo pública temporal:** exponer la app local con Cloudflare Tunnel, por ejemplo
  `cloudflared tunnel --url http://localhost:3000`. La base sigue siendo `.data/dev.db`; la PC debe
  quedar prendida y la URL no es permanente. No es un deploy 24/7.
- **Por qué no Turso/Vercel hoy:** el alta en Turso está bloqueada desde Cuba; Neon y Supabase dan
  403 en la red de desarrollo. La cuenta de Cloudflare del dueño sí funciona y es el candidato
  principal para F5.
- **Candidato F5:** Cloudflare D1 (SQLite gestionado) + Workers/Pages con OpenNext, o un Postgres
  accesible desde Cuba (implicaría cambiar el dialecto de Drizzle y regenerar las migraciones).
- **Si en algún momento se usa libSQL/Turso:** `drizzle.config.ts` ya cambia al dialecto `turso` con
  `TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN`, y `pnpm db:migrate` / `pnpm db:seed` funcionan contra
  remoto. El seed contra una URL remota **no** crea las cuentas con contraseña de desarrollo; para
  tener un organizador real se registra en `/register` y se solicita el rol de organizador desde
  `/account` (lo aprueba un admin).
- `AUTH_SECRET` es obligatoria en runtime de producción (`openssl rand -base64 32`); en desarrollo hay
  fallback. `IMAGEKIT_*` solo hace falta para crear eventos con imagen (panel F2).

## Documentación

> **Regla del repo:** cada cambio de negocio actualiza la documentación afectada en la misma rama/PR
> (`AGENTS.md` §3.10).

- [`AGENTS.md`](AGENTS.md) — punto de entrada y reglas del repo.
- [`docs/00-producto.md`](docs/00-producto.md) — alcance, personas y criterios de aceptación.
- [`docs/02-arquitectura.md`](docs/02-arquitectura.md) — capas, modelo de datos y flujos.
- [`docs/01-adr-stack.md`](docs/01-adr-stack.md) — decisiones de arquitectura.
- [`docs/03-plan-fases.md`](docs/03-plan-fases.md) — fases F0 a F5 y estado.
- [`docs/04-usuarios-y-roles.md`](docs/04-usuarios-y-roles.md) — quién interactúa, roles, permisos y qué puede hacer cada uno.
- [`docs/05-home-y-catalogo.md`](docs/05-home-y-catalogo.md) — qué eventos se ven en la home y cómo funciona el catálogo `/events`.
- [`docs/06-flujos-por-rol-y-caso-de-uso.md`](docs/06-flujos-por-rol-y-caso-de-uso.md) — flujos completos por rol y caso de uso: UI, server actions, permisos y escrituras.
- [`docs/superpowers/specs/2026-12-16-f1-auth-design.md`](docs/superpowers/specs/2026-12-16-f1-auth-design.md) — diseño de F1 (auth y roles).
- [`docs/superpowers/plans/2026-12-16-f1-auth.md`](docs/superpowers/plans/2026-12-16-f1-auth.md) — plan paso a paso de F1.
- [`odd/tasks/`](odd/tasks) — bitácora de trabajo por fase.

## Estado

F0 (infraestructura), F1 (autenticación y roles), F2 (panel del organizador), F2.5 (administración y
solicitudes de rol), F3 (reservas con cupo y export CSV), F3.5 (gestión por evento y métricas del
organizador), F3.6 (solo `attendee` reserva y cancela), F3.7 (home vitrina, catálogo `/events` y
paginación del panel) y F4 (check-in por QR firmado y asistencia en vivo por SSE) cerradas. F4 está
en la rama `feat/f4-checkin-qr`, pendiente de PR a `dev`. El trabajo y las demos son **en local con
SQLite**; el deploy en la nube queda para F5 (ADR-010). La fase en curso y lo que falta están en
[`docs/03-plan-fases.md`](docs/03-plan-fases.md).
