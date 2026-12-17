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
| `TURSO_DATABASE_URL` | Producción | URL de la base en Turso (ADR-006) |
| `TURSO_AUTH_TOKEN` | Producción | Token de Turso |
| `AUTH_SECRET` | Producción y F1 | Firma de sesión de better-auth; en desarrollo hay fallback, en producción es obligatoria |
| `BETTER_AUTH_URL` | Producción (opcional) | URL pública de la app (p. ej. `https://<proyecto>.vercel.app`); si falta, better-auth la deriva del request |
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

## Despliegue en Vercel (Turso)

Vercel sirve Next.js 16 sin cambios, pero **el archivo `.data/dev.db` no persiste** en serverless: el
entorno desplegado usa Turso (ADR-006). `main` es producción y `dev` es la rama de integración.

1. Creá la base en Turso y anotá `TURSO_DATABASE_URL` y `TURSO_AUTH_TOKEN`.
2. Desde tu máquina, aplicá migraciones y seed contra esa base:
   ```bash
   TURSO_DATABASE_URL="libsql://..." TURSO_AUTH_TOKEN="..." pnpm db:migrate
   TURSO_DATABASE_URL="libsql://..." TURSO_AUTH_TOKEN="..." pnpm db:seed
   ```
   El seed contra una URL remota **no** crea las contraseñas de desarrollo; para tener un
   organizador real registrate en `/register` eligiendo Organizador.
3. Importá el repo en Vercel (framework Next.js, Node 22, build `pnpm build`).
4. Configurá las variables de entorno del proyecto en Vercel:
   - `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` — obligatorias.
   - `AUTH_SECRET` — obligatoria en runtime de producción (`openssl rand -base64 32`).
   - `BETTER_AUTH_URL` — recomendada: `https://<proyecto>.vercel.app`.
   - `IMAGEKIT_PUBLIC_KEY`, `IMAGEKIT_PRIVATE_KEY`, `IMAGEKIT_URL_UPLOAD` — solo para crear eventos
     con imagen (panel F2).
5. Deployá y probá `/register`, `/login`, `/account` y la home con los eventos del seed.

Sin `TURSO_DATABASE_URL`, la app intenta abrir un archivo local que en Vercel no es persistente ni
fiable; el arranque de auth en producción además falla si falta `AUTH_SECRET`.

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

F0 (infraestructura) y F1 (autenticación y roles) cerradas y en `main` (producción) y `dev`
(integración). Cada fase nueva sale de `dev` como `feat/fX-…` y se integra con PR a `dev`. La fase
en curso y lo que falta están en [`docs/03-plan-fases.md`](docs/03-plan-fases.md).
