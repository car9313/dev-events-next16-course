# F2 — Panel del organizador: diseño

> **Fecha:** 2026-12-17 · **Estado:** aprobado (todas las recomendaciones aceptadas) · **Implementa:**
> `docs/03-plan-fases.md` §5 · **Rama:** `feat/f2-panel` desde `dev`

## 1. Intención y por qué

Hoy un organizador solo puede publicar llamando a `createEventFromForm` desde código; no tiene
pantalla para ver sus eventos, editarlos ni borrarlos, y la subida a ImageKit no valida nada (un `.exe`
renombrado a `.png` consume una subida). F2 cierra ese circuito: el organizador publica y gestiona sus
propios eventos desde `/panel`, con el servidor validando todo y una UI en español coherente con F1.
Los demás no pueden ver ni tocar eventos ajenos.

## 2. Objetivos

- Listado `/panel` con los eventos gestionados (organizador: propios; admin: todos).
- Alta (`/panel/events/new`), edición (`/panel/events/[id]/edit`) y borrado (con confirmación) de
  eventos propios, con formulario multipart.
- Validación de imagen **antes** de subir: JPEG, PNG o WebP, máximo 5 MB, firma de bytes (magic bytes)
  coincidente con el tipo declarado; un `.exe` renombrado a `.png` se rechaza sin consumir storage.
- Almacén de imágenes: ImageKit si están las credenciales; si faltan, fallback local de desarrollo en
  `public/uploads/` (git-ignored); en producción sin credenciales falla con error de dominio.
- Errores de dominio en español por campo (`fieldErrors`) y resumen enfocable, con `aria-invalid` y
  `aria-describedby`; imagen inválida, campos faltantes, slug duplicado y sin permiso.
- `loading.tsx`, `error.tsx` y `not-found.tsx` en las rutas del panel.

## 3. No-objetivos

- Borradores / estado de publicación: el schema no tiene `status` y el producto nunca lo pidió. Se
  ajusta el criterio del plan a «ningún organizador puede ver ni tocar eventos de otro». (Si se
  necesitan borradores, va con migración `status draft/published`, filtros en home/detalle/API y botón
  publicar.)
- Subida múltiple, recorte/optimización de imágenes, borrado de imágenes viejas en ImageKit.
- Editor WYSIWYG, gestión de usuarios/roles por admin, reservas (F3), check-in (F4).
- Testing Library / Playwright (ADR-009): tests de servidor en Node + verificación manual.

## 4. Decisiones

- **Permisos:** `requireRole(['organizer','admin'])`. Editar/borrar/ver en panel: dueño del evento o
  `admin`; otro organizador recibe 403; `attendee` 403; sin sesión 401. La lista del panel muestra los
  propios (organizador) o todos (admin).
- **Borrado:** hard delete con confirmación (diálogo nativo `<dialog>`, nombre concreto de la acción,
  Cancelar/Eliminar, `AlertTriangle`); el schema ya tiene cascada a tags/agenda y futuras reservas.
- **Slug:** creación sin slug → derivado del título con desempate automático (como hoy); slug explícito
  → normalizado, si es inválido o ya existe se informa `fieldErrors.slug`. Edición: vacío conserva el
  actual; si cambia, se normaliza y se valida único excluyendo el propio evento.
- **Campos:** título*, descripción*, overview, fecha*, hora, hora de fin, venue, location, mode,
  audience, capacity (vacío = sin límite), tags (separados por coma), agenda (una línea por ítem),
  imagen* (en alta; opcional en edición para reemplazar), slug opcional. El organizador nunca sale del
  formulario (`organizerId`/`organizer` se siguen rechazando con 400).
- **Fechas:** hora de pared en UTC (ADR-008). Helpers de `lib/datetime.ts` formatean valores de
  `<input type="date">` / `<input type="time">` en UTC para prellenar la edición.
- **Almacén:** `lib/image-storage.ts` con `storeImage(file, extension)`; elige ImageKit si están las
  tres `IMAGEKIT_*`, si no, fallback local solo fuera de producción (`public/uploads/<uuid>.<ext>`).
  `validateImageFile` (`lib/image-validation.ts`) es puro y se ejecuta antes de llamar al almacén.
- **UI:** se mantienen los tokens de F1 (oscuro, cian, Schibsted Grotesk + Martian Mono, tarjetas de
  vidrio, `focus-visible`), los componentes de formulario accesibles (`ErrorSummary`, estilos de auth,
  spinner, `aria-busy`) y los patrones de `dashboard-react` (ADR-004: cabecera con título/acción, estado
  vacío con CTA, confirmación de borrado con nombre concreto) adaptados a Next/Tailwind.
- **Navbar:** el enlace de organizador/admin pasa a «Panel» → `/panel`; el alta vive en el botón
  «Nuevo evento» del panel.

## 5. Archivos

- `lib/image-validation.ts`, `lib/image-storage.ts` + tests.
- `lib/datetime.ts` (+ helpers de input) + tests.
- `lib/actions/event.actions.ts`: validación compartida, `createEventFromForm` con imagen y campos en
  español, `updateEventFromForm`, `deleteEvent`, `getManagedEvents`, `getManagedEventById`,
  `createEventAction`/`updateEventAction`/`deleteEventAction` para `useActionState`.
- `components/forms/ErrorSummary.tsx`, `components/forms/field-styles.ts` (mover estilos compartidos),
  `components/panel/EventForm.tsx`, `components/panel/DeleteEventButton.tsx`.
- `app/panel/layout.tsx`, `page.tsx`, `loading.tsx`, `error.tsx`, `not-found.tsx`,
  `events/new/page.tsx`, `events/[id]/edit/page.tsx`; `components/Navbar.tsx`; `.gitignore`.

## 6. Riesgos / a verificar

- `File` + `slice(0,12).arrayBuffer()` en Node 22 (tests) y en el runtime de Next.
- Reemplazo de tags/agenda en edición sin transacción: se borra y reinserta; si falla a mitad queda
  parcial (mismo criterio que el create de F0, se puede endurecer en F5).
- Subida local de desarrollo usa `process.cwd() + public/uploads`; no corre en producción (falla con
  error claro si faltan credenciales).
- `next build` convive con un `next dev` del usuario: verificar el gate.
