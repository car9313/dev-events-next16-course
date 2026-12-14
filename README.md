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

En desarrollo no hace falta configurar nada: la base es un archivo local (`.data/dev.db`) y la app
funciona **sin conexión a internet**. Las fuentes también están versionadas en `app/fonts/`, así que
el build no descarga nada.

## Variables de entorno

Copiá `.env.example` a `.env.local`. En desarrollo el archivo puede quedar vacío.

| Variable | Cuándo | Para qué |
| --- | --- | --- |
| `TURSO_DATABASE_URL` | Producción | URL de la base en Turso (ADR-006) |
| `TURSO_AUTH_TOKEN` | Producción | Token de Turso |
| `AUTH_SECRET` | F1 | Firma de sesión |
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

## Estado

En construcción. La fase en curso y lo que falta están en
[`docs/03-plan-fases.md`](docs/03-plan-fases.md).
