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

**Estado real hoy (2026-12-18):** **F0, F1, F2, F2.5, F3, F3.5, F3.6 y F3.7 completadas** en `dev`
(F0/F1 también en `main`; F3.7 fusionada en PR #12, `c3fb0b1`); **F4 (check-in por QR y asistencia en
vivo) completada** en la rama `feat/f4-checkin-qr` (PR pendiente a `dev`; 21 archivos de test / 233
tests, `pnpm verify` en verde): QR firmado HMAC-SHA256 por reserva visible en `/account` («Ver mi
QR»), pantalla `/panel/events/[id]/asistencia` (dueño/admin) con escáner `BarcodeDetector` +
`getUserMedia`, fallback manual por email, tablero SSE (reservados/presentes/ausentes/%/tabla) que
actualiza en ~1 s sin recargar, check-in idempotente con ventana desde `startsAt` hasta `endsAt` (o
fin del día UTC del inicio), permiso `attendance:checkin` y CSV con `check_in` (ADR-014). También:
home vitrina en español con buscador y hasta 6 próximos, catálogo `/events` con filtros
`q`/`tag`/`mode`, Próximos/Pasados, paginación de 9 y badges «Últimos lugares»/«Cupo completo» (F3.7,
ADR-013); `/panel` paginado de 10 con métricas SQL; `/panel/events/[id]` con KPIs, reservas y CSV;
`/admin` con solicitudes de rol, alta/cambio de usuarios y auditoría (ADR-011); reserva solo para
`attendee` con cupo atómico, `UNIQUE(event_id, attendee_email)`, cancelación propia con rebook y «Mis
reservas» (ADR-012); R2 (cupo al editar) y R4 (aviso de reservas al eliminar); registro solo
`attendee`. **Se trabaja en local** con SQLite (`.data/dev.db`); el deploy en la nube está diferido a
F5 (Turso bloqueado desde Cuba; candidato Cloudflare D1 + Workers; demo pública con Cloudflare
Tunnel) — ver ADR-010. Falta F5 (calidad y deploy).
## 2. Orden de lectura obligatorio

1. `AGENTS.md` (este archivo).
2. [`docs/00-producto.md`](docs/00-producto.md) — para quién es, alcance y no-alcance.
3. [`docs/02-arquitectura.md`](docs/02-arquitectura.md) — capas, modelo de datos y flujos.
4. [`docs/01-adr-stack.md`](docs/01-adr-stack.md) — las decisiones y por qué.
5. [`docs/03-plan-fases.md`](docs/03-plan-fases.md) — qué se construye en qué orden.
6. [`docs/04-usuarios-y-roles.md`](docs/04-usuarios-y-roles.md) — quién interactúa, roles, permisos y
   qué puede hacer cada uno (tocar auth/roles/panel/admin).
7. [`docs/05-home-y-catalogo.md`](docs/05-home-y-catalogo.md) — qué eventos se ven en la home, cómo
   funciona `/events` (filtros, paginación, badges) y sus bordes (tocar home/catálogo/eventos).
8. [`docs/06-flujos-por-rol-y-caso-de-uso.md`](docs/06-flujos-por-rol-y-caso-de-uso.md) — flujos
   completos por rol y caso de uso (UI → server action → datos → errores).
9. El diseño y el plan de la fase en curso, si existen: `docs/superpowers/specs/` y `docs/superpowers/plans/`.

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
10. **Documentación obligatoria en el mismo cambio:** cada alta, cambio o baja de negocio (nuevo
    caso de uso, rol/permiso, regla de negocio, ruta, flujo, schema o decisión) actualiza en la
    misma rama/PR la documentación afectada: **siempre** `docs/06-flujos-por-rol-y-caso-de-uso.md`
    cuando cambia un flujo por rol/caso de uso; `docs/04-usuarios-y-roles.md` si cambian roles o
    permisos; `docs/02-arquitectura.md` si cambian capas, modelo, rutas o flujos; un ADR en
    `docs/01-adr-stack.md` si cambia una decisión; `docs/03-plan-fases.md` y `odd/tasks/` al cerrar
    una fase; y `README.md`/este archivo si cambia el resumen o el estado. Un cambio de negocio con
    documentación desactualizada **no se reporta como terminado** (aunque el gate técnico esté en
    verde).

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

Ver [`docs/03-plan-fases.md`](docs/03-plan-fases.md). **F0–F4 cerradas**; pendiente: F5 calidad,
accesibilidad/cobertura y deploy (ADR-010).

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
