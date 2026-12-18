# F3.7 — Home curada, catálogo `/events` y paginación del panel: diseño

> **Fecha:** 2026-12-18 · **Estado:** aprobado por el usuario («si me parece bien») · **Rama:**
> `feat/f3.7-home-catalogo` desde `dev` (`4548289`, tras fusionar PR #11)

## 1. Intención

La home mostraba **todos** los eventos (incluidos los pasados y los no reservables) y no existía
catálogo: el botón «Explorar eventos» apuntaba al ancla `/#events`. F3.7 convierte la home en una
**vitrina**: buscador + hasta **6 próximos** + «Ver todos los eventos» → nuevo catálogo `/events`
con búsqueda y filtros (q, tag, modalidad, Próximos/Pasados) y paginación de 9. El panel del
organizador se pagina de a 10 con métricas globales calculadas en SQL, y se muestran avisos de
disponibilidad («Últimos lugares» / «Cupo completo») según reservas confirmadas.

## 2. Decisiones (preguntas respondidas)

- **Home**: no lista pasados ni el catálogo completo. Hero en español + buscador (`GET /events?q=`)
  + sección «Próximos eventos» (máx. 6, `startsAt >= ahora`, orden ascendente) + CTA «Ver todos los
  eventos» (`/events`). Estado vacío explícito.
- **Catálogo `/events`**: búsqueda `q` (título/descripción/ubicación/lugar, sin distinguir
  mayúsculas y sin comodines), filtro `tag` (exacto), `mode` (sin distinguir mayúsculas), `view`
  `upcoming` (defecto) | `past`; paginación `page` de 9; próximos orden asc y pasados desc. Página
  fuera de rango se limita a la última. Facets: tags y modos distintos de la base.
- **Urgencia**: `getAvailabilityBadge(confirmadas, cupo)` → `Cupo completo` si no quedan lugares;
  `Últimos lugares` si quedan ≤3 o ≤10% del cupo; `null` sin cupo o con disponibilidad holgada. Se
  muestra en las tarjetas de próximos (home y catálogo); en pasados no.
- **Panel**: paginación de 10 (`/panel?page=N`); `getOrganizerMetrics()` calcula KPIs globales en
  SQL (`SUM(CASE WHEN …)`, `JOIN bookings/events`) sin cargar todas las filas;
  `getOrganizerEventsPage({ page, pageSize })` trae la página con stats por evento (excluye ajenos
  para organizer; admin ve todos). Se mantiene `getOrganizerDashboard()` por compatibilidad/tests.
- **Badges**: `components/EventCard` gana prop opcional `badge`; `EventCard` sigue siendo presentacional.
- **No** se hace personalización ni «destacados» manuales (requieren historial/columna featured); no
  hay scroll infinito; sin dependencias nuevas.
- **Idioma**: se traduce el copy de la home y de las superficies nuevas (regla de idioma del repo).

## 3. Archivos

- `lib/events/availability.ts` (+ test).
- `lib/actions/event.actions.ts`: `getUpcomingEvents`, `getEventsPage`, `getEventCatalogFacets` (+ tests).
- `lib/actions/booking.actions.ts`: `getOrganizerMetrics`, `getOrganizerEventsPage` (+ tests).
- `components/EventCard.tsx` (badge), `components/EventsGrid.tsx` (presentacional, recibe eventos y
  conteos), `components/Navbar.tsx` (Eventos → `/events`), `components/ExploreBtn.tsx` (CTA a `/events`).
- `app/page.tsx` (home curada), `app/events/page.tsx` (nuevo catálogo), `app/panel/page.tsx`
  (paginación y métricas SQL), `app/panel/events/[id]/page.tsx` (si aplica copy).
- Docs: ADR-013, arquitectura, plan de fases (F3.7), `docs/04-usuarios-y-roles.md`, AGENTS/README,
  `odd/tasks/f3.7-home-catalogo.md`.
