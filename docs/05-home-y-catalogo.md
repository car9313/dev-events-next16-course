# 05 — Home y catálogo: qué eventos se ven y cómo funcionan

> **Fecha:** 2026-12-18 · **Fase:** F3.7 (ADR-013) · **Fuentes de verdad:** `app/page.tsx`,
> `app/events/page.tsx`, `lib/actions/event.actions.ts` (`getUpcomingEvents`, `getEventsPage`,
> `getEventCatalogFacets`), `lib/events/availability.ts` y `lib/actions/booking.actions.ts`
> (`getConfirmedBookingCounts`).

Este documento explica, en lenguaje llano, **qué eventos aparecen en la home**, **qué muestra el
catálogo `/events`** y por qué. Toda la lógica vive en el servidor: las páginas son RSC dinámicas
(`export const dynamic = 'force-dynamic'`) y leen la base en cada petición, así que un evento nuevo
aparece al recargar sin redeploy.

---

## 1. La regla de oro: «próximo» vs. «pasado»

Un evento es **próximo** si su hora de **inicio** (`events.starts_at`) es mayor o igual a «ahora»; es
**pasado** si ya empezó. El corte se hace contra el timestamp guardado (epoch en ms), que el proyecto
trata como **hora de pared en UTC** (ADR-008).

- No importa `ends_at`: un evento que ya empezó, aunque esté en curso, cuenta como **pasado** (no se
  puede reservar). El detalle público le muestra «Este evento ya pasó.» y el servidor rechaza
  reservas/cancelaciones con `EVENT_PAST` / `CANCEL_NOT_ALLOWED`.
- No hay estados de borrador ni publicación: todo evento en la base es visible en el catálogo
  (aunque no en la home si es pasado).

---

## 2. Home (`/`) — vitrina

**Objetivo:** mostrar lo importante en poco espacio: un buscador y los eventos que vienen pronto.

### Qué muestra

1. Hero en español (título y subtítulo).
2. **Buscador**: formulario `GET /events` con campo `q`. Al enviar lleva a
   `/events?q=…` (no filtra en la home misma).
3. **«Próximos eventos»**: como máximo **6 tarjetas**, resultado de
   `getUpcomingEvents({ limit: 6 })`:
   - solo `starts_at >= ahora`;
   - ordenadas por `starts_at` ascendente (la más cercana primero; desempate por `id`);
   - sin paginación, sin personalización y sin filtros propios.
4. **«Ver todos los eventos»** (`ExploreBtn`) → `/events`.
5. Si no hay próximos: «Todavía no hay eventos próximos. Volvé pronto.».
6. **Nunca muestra pasados** (aunque existan y sean tuyos).

### Badges de disponibilidad en las tarjetas

Para cada evento de la página, la home pide `getConfirmedBookingCounts(ids)` (solo reservas
`confirmed`; las `cancelled` no cuentan) y aplica `getAvailabilityBadge(confirmadas, cupo)`:

| Cupo (`events.capacity`) | Disponibles (`cupo − confirmadas`) | Badge |
| --- | --- | --- |
| `null` (sin límite) | — | ninguno |
| definido | `0` | **Cupo completo** (rojo) |
| definido | `≤ 3` **o** `≤ 10%` del cupo (`≤ ceil(cupo × 0.1)`) | **Últimos lugares** (cian) |
| definido | cualquier otro | ninguno |

### Ejemplo con los datos locales al 2026-12-18

En la base local hay **7 eventos próximos** y **1 pasado**. La home muestra los **6 primeros** por
fecha de inicio:

| Orden | Evento | Inicio (UTC) | Cupo |
| --- | --- | --- | --- |
| 1 | Prueba1 (tu evento) | 2027-01-18 10:32 | 26 |
| 2 | React Conf 2026 | 2027-03-15 09:00 | 400 |
| 3 | Next.js Summit | 2027-04-22 10:00 | 250 |
| 4 | JavaScript World Conference | 2027-05-08 08:30 | 800 |
| 5 | AI Innovation Hackathon | 2027-06-14 18:00 | 120 |
| 6 | Web3 Developer Meetup | 2027-07-20 18:00 | sin límite |

Quedan fuera de la home:

- **Full Stack Conference** (2027-08-12): es el 7.º próximo, el límite de 6 lo deja para `/events`.
- **Evento de Prueba** (2026-12-17): ya pasó; está en `/events?view=past`.

> Es una foto de los datos actuales; la regla es dinámica (si creás un evento futuro más cercano,
> entra en la home y desplaza al 6.º).

---

## 3. Catálogo `/events` — todo, filtrable y paginado

**Objetivo:** explorar el catálogo completo sin cargar todo de golpe.

### Parámetros de la URL

