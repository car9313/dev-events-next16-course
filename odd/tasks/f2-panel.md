# Feature: F2 — Panel del organizador

**Estado:** completada · **Inicio:** 2026-12-17 · **Cierre:** 2026-12-17 · **Plan:** `docs/03-plan-fases.md` §5
**Diseño:** `docs/superpowers/specs/2026-12-17-f2-panel-design.md`
**Plan paso a paso:** `docs/superpowers/plans/2026-12-17-f2-panel.md`

## Decisiones aprobadas por el usuario (2026-12-17)

- **Q1** Sin borradores: el criterio se ajusta a «ningún organizador puede ver ni tocar eventos de otro».
- **Q2** Imagen: JPEG/PNG/WebP, máximo 5 MB, firma de bytes coincidente con el MIME declarado.
- **Q3** Almacén: ImageKit si están las credenciales; fallback local de desarrollo en `public/uploads/`;
  en producción sin credenciales falla con error claro.
- **Q4** Permisos: dueño o `admin`; otro organizador/attendee 403; sin sesión 401. Lista del panel:
  propios (organizador) o todos (admin).
- **Q5** Borrado: hard delete con confirmación en diálogo.
- **Q6** Slug: derivado del título con desempate si no se escribe; explícito se valida único; en edición
  vacío conserva el actual y uno nuevo se valida único excluyendo el propio evento.
- **Q7** Campos: título*, descripción*, overview, fecha*, hora, hora de fin, venue, location, mode,
  audience, capacity, tags (coma), agenda (una línea por ítem), imagen* (alta)/opcional (edición), slug.
- **Q8** Solo tests de servidor en Node + verificación manual; sin Testing Library/Playwright.
- **Referencia UI:** `dashboard-react` (ADR-004): cabecera con acción, estado vacío con CTA,
  confirmación de borrado con nombre concreto; adaptado a tokens Next/Tailwind propios.

## Tasks

| ID | Tarea | Commit |
| --- | --- | --- |
| T1 | `lib/image-validation.ts` (magic bytes, 5 MB, JPEG/PNG/WebP), `lib/image-storage.ts` (ImageKit o fallback local dev), helpers UTC de `lib/datetime.ts`, `.gitignore` para `public/uploads/` | `cb767e0` |
| T2 | Acciones de panel en `lib/actions/event.actions.ts`: validación compartida con `fieldErrors` en español, `updateEventFromForm`, `deleteEvent`, `getManagedEvents`, `getManagedEventById`, wrappers `createEventAction`/`updateEventAction`/`deleteEventAction`; 41 tests de acciones | `fb9ae86` |
| T3 | UI: `components/forms/{ErrorSummary,field-styles}`, `EventForm`, `DeleteEventButton`, rutas `/panel` (lista, nueva/edición, loading/error/not-found), Navbar «Panel» | `21d1f12` |
| T4 | Docs (`plan-fases`, `AGENTS`, `README`), gate `pnpm verify` y verificación manual | cierre |

## Log

- **(2026-12-17, agente)** Arranque: rama `feat/f2-panel` desde `dev` (`d619917`). Diseño y plan
  escritos; Task 1 con TDD (validación de imagen, almacén, helpers UTC).
- **(2026-12-17, agente)** Task 2: refactor de `createEventFromForm` con validación compartida,
  `fieldErrors` en español, slug explícito único, imagen validada antes de `storeImage`; tests de
  ownership/roles/slug/borrado/listado. `pnpm test` → 10 archivos / 101 tests. Ruling: los mensajes de
  error de las acciones pasaron de inglés a español (regla de idioma) y se actualizaron las
  expectativas de los tests existentes.
- **(2026-12-17, agente)** Task 3: UI del panel con `EventForm` (crear/editar, errores por campo,
  spinner, `aria-busy`), `DeleteEventButton` con `<dialog>` nativo, `ErrorSummary` genérico
  compartido con auth, `/panel` con estado vacío y lista, `loading/error/not-found`. Patrones
  tomados de `dashboard-react` (ADR-004): cabecera con acción, vacío con CTA, confirmación con nombre
  concreto. `pnpm typecheck`, `lint` y `build` en verde.
- **(2026-12-17, agente)** Verificación manual con el `next dev` local (curl): `/panel` y
  `/panel/events/new` sin cookie → 307 a `/login?next=…`; con sesión de organizador `/panel` lista los
  6 eventos del seed con Editar/Eliminar; `/panel/events/new` renderiza el formulario e imagen
  (JPG/PNG/WebP); `/panel/events/evt_react_conf/edit` prellena `react-conf-2026` e «Imagen actual»;
  `/panel/events/no-existe-xyz/edit` muestra «Evento no encontrado»; Navbar muestra «Panel». Sesiones
  de prueba borradas y base devuelta a los 6 eventos del seed.
