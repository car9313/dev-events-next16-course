# DevEvents

Plataforma de eventos para developers: explorar eventos, ver el detalle y reservar una plaza.
Construida con **Next.js 16 (App Router, RSC) + React 19 + TypeScript**, con **SQLite/libSQL** y
**Drizzle ORM**.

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

En F1 el rol se elige al registrarse (`attendee` u `organizer`; `admin` nunca se auto-asigna).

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
  tener un organizador real se registra en `/register` eligiendo Organizador.
- `AUTH_SECRET` es obligatoria en runtime de producción (`openssl rand -base64 32`); en desarrollo hay
  fallback. `IMAGEKIT_*` solo hace falta para crear eventos con imagen (panel F2).

## Documentación

- [`AGENTS.md`](AGENTS.md) — punto de entrada y reglas del repo.
- [`docs/00-producto.md`](docs/00-producto.md) — alcance, personas y criterios de aceptación.
- [`docs/02-arquitectura.md`](docs/02-arquitectura.md) — capas, modelo de datos y flujos.
- [`docs/01-adr-stack.md`](docs/01-adr-stack.md) — decisiones de arquitectura.
- [`docs/03-plan-fases.md`](docs/03-plan-fases.md) — fases F0 a F5 y estado.
- [`docs/04-usuarios-y-roles.md`](docs/04-usuarios-y-roles.md) — quién interactúa, roles, permisos y qué puede hacer cada uno.
- [`docs/05-home-y-catalogo.md`](docs/05-home-y-catalogo.md) — qué eventos se ven en la home y cómo funciona el catálogo `/events`.
- [`docs/superpowers/specs/2026-12-16-f1-auth-design.md`](docs/superpowers/specs/2026-12-16-f1-auth-design.md) — diseño de F1 (auth y roles).
- [`docs/superpowers/plans/2026-12-16-f1-auth.md`](docs/superpowers/plans/2026-12-16-f1-auth.md) — plan paso a paso de F1.
- [`odd/tasks/`](odd/tasks) — bitácora de trabajo por fase.

## Estado

F0 (infraestructura), F1 (autenticación y roles), F2 (panel del organizador), F2.5 (administración y
solicitudes de rol), F3 (reservas con cupo y export CSV), F3.5 (gestión por evento y métricas del
organizador), F3.6 (solo `attendee` reserva y cancela) y F3.7 (home vitrina, catálogo `/events` y
paginación del panel) cerradas; F3.7 está en la rama `feat/f3.7-home-catalogo`, pendiente de PR a
`dev`. El trabajo y las demos son **en local con SQLite**; el deploy en la nube queda para F5
(ADR-010). La fase en curso y lo que falta están en [`docs/03-plan-fases.md`](docs/03-plan-fases.md).
