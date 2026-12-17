# F3.5 — Gestión por evento y métricas del organizador: diseño

> **Fecha:** 2026-12-17 · **Estado:** aprobado (A–D recomendadas, aceptadas) · **Rama:**
> `feat/f3.5-panel-metricas` desde `dev` (`05b046f`)

## 1. Intención

F3 dejó reservas funcionando y `/panel` con conteo confirmadas/cupo + CSV por fila, pero faltaba:
una página de gestión por evento, ver las reservas en la app, y métricas del organizador. Además se
aclara el copy de reserva («Reservar mi plaza» → «Reservar plaza», «Tu reserva está confirmada»).

## 2. Decisiones

- **Copy:** botón «Reservar plaza»; confirmación «Tu reserva está confirmada»; título del bloque
  «Reservá una plaza». El resto de mensajes de reserva no cambia.
- **Página `/panel/events/[id]`** (dueño o admin; otro organizador/inexistente → `notFound`):
  cabecera con título, fecha/hora, lugar, estado próximo/pasado, links «Volver al panel»,
  «Ver evento» y «Editar», botón «Eliminar» y «Exportar CSV». KPI del evento: confirmadas
  (`X / cupo` o «Sin límite»), total de reservas (`confirmadas + canceladas`), canceladas,
  disponibles, barra de ocupación accesible (`role="progressbar"`). Tabla de reservas: nombre,
  email, estado, fecha de reserva y check-in (`—` hasta F4). Estado vacío si no hay reservas.
- **`/panel` → tablero:** tarjetas KPI generales de los eventos gestionados (propios del organizer;
  todos del admin): Eventos (total, próximos/pasados), Reservas confirmadas (con total y
  canceladas), Canceladas, Ocupación media (`Σ confirmadas / Σ cupo` solo de eventos con cupo;
  «—» si no hay), y nota de eventos sin límite. Cada fila muestra `Confirmadas X / cupo`,
  `Y canceladas`, barra de ocupación, y acción **Gestionar** → `/panel/events/[id]` (se mantienen
  Ver, Editar, Exportar CSV, Eliminar).
- **Detalle público `/events/[slug]`:** si la sesión es el organizador dueño o un admin, link
  «Gestionar evento» → `/panel/events/[id]`.
- **Datos:** `getEventManagement(eventId)` (evento + métricas + filas de reservas con nombre por
  `leftJoin users` y check-in por `leftJoin checkIns`; orden por `createdAt` asc; dueño o admin;
  `null` si no existe o no es propio) y `getOrganizerDashboard()` (eventos gestionados + stats por
  evento + métricas agregadas; `events: []` y métricas en cero si no autorizado). Sin librerías de
  gráficos; barras CSS. El KPI de asistencia/check-in queda para F4 (la columna de la tabla se
  muestra con `—`).
- **Permisos:** ambos exigen `requirePermission('event:create')` (organizer/admin) y ownership para
  el detalle; sin permisos devuelven `null`/vacío como las demás lecturas del panel.

## 3. Archivos

- `lib/actions/booking.actions.ts` (+ tipos `EventManagement`, `OrganizerMetrics`,
  `OrganizerDashboard` y tests en `booking.actions.test.ts`).
- `components/panel/MetricCard.tsx` (tarjeta KPI reutilizable), `app/panel/events/[id]/page.tsx`.
- `app/panel/page.tsx` (tablero + filas con stats/ocupación/Gestionar), `app/events/[slug]/page.tsx`
  (link Gestionar para dueño/admin), `components/BookEvent.tsx` (copy).
- Docs: `docs/02-arquitectura.md` (ruta), `docs/03-plan-fases.md` (F3.5), `docs/04-usuarios-y-roles.md`,
  `AGENTS.md`, `README.md`, `odd/tasks/f3.5-panel-metricas.md`.