| Parámetro | Valores | Defecto | Qué hace |
| --- | --- | --- | --- |
| `q` | texto | `''` | Busca el texto en **título, descripción, `location` y `venue`** con `instr(lower(columna), term)`; sin distinguir mayúsculas (ASCII) y **sin comodines**: `%` y `_` se buscan literales. Se hace `trim`; vacío no filtra. |
| `tag` | tag exacto (p. ej. `react`) | `''` | `EXISTS` en `event_tags` para ese evento y `tag = ?` (**sensible a mayúsculas**; los tags del seed son minúsculas). |
| `mode` | modalidad (p. ej. `Presencial`) | `''` | Compara `lower(events.mode) = lower(?)`: igualdad **sin distinguir mayúsculas**. No es búsqueda parcial. |
| `view` | `upcoming` (o ausente) / `past` | `upcoming` | `upcoming`: `starts_at >= ahora`, orden **ascendente**. `past`: `starts_at < ahora`, orden **descendente**. Cualquier otro valor se trata como `upcoming`. |
| `page` | entero ≥ 1 | `1` | Página de 9 eventos. Si no es número, es ≤ 0 o supera el total, se **limita** a la última página válida (nunca da 404). |

Todos los filtros se combinan con **AND**. La página completa los aplica, filtra y ordena en SQL con
`LIMIT 9 OFFSET (page−1)×9`; el total sale de un `COUNT(*)` con las mismas condiciones.

### Cálculo de páginas

- `pageSize = 9` (fijo en `app/events/page.tsx`).
- `totalPages = max(1, ceil(total / 9))`; si no hay resultados: `page = 1`, `total = 0`,
  `totalPages = 1` y no se dibuja la paginación.
- `page` devuelta = `min(max(page pedida, 1), totalPages)`.
- La paginación (Anterior / `Página X de Y` / Siguiente) solo aparece si `totalPages > 1` y conserva
  `q`, `tag`, `mode` y `view=past` en los links; `page=1` se omite de la URL.
- El formulario de filtros no manda `page`, así que **aplicar filtros vuelve siempre a la página 1**.

### Facets de los selects

`getEventCatalogFacets()` devuelve:

- `tags`: todos los tags distintos de `event_tags`, ordenados alfabéticamente;
- `modes`: todas las modalidades distintas de `events`, ordenadas.

Los selects muestran «Todos»/«Todas» + esas opciones. Se calculan sobre toda la base (no dependen de
`view`): puede pasar que un tag solo exista en eventos pasados y al elegirlo con Próximos quede la
lista vacía (es esperable).

### Badges en el catálogo

- En **Próximos** se muestran los mismos badges de la home (confirmadas vs. cupo).
- En **Pasados** no se muestran badges (no tiene sentido de disponibilidad) ni se consultan conteos.

### Estados vacíos

| Situación | Mensaje |
| --- | --- |
| Hay algún filtro activo (`q`, `tag`, `mode` o `view=past`) y 0 resultados | «No encontramos eventos con esos filtros.» + botón **Limpiar filtros** |
| Sin filtros, `view=past`, 0 resultados | «Todavía no hay eventos pasados.» |
| Sin filtros, `view=upcoming`, 0 resultados | «Todavía no hay eventos próximos. Volvé pronto.» |

«Limpiar filtros» es un link a `/events` (sin parámetros).

### Ejemplos con los datos locales

| URL | Qué muestra hoy |
| --- | --- |
| `/events` | Los 7 próximos (1 página; entra Full Stack Conference) con badges según cupo |
| `/events?q=react` | React Conf 2026 (1 evento) |
| `/events?tag=react` | React Conf 2026 y Next.js Summit (ambos tienen el tag `react`) |
| `/events?mode=Presencial` | Todos los eventos con modalidad «Presencial» (excluye «Híbrido») |
| `/events?view=past` | Evento de Prueba (2026-12-17), orden descendente |
| `/events?view=past&q=prueba` | Evento de Prueba (coincide título) |
| `/events?page=99` | Se limita a la última página disponible (mismo resultado que `?page=1` si hay una sola) |
| `/events?q=noexiste` | Estado vacío con «Limpiar filtros» |

---

## 4. Flujo de navegación

```
Home (/)
 ├─ buscador (q) ───────────────▶ /events?q=…
 ├─ tarjetas (6 próximos) ──────▶ /events/<slug>  (detalle)
 └─ «Ver todos los eventos» ────▶ /events
                                  ├─ filtros q / tag / mode / Próximos-Pasados
                                  ├─ tarjetas ─▶ /events/<slug>
                                  └─ paginación (9 por página, conserva filtros)
Navbar: «Eventos» ───────────────▶ /events
```

La tarjeta del catálogo (y de la home) enlaza al detalle público `/events/<slug>`. El detalle de un
evento próximo permite reservar si la sesión es de rol `attendee`; si es pasado muestra «Este evento
ya pasó.».

---

## 5. Comparación rápida: home vs. catálogo

