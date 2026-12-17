# F3.5 — Gestión por evento y métricas del organizador: plan

> **Goal:** página `/panel/events/[id]` con reservas y KPI por evento, tablero de métricas en
> `/panel`, link «Gestionar evento» para dueño/admin y copy de reserva más claro.
> **Spec:** `docs/superpowers/specs/2026-12-17-f3-5-panel-metricas-design.md`.
> **Gate:** `pnpm verify`. Docs/UI/mensajes en español; código en inglés. Sin dependencias nuevas.

## Global Constraints

- Server actions autorizan con `requirePermission`; ownership siempre en el servidor. Sin sesión o
  sin permiso: lecturas devuelven `null`/vacío (como el resto del panel).
- Sin librerías de gráficos: tarjetas + barras CSS; barra con `role="progressbar"` y `aria-valuenow`.
- Tests Node contra base en memoria; sin Testing Library/Playwright. No tocar migraciones.

## Review Focus

- `getEventManagement`: evento con 2 confirmadas + 1 cancelada y cupo 3 → `confirmed=2`,
  `cancelled=1`, `totalBookings=3`, `available=1`, `occupancyPercent=67`; cupo `null` →
  `available=null`, `occupancyPercent=null`; filas ordenadas por `createdAt` con nombre/email/estado/
  check-in; otro organizador/attendee/sin sesión/inexistente → `null`.
- `getOrganizerDashboard`: solo eventos propios para organizer, todos para admin; próximos/pasados
  por `startsAt` vs ahora; `occupancyPercent` sobre solo eventos con cupo (Σ confirmadas limitadas /
  Σ cupo); eventos sin límite aparte; assistente/sin sesión → eventos `[]` y métricas en cero.
- Ciclo de stats: confirmadas/canceladas no se mezclan; un evento sin reservas da `0`.
- UI: `/panel` muestra KPIs, `Confirmadas / cupo`, `canceladas`, barra y «Gestionar»; el id de
  evento ajeno en `/panel/events/[id]` da «Evento no encontrado»; el público solo ve «Gestionar
  evento» si es dueño/admin; copy «Reservar plaza»/«Tu reserva está confirmada».

---

### Task 1: Lecturas de métricas y detalle por evento

- [ ] Tests RED en `lib/actions/booking.actions.test.ts` para `getEventManagement` (métricas,
      cupo null, filas de reservas con nombre y check-in, ownership/admin/attendee/inexistente) y
      `getOrganizerDashboard` (propios vs admin, próximos/pasados, ocupación media solo con cupo,
      eventos sin límite, vacío sin permiso).
- [ ] Implementar los tipos y las dos funciones en `lib/actions/booking.actions.ts` con
      `requirePermission('event:create')`, `leftJoin users/checkIns`, agregación por SQL o en memoria
      y `isEventPast` para próximos/pasados.

### Task 2: UI de gestión, tablero, link y copy

- [ ] `components/panel/MetricCard.tsx` (tarjeta KPI con label, valor y ayuda).
- [ ] `app/panel/events/[id]/page.tsx`: guard `requireRole(['organizer','admin'])`, `notFound()` si
      `getEventManagement` devuelve `null`; cabecera (estado próximo/pasado), links Volver/Ver/Editar,
      `DeleteEventButton` y Exportar CSV; tarjetas KPI (Confirmadas, Total, Canceladas, Disponibles),
      barra de ocupación; tabla de reservas (nombre, email, estado, fecha, check-in `—`) con estado
      vacío.
- [ ] `app/panel/page.tsx`: usar `getOrganizerDashboard()`; tarjetas KPI generales; cada fila con
      `Confirmadas X / cupo`, `Y canceladas`, barra de ocupación y link «Gestionar» →
      `/panel/events/[id]`; conservar Ver/Editar/Exportar CSV/Eliminar.
- [ ] `app/events/[slug]/page.tsx`: link «Gestionar evento» si `can(user.role,'event:manage:any')` o
      (`can(user.role,'event:update')` y `event.organizerId === user.id`).
- [ ] `components/BookEvent.tsx`: «Reservar plaza» y «Tu reserva está confirmada»; `app/events/[slug]`
      heading «Reservá una plaza».

### Task 3: Docs, gate y verificación manual

- [ ] Docs: `docs/02-arquitectura.md` (ruta nueva), `docs/03-plan-fases.md` (F3.5 completada),
      `docs/04-usuarios-y-roles.md` (gestión/métricas y copy), `AGENTS.md`, `README.md`,
      `odd/tasks/f3.5-panel-metricas.md`; `pnpm verify` exit 0.
- [ ] Manual con build (`next start -p 3100` + curl): `/panel` con KPIs y «Gestionar»; página de
      evento con reservas/KPIs; id ajeno → «Evento no encontrado»; detalle público con link Gestionar
      solo para dueño/admin; copy nuevo. Datos temporales limpiados.
