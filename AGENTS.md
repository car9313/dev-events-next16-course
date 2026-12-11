# AGENTS.md — DevEvents

> Punto de entrada para cualquier agente o persona que trabaje en este repo.
> **Última actualización: 2026-12-11.** Este archivo es corto a propósito: el detalle vive enlazado.

---

## 1. Qué es este proyecto

Plataforma de eventos para developers en **Next.js 16 (App Router, RSC) + React 19 + TypeScript**.
Dos superficies sobre el mismo dominio:

- **Público** — explorar eventos, ver el detalle, reservar una plaza.
- **Organizador** — crear y editar sus eventos, ver reservas, hacer check-in por QR y seguir la
  asistencia en vivo.

**Estado real hoy:** es un proyecto de curso a medio camino. La parte pública funciona y lee de la
base; todavía corre sobre MongoDB/Mongoose (ADR-001 decide la migración), no hay autenticación, no
hay tests y no hay CI.

## 2. Orden de lectura obligatorio

1. `AGENTS.md` (este archivo).
2. [`docs/00-producto.md`](docs/00-producto.md) — para quién es, alcance y no-alcance.
3. [`docs/02-arquitectura.md`](docs/02-arquitectura.md) — capas, modelo de datos y flujos.
4. [`docs/01-adr-stack.md`](docs/01-adr-stack.md) — las decisiones y por qué.
5. [`docs/03-plan-fases.md`](docs/03-plan-fases.md) — qué se construye en qué orden.

## 3. Reglas duras

1. **Nunca `fetch` a la propia API desde un componente de servidor.** Se importa la server action
   (ADR-003). Un `fetch` a `localhost` o a una URL de entorno en RSC es el bug que ya costó un
   `Digest: 2197305865`.
2. **Auth y permisos se verifican en el servidor**, en cada server action y en `middleware.ts`. La UI
   solo oculta; nunca autoriza (ADR-005).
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

## 4. Dónde vive qué

| Ruta | Contenido |
| --- | --- |
| `app/` | Rutas (RSC), layouts y route handlers |
| `app/api/` | API HTTP pública (consumo externo, no interna) |
| `components/` | UI sin lógica de negocio |
| `lib/actions/` | Server actions: el único camino entre UI y datos |
| `lib/db/` | Cliente libSQL y schema Drizzle (F0) |
| `drizzle/` | Migraciones generadas, versionadas en git (F0) |
| `docs/` | Producto, arquitectura, ADRs y plan |
| `scripts/` | Utilidades de desarrollo (descarga de fuentes) |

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
```

## 6. Trabajo pendiente conocido

Ver [`docs/03-plan-fases.md`](docs/03-plan-fases.md). Resumen: F0 infraestructura, F1 auth y roles,
F2 panel del organizador, F3 reservas con cupo, F4 check-in QR, F5 calidad y deploy.
