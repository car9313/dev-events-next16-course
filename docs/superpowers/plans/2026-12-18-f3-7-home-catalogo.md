# F3.7 — Home curada, catálogo `/events` y paginación del panel: plan

> **Goal:** home = vitrina (buscador + 6 próximos + CTA), catálogo `/events` con filtros y
> paginación de 9, badges de disponibilidad, panel paginado de 10 con métricas SQL.
> **Spec:** `docs/superpowers/specs/2026-12-18-f3-7-home-catalogo-design.md`.
> **Gate:** `pnpm verify`. Docs/UI/mensajes en español; código en inglés. Sin dependencias nuevas.

## Global Constraints

- Server actions/consultas públicas no autorizan datos privados; las del panel usan
  `requirePermission('event:create')` + ownership (admin ve todo).
- SQL con parámetros (Drizzle `sql`/`gte`/`lt`/`instr`); nada de interpolar input en strings.
- Tests Node contra base en memoria; sin Testing Library/Playwright. No hay migraciones nuevas.

## Review Focus

- Home solo muestra próximos (6 máx.) y excluye pasados; `q` vacío en el buscador no filtra.
- Catálogo: `q` busca sin distinguir mayúsculas en título/descripción/lugar/venue y no interpreta
  `%`/`_`; `tag` exacto; `mode` case-insensitive; `view=past` ordena desc; página fuera de rango se
  limita a la última; `total`/`totalPages` correctos; facets ordenados.
- Badge: sin cupo → `null`; cupo lleno → «Cupo completo»; disponibilidad ≤3 o ≤10% → «Últimos
  lugares»; si no → `null`.
- Panel: `getOrganizerMetrics` coincide con los agregados calculados en JS (confirmadas,
  canceladas, próximos/pasados, ocupación media solo con cupo, sin límite aparte); página 1/2/3 con
  pageSize 2, página fuera de rango clampeada, stats solo de la página, eventos ajenos excluidos
  para organizer y visibles para admin; sin sesión/permiso devuelve vacío/ceros.
- UI: `/events` con filtros por URL, paginación con params preservados, estado vacío; Navbar
  «Eventos» → `/events`; home en español con buscador y «Ver todos los eventos».

---

### Task 1: Consultas (catálogo, home, panel) + disponibilidad

- [ ] Tests RED `lib/events/availability.test.ts` (sin cupo, lleno, umbrales 3 y 10%, holgado).
- [ ] Tests RED en `lib/actions/event.actions.test.ts`: `getUpcomingEvents` (solo futuros, orden y
      límite), `getEventsPage` (upcoming/past orden, pageSize/totalPages, clamp de página, `q`
      case-insensitive y con `%`/`_` literal, `tag`, `mode`, combinados, sin resultados → page 1,
      totalPages 1), `getEventCatalogFacets` (tags/modales distintos ordenados).
- [ ] Tests RED en `lib/actions/booking.actions.test.ts`: `getOrganizerMetrics` (agregados SQL,
      cupo null, admin vs organizer, vacío/sin permiso) y `getOrganizerEventsPage` (pageSize 2,
      páginas 1/2/3, clamp, stats por fila, exclusión de ajenos, admin ve todo, sin permiso vacío).
- [ ] Implementar `lib/events/availability.ts`, las tres consultas de eventos en
      `event.actions.ts` (con `gte/lt/sql/count` e índice/EXISTS de tags) y las dos de panel en
      `booking.actions.ts`.

### Task 2: Home curada, catálogo `/events` y badges

- [ ] `EventCard` con prop opcional `badge` (`Últimos lugares` / `Cupo completo`); `EventsGrid`
      presentacional (recibe `events` y `bookingCounts`, calcula badges con el helper).
- [ ] `app/page.tsx`: hero en español + formulario `GET /events` con `q` + `getUpcomingEvents({ limit: 6 })`
      + conteos de confirmadas + `EventsGrid` + `ExploreBtn` («Ver todos los eventos» → `/events`).
- [ ] `app/events/page.tsx` (`force-dynamic`): parse de `q/tag/mode/view/page`; `getEventsPage` +
      facets + conteos (solo upcoming); grilla con badges; formulario de filtros (búsqueda, tag,
      modalidad, Próximos/Pasados, aplicar/limpiar); paginación con `URLSearchParams` que preserva
      filtros y `aria-label`; estados vacíos con salida; `Navbar` «Eventos» → `/events`.

### Task 3: Panel paginado, docs y verificación

- [ ] `app/panel/page.tsx`: `searchParams` `page`; `getOrganizerMetrics()` + `getOrganizerEventsPage`;
      mismas tarjetas KPI; navegación «Anterior / Página X de Y / Siguiente» con `aria-label` y
      estado deshabilitado en extremos; conservar filas, badges, «Gestionar», etc.
- [ ] Docs: ADR-013, arquitectura (rutas y home), plan de fases (F3.7 + estado), usuarios/roles
      (visitante/catálogo, panel paginado), AGENTS/README, `odd/tasks/f3.7-home-catalogo.md`.
- [ ] `pnpm verify` exit 0 y verificación manual (`next start -p 3100` + curl): home con buscador y
      máx. 6 próximos (sin pasados), `/events?q=react`, `?tag=`, `?mode=`, `?view=past`, página
      fuera de rango clamp, panel con paginación si hay >10 eventos de prueba; limpiar datos
      temporales y conservar los del usuario.