| | Home `/` | `/events` (Próximos) | `/events?view=past` (Pasados) |
| --- | --- | --- | --- |
| Eventos incluidos | solo `starts_at >= ahora` | solo `starts_at >= ahora` | solo `starts_at < ahora` |
| Cantidad | máx. **6** (los más cercanos) | 9 por página (paginado) | 9 por página (paginado) |
| Orden | inicio asc | inicio asc | inicio desc |
| Filtros | solo buscador que deriva a `/events` | `q`, `tag`, `mode` | `q`, `tag`, `mode` |
| Paginación | no | sí | sí |
| Badges de cupo | sí | sí | no |
| ¿Puede reservarse? | sí (entra al detalle) | sí | no (evento pasado) |

---

## 6. Detalles finos y bordes

- **Sin caché**: `app/page.tsx` y `app/events/page.tsx` tienen `dynamic = 'force-dynamic'`; siempre
  leen la base. No hay `unstable_cache` ni revalidación por tiempo.
- **Búsqueda ASCII**: `lower()` de SQLite solo baja mayúsculas ASCII; tildes/ñ no se normalizan en
  `q` (para tags/modos se compara tal cual con `lower`). Para búsqueda avanzada se podría migrar a
  FTS5, fuera de alcance.
- **`tag` exacto**: si en un evento se cargó el tag `React` (con mayúscula), el filtro `react` no lo
  encuentra; los selects ofrecen el valor exacto guardado.
- **`mode` exacto, case-insensitive**: `Presencial` y `presencial` matchean; `Pres` no.
- **Cupo `0` o negativo** (no permitido por el formulario): el badge no se muestra (`capacity <= 0 →
  null`). `capacity null` = sin límite, sin badge.
- **Canceladas**: no descuentan cupo ni cuentan para el badge (solo `confirmed`).
- **Página fuera de rango**: se clampa y la UI muestra esa página (los links usan `result.page`).
- **Parámetros repetidos** (`?q=a&q=b`): se toma solo el primero (si es array, se ignora → vacío).
- **Nuevos filtros**: para sumar, por ejemplo, ciudad o rango de fechas, se agrega el parámetro en
  `app/events/page.tsx`, su condición en `buildCatalogWhere` (`lib/actions/event.actions.ts`) y su
  control en el formulario; la paginación ya conserva solo los params que `buildPageUrl` copia.

---

## 7. Dónde está en el código

| Archivo / función | Responsabilidad |
| --- | --- |
| `app/page.tsx` | Home: hero, buscador, `getUpcomingEvents({ limit: 6 })`, conteos y `EventsGrid` |
| `lib/actions/event.actions.ts` → `getUpcomingEvents` | Futuros (`gte(startsAt, ahora)`), asc, límite sanado 1–50 (defecto 6) |
| `app/events/page.tsx` | Catálogo: parsea `q/tag/mode/view/page`, formula GET, filtros, estados vacíos y paginación; fija `pageSize = 9` |
| `lib/actions/event.actions.ts` → `getEventsPage` | WHERE combinado, `COUNT`, clamp de página, `ORDER BY` + `LIMIT/OFFSET`, `attachDetails` |
| `lib/actions/event.actions.ts` → `buildCatalogWhere` | Condiciones SQL: rango por `startsAt`, `instr(lower(...))`, `EXISTS event_tags`, `lower(mode)` |
| `lib/actions/event.actions.ts` → `getEventCatalogFacets` | Tags y modos distintos ordenados para los selects |
| `lib/actions/booking.actions.ts` → `getConfirmedBookingCounts` | Confirmadas por evento para los badges |
| `lib/events/availability.ts` → `getAvailabilityBadge` | Regla pura de «Cupo completo» / «Últimos lugares» |
| `components/EventsGrid.tsx` + `components/EventCard.tsx` | Grilla presentacional y tarjeta con badge opcional |
| `components/Navbar.tsx`, `components/ExploreBtn.tsx` | Enlaces a `/events` |
| `lib/db/schema.ts` | `events_starts_at_idx`, `event_tags` PK `(event_id, tag)` (soporte de filtros/orden) |
| `docs/03-plan-fases.md` §6.3 · `docs/01-adr-stack.md` ADR-013 | Decisión y bitácora de F3.7 |

---

## 8. Cómo probarlo rápido

```bash
# con pnpm dev o next start en marcha
open http://localhost:3000/
open "http://localhost:3000/events?q=react"
open "http://localhost:3000/events?tag=react"
open "http://localhost:3000/events?view=past"
open "http://localhost:3000/events?page=99"
```

Los tests automáticos viven en `lib/actions/event.actions.test.ts` (sección F3.7),
`lib/actions/booking.actions.test.ts` (`getOrganizerMetrics` / `getOrganizerEventsPage`) y
`lib/events/availability.test.ts`.
