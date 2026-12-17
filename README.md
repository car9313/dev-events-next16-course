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

El seed crea dos usuarios de ejemplo con contraseña **solo fuera de producción**
(`NODE_ENV !== 'production'`):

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
| `TURSO_DATABASE_URL` | Producción | URL de la base en Turso (ADR-006) |
| `TURSO_AUTH_TOKEN` | Producción | Token de Turso |
| `AUTH_SECRET` | Producción y F1 | Firma de sesión de better-auth; en desarrollo hay fallback, en producción es obligatoria |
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

## Documentación

- [`AGENTS.md`](AGENTS.md) — punto de entrada y reglas del repo.
- [`docs/00-producto.md`](docs/00-producto.md) — alcance, personas y criterios de aceptación.
- [`docs/02-arquitectura.md`](docs/02-arquitectura.md) — capas, modelo de datos y flujos.
- [`docs/01-adr-stack.md`](docs/01-adr-stack.md) — decisiones de arquitectura.
- [`docs/03-plan-fases.md`](docs/03-plan-fases.md) — fases F0 a F5 y estado.
- [`docs/superpowers/specs/2026-12-16-f1-auth-design.md`](docs/superpowers/specs/2026-12-16-f1-auth-design.md) — diseño de F1 (auth y roles).
- [`docs/superpowers/plans/2026-12-16-f1-auth.md`](docs/superpowers/plans/2026-12-16-f1-auth.md) — plan paso a paso de F1.
- [`odd/tasks/`](odd/tasks) — bitácora de trabajo por fase.

## Estado

F0 (infraestructura) y F1 (autenticación y roles) cerradas; F1 está en la rama `feat/f1-auth`,
pendiente de fusión. La fase en curso y lo que falta están en [`docs/03-plan-fases.md`](docs/03-plan-fases.md).
