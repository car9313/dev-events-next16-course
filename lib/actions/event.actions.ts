'use server';

import { and, asc, count, desc, eq, gte, inArray, lt, ne, sql, type SQL } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import { requirePermission, requireRole } from '../auth/guards';
import { can } from '../auth/permissions';
import { db } from '../db/client';
import {
  bookings,
  eventAgenda,
  eventTags,
  events,
  users,
  type Event,
  type NewEvent,
} from '../db/schema';
import { storeImage } from '../image-storage';
import { validateImageFile } from '../image-validation';
import { randomSlug, slugify, slugifyWithSuffix } from '../slug';

/** Evento con sus relaciones ya resueltas: es la forma que consume la UI. */
export type EventWithDetails = Event & { tags: string[]; agenda: string[] };

/** Lo que necesita la página de detalle: el nombre del organizador, no su id. */
export type EventDetail = EventWithDetails & { organizerName: string | null };

export type EventField =
  | 'title'
  | 'description'
  | 'overview'
  | 'date'
  | 'time'
  | 'endTime'
  | 'venue'
  | 'location'
  | 'mode'
  | 'audience'
  | 'capacity'
  | 'tags'
  | 'agenda'
  | 'image'
  | 'slug';

export type EventFieldErrors = Partial<Record<EventField, string>>;

export type EventMutationFailure = {
  ok: false;
  status: number;
  code?: string;
  message: string;
  fieldErrors?: EventFieldErrors;
};

export type EventMutationResult = { ok: true; event: EventWithDetails } | EventMutationFailure;

/** Estado que consumen los formularios del panel con `useActionState`. */
export type EventFormState = {
  ok: boolean;
  message?: string;
  fieldErrors?: EventFieldErrors;
};

export type DeleteEventResult = { ok: true } | EventMutationFailure;

/** Alias de compatibilidad con el contrato de F0/F1. */
export type CreateEventResult = EventMutationResult;

async function attachDetails(rows: Event[]): Promise<EventWithDetails[]> {
  if (rows.length === 0) return [];

  const ids = rows.map((row) => row.id);

  const [tagRows, agendaRows] = await Promise.all([
    db.select().from(eventTags).where(inArray(eventTags.eventId, ids)),
    db
      .select()
      .from(eventAgenda)
      .where(inArray(eventAgenda.eventId, ids))
      .orderBy(asc(eventAgenda.position)),
  ]);

  const tagsByEvent = new Map<string, string[]>();
  for (const row of tagRows) {
    const list = tagsByEvent.get(row.eventId) ?? [];
    list.push(row.tag);
    tagsByEvent.set(row.eventId, list);
  }

  const agendaByEvent = new Map<string, string[]>();
  for (const row of agendaRows) {
    const list = agendaByEvent.get(row.eventId) ?? [];
    list.push(row.item);
    agendaByEvent.set(row.eventId, list);
  }

  return rows.map((row) => ({
    ...row,
    tags: tagsByEvent.get(row.id) ?? [],
    agenda: agendaByEvent.get(row.id) ?? [],
  }));
}

/**
 * Próximos eventos, ordenados por fecha de inicio ascendente (docs/00-producto.md, HU-1).
 * El índice `events_starts_at_idx` existe justamente para esto.
 */
export const getAllEvents = async (): Promise<EventWithDetails[]> => {
  const rows = await db.select().from(events).orderBy(asc(events.startsAt));
  return attachDetails(rows);
};

/** Los más recientes primero: lo que espera el consumidor externo de la API. */
export const getAllEventsForApi = async (): Promise<EventWithDetails[]> => {
  const rows = await db.select().from(events).orderBy(desc(events.createdAt));
  return attachDetails(rows);
};

export const getEventBySlug = async (slug: string): Promise<EventWithDetails | null> => {
  const normalized = slugifyLookup(slug);
  if (!normalized) return null;

  const [row] = await db.select().from(events).where(eq(events.slug, normalized)).limit(1);
  if (!row) return null;

  const [withDetails] = await attachDetails([row]);
  return withDetails ?? null;
};

/**
 * Detalle de evento con el nombre del organizador resuelto contra `users`.
 * Se mantiene separado de `getEventBySlug` para no cambiar el payload de la API.
 */
export const getEventDetailBySlug = async (slug: string): Promise<EventDetail | null> => {
  const event = await getEventBySlug(slug);
  if (!event) return null;

  const [organizer] = await db
    .select({ name: users.name })
    .from(users)
    .where(eq(users.id, event.organizerId))
    .limit(1);

  return { ...event, organizerName: organizer?.name ?? null };
};

/** Eventos que comparten al menos un tag. Decorativo: si falla, la página sigue viva. */
export const getSimilarEventsBySlug = async (slug: string): Promise<Event[]> => {
  try {
    const normalized = slugifyLookup(slug);
    if (!normalized) return [];

    const [current] = await db
      .select({ id: events.id })
      .from(events)
      .where(eq(events.slug, normalized))
      .limit(1);
    if (!current) return [];

    const currentTags = await db
      .select({ tag: eventTags.tag })
      .from(eventTags)
      .where(eq(eventTags.eventId, current.id));
    if (currentTags.length === 0) return [];

    const rows = await db
      .selectDistinct({ event: events })
      .from(events)
      .innerJoin(eventTags, eq(eventTags.eventId, events.id))
      .where(
        and(
          ne(events.id, current.id),
          inArray(
            eventTags.tag,
            currentTags.map((row) => row.tag),
          ),
        ),
      )
      .orderBy(asc(events.startsAt))
      .limit(3);

    return rows.map((row) => row.event);
  } catch (error) {
    console.error('No se pudieron buscar eventos similares:', error);
    return [];
  }
};

/** Eventos que puede gestionar la sesión: propios para organizer, todos para admin. */
/** Próximos eventos para la home (vitrina): futuros, orden asc y límite. */
export async function getUpcomingEvents(
  options: { limit?: number } = {},
): Promise<EventWithDetails[]> {
  const rawLimit = options.limit ?? 6;
  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.trunc(rawLimit), 1), 50) : 6;

  const rows = await db
    .select()
    .from(events)
    .where(gte(events.startsAt, new Date()))
    .orderBy(asc(events.startsAt), asc(events.id))
    .limit(limit);
  return attachDetails(rows);
}

export type EventCatalogView = 'upcoming' | 'past';

export type EventsPageParams = {
  page?: number;
  pageSize?: number;
  q?: string;
  tag?: string;
  mode?: string;
  view?: EventCatalogView;
};

export type EventsPageResult = {
  events: EventWithDetails[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
};

function buildCatalogWhere(params: EventsPageParams): SQL | undefined {
  const conditions: SQL[] = [];
  const now = Date.now();
  const view = params.view === 'past' ? 'past' : 'upcoming';
  conditions.push(
    view === 'past' ? lt(events.startsAt, new Date(now)) : gte(events.startsAt, new Date(now)),
  );

  const term = (params.q ?? '').trim().toLowerCase();
  if (term) {
    conditions.push(sql`(
      instr(lower(${events.title}), ${term}) > 0
      or instr(lower(${events.description}), ${term}) > 0
      or instr(lower(${events.location}), ${term}) > 0
      or instr(lower(${events.venue}), ${term}) > 0
    )`);
  }

  const tag = (params.tag ?? '').trim();
  if (tag) {
    conditions.push(sql`exists (
      select 1 from event_tags
      where event_tags.event_id = ${events.id} and event_tags.tag = ${tag}
    )`);
  }

  const mode = (params.mode ?? '').trim();
  if (mode) {
    conditions.push(sql`lower(${events.mode}) = lower(${mode})`);
  }

  return and(...conditions);
}

/** Catálogo paginado: búsqueda, tag, modalidad y próximos/pasados. */
export async function getEventsPage(params: EventsPageParams = {}): Promise<EventsPageResult> {
  const rawPageSize = params.pageSize ?? 9;
  const pageSize = Number.isFinite(rawPageSize)
    ? Math.min(Math.max(Math.trunc(rawPageSize), 1), 50)
    : 9;
  const rawPage = params.page ?? 1;
  const requestedPage = Number.isFinite(rawPage) ? Math.trunc(rawPage) : 1;
  const view: EventCatalogView = params.view === 'past' ? 'past' : 'upcoming';
  const where = buildCatalogWhere(params);

  const [totalRow] = await db.select({ total: count() }).from(events).where(where);
  const total = Number(totalRow?.total ?? 0);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(requestedPage, 1), totalPages);

  const order = view === 'past' ? desc(events.startsAt) : asc(events.startsAt);
  const rows = await db
    .select()
    .from(events)
    .where(where)
    .orderBy(order, asc(events.id))
    .limit(pageSize)
    .offset((page - 1) * pageSize);

  return { events: await attachDetails(rows), page, pageSize, total, totalPages };
}

/** Opciones distintas de tags y modalidades para los filtros del catálogo. */
export async function getEventCatalogFacets(): Promise<{ tags: string[]; modes: string[] }> {
  const [tagRows, modeRows] = await Promise.all([
    db.selectDistinct({ tag: eventTags.tag }).from(eventTags).orderBy(asc(eventTags.tag)),
    db.selectDistinct({ mode: events.mode }).from(events).orderBy(asc(events.mode)),
  ]);

  return {
    tags: tagRows.map((row) => row.tag).filter(Boolean),
    modes: modeRows.map((row) => row.mode).filter(Boolean),
  };
}

export async function getManagedEvents(): Promise<EventWithDetails[]> {
  const authz = await requireRole(['organizer', 'admin']);
  if (!authz.ok) return [];

  const rows =
    authz.user.role === 'admin'
      ? await db.select().from(events).orderBy(asc(events.startsAt))
      : await db
          .select()
          .from(events)
          .where(eq(events.organizerId, authz.user.id))
          .orderBy(asc(events.startsAt));

  return attachDetails(rows);
}

/** Evento para editar: solo si es propio o si la sesión es admin; si no, `null`. */
export async function getManagedEventById(eventId: string): Promise<EventWithDetails | null> {
  const authz = await requireRole(['organizer', 'admin']);
  if (!authz.ok || !eventId) return null;

  const [row] = await db.select().from(events).where(eq(events.id, eventId)).limit(1);
  if (!row) return null;
  if (authz.user.role !== 'admin' && row.organizerId !== authz.user.id) return null;

  const [withDetails] = await attachDetails([row]);
  return withDetails ?? null;
}

function authFailure(code: 'UNAUTHENTICATED' | 'FORBIDDEN'): EventMutationFailure {
  return {
    ok: false,
    status: code === 'UNAUTHENTICATED' ? 401 : 403,
    code,
    message:
      code === 'UNAUTHENTICATED'
        ? 'Necesitás iniciar sesión.'
        : 'Solo un organizador puede hacer esto.',
  };
}

function validationFailure(fieldErrors: EventFieldErrors): EventMutationFailure {
  return {
    ok: false,
    status: 400,
    code: 'VALIDATION_ERROR',
    message: 'Revisá los campos marcados.',
    fieldErrors,
  };
}

/** Los campos `organizer`/`organizerId` del form se rechazan: el dueño sale de la sesión. */
function rejectsOrganizerFields(formData: FormData): EventMutationFailure | null {
  const read = (key: string) => {
    const value = formData.get(key);
    return typeof value === 'string' ? value.trim() : '';
  };
  if (!read('organizer') && !read('organizerId')) return null;
  return {
    ok: false,
    status: 400,
    code: 'ORGANIZER_FIELD_REJECTED',
    message:
      'Los campos `organizer` y `organizerId` ya no se aceptan: el organizador se toma de la sesión.',
  };
}

type ParsedEventFields = {
  title: string;
  description: string;
  overview: string;
  venue: string;
  location: string;
  mode: string;
  audience: string;
  startsAt: Date;
  endsAt: Date | null;
  capacity: number | null;
  tags: string[];
  agenda: string[];
  slugInput: string;
};

function readField(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === 'string' ? value.trim() : '';
}

function parseEventFields(
  formData: FormData,
): { fields: ParsedEventFields } | { fieldErrors: EventFieldErrors } {
  const read = (key: string) => readField(formData, key);

  const title = read('title');
  const description = read('description');
  const date = read('date');
  const time = read('time');
  const endTime = read('endTime');

  const fieldErrors: EventFieldErrors = {};
  if (!title) fieldErrors.title = 'Ingresá un título.';
  if (!description) fieldErrors.description = 'Ingresá una descripción.';
  if (!date) fieldErrors.date = 'Elegí una fecha.';

  let startsAt: Date | null = null;
  if (date) {
    startsAt = parseDateTime(date, time);
    if (!startsAt) fieldErrors.date = 'La fecha u hora no es válida.';
  }

  let endsAt: Date | null = null;
  if (endTime) {
    endsAt = parseDateTime(date, endTime);
    if (!endsAt) fieldErrors.endTime = 'La hora de fin no es válida.';
  }
  if (endsAt && startsAt && endsAt.getTime() < startsAt.getTime()) {
    fieldErrors.endTime = 'La hora de fin no puede ser anterior a la hora de inicio.';
  }

  const capacity = parseCapacity(read('capacity'));
  if (capacity === undefined) {
    fieldErrors.capacity = 'La capacidad debe ser un número entero mayor que 0.';
  }

  if (Object.keys(fieldErrors).length > 0 || !startsAt) {
    return { fieldErrors };
  }

  const tags = formData
    .getAll('tags')
    .filter((value): value is string => typeof value === 'string')
    .flatMap((value) => value.split(','))
    .map((value) => value.trim())
    .filter(Boolean);

  const agenda = formData
    .getAll('agenda')
    .filter((value): value is string => typeof value === 'string')
    .flatMap((value) => value.split(/\r?\n/))
    .map((value) => value.trim())
    .filter(Boolean);

  return {
    fields: {
      title,
      description,
      overview: read('overview') || description,
      venue: read('venue') || 'Por confirmar',
      location: read('location') || 'Por confirmar',
      mode: read('mode') || 'Presencial',
      audience: read('audience') || 'Developers',
      startsAt,
      endsAt,
      capacity: capacity ?? null,
      tags,
      agenda,
      slugInput: read('slug'),
    },
  };
}

async function resolveImage(
  formData: FormData,
  options: { existingImageUrl?: string },
): Promise<{ ok: true; url: string } | EventMutationFailure> {
  const raw = formData.get('image');
  const file = raw instanceof File && raw.size > 0 ? raw : null;

  if (!file) {
    if (options.existingImageUrl !== undefined) {
      return { ok: true, url: options.existingImageUrl };
    }
    return validationFailure({ image: 'Elegí una imagen.' });
  }

  const validated = await validateImageFile(file);
  if (!validated.ok) {
    return validationFailure({ image: validated.message });
  }

  const stored = await storeImage(file, validated.extension);
  if (!stored.ok) {
    return {
      ok: false,
      status: 500,
      code: stored.code,
      message: stored.message,
    };
  }

  return { ok: true, url: stored.url };
}

async function resolveSlug(
  rawSlug: string,
  title: string,
  options: { mode: 'create' } | { mode: 'edit'; currentSlug: string; currentId: string },
): Promise<{ ok: true; slug: string } | { ok: false; fieldErrors: EventFieldErrors }> {
  if (options.mode === 'create') {
    if (!rawSlug) return { ok: true, slug: await uniqueSlug(title) };

    const candidate = slugify(rawSlug);
    if (!candidate) return { ok: false, fieldErrors: { slug: 'El slug no es válido.' } };

    const [conflict] = await db
      .select({ id: events.id })
      .from(events)
      .where(eq(events.slug, candidate))
      .limit(1);
    if (conflict) {
      return { ok: false, fieldErrors: { slug: 'Ya existe un evento con ese slug.' } };
    }
    return { ok: true, slug: candidate };
  }

  if (!rawSlug) return { ok: true, slug: options.currentSlug };

  const candidate = slugify(rawSlug);
  if (!candidate) return { ok: false, fieldErrors: { slug: 'El slug no es válido.' } };
  if (candidate === options.currentSlug) return { ok: true, slug: candidate };

  const [conflict] = await db
    .select({ id: events.id })
    .from(events)
    .where(and(eq(events.slug, candidate), ne(events.id, options.currentId)))
    .limit(1);
  if (conflict) {
    return { ok: false, fieldErrors: { slug: 'Ya existe un evento con ese slug.' } };
  }
  return { ok: true, slug: candidate };
}

async function replaceTagsAndAgenda(
  eventId: string,
  tags: string[],
  agenda: string[],
  replace: boolean,
): Promise<void> {
  if (replace) {
    await db.delete(eventTags).where(eq(eventTags.eventId, eventId));
    await db.delete(eventAgenda).where(eq(eventAgenda.eventId, eventId));
  }

  if (tags.length > 0) {
    await db
      .insert(eventTags)
      .values(tags.map((tag) => ({ eventId, tag })))
      .onConflictDoNothing();
  }
  if (agenda.length > 0) {
    await db
      .insert(eventAgenda)
      .values(agenda.map((item, index) => ({ eventId, position: index + 1, item })))
      .onConflictDoNothing();
  }
}

/**
 * Alta de evento desde un formulario multipart.
 *
 * El organizador es el usuario de la sesión (ADR-005, ADR-007): la action exige
 * rol `organizer` o `admin` y el formulario ya no puede elegir `organizerId`.
 * La imagen se valida antes de tocar el almacén (F2).
 */
export async function createEventFromForm(formData: FormData): Promise<EventMutationResult> {
  const authz = await requirePermission('event:create');
  if (!authz.ok) return authFailure(authz.code);

  const organizerRejected = rejectsOrganizerFields(formData);
  if (organizerRejected) return organizerRejected;

  const parsed = parseEventFields(formData);
  if ('fieldErrors' in parsed) return validationFailure(parsed.fieldErrors);
  const { fields } = parsed;

  const image = await resolveImage(formData, {});
  if (!image.ok) return image;

  const slugResult = await resolveSlug(fields.slugInput, fields.title, { mode: 'create' });
  if (!slugResult.ok) return validationFailure(slugResult.fieldErrors);

  const values: NewEvent = {
    id: crypto.randomUUID(),
    slug: slugResult.slug,
    title: fields.title,
    description: fields.description,
    overview: fields.overview,
    imageUrl: image.url,
    venue: fields.venue,
    location: fields.location,
    startsAt: fields.startsAt,
    endsAt: fields.endsAt,
    mode: fields.mode,
    audience: fields.audience,
    capacity: fields.capacity,
    organizerId: authz.user.id,
  };

  const [created] = await db.insert(events).values(values).returning();
  await replaceTagsAndAgenda(created.id, fields.tags, fields.agenda, false);

  const [withDetails] = await attachDetails([created]);
  return { ok: true, event: withDetails ?? { ...created, tags: fields.tags, agenda: fields.agenda } };
}

/** Edición de un evento propio (o de cualquiera si la sesión es admin). */
export async function updateEventFromForm(
  eventId: string,
  formData: FormData,
): Promise<EventMutationResult> {
  const authz = await requirePermission('event:update');
  if (!authz.ok) return authFailure(authz.code);

  if (!eventId) return validationFailure({});
  const [existing] = await db.select().from(events).where(eq(events.id, eventId)).limit(1);
  if (!existing) {
    return { ok: false, status: 404, code: 'NOT_FOUND', message: 'El evento no existe.' };
  }
  if (!can(authz.user.role, 'event:manage:any') && existing.organizerId !== authz.user.id) {
    return {
      ok: false,
      status: 403,
      code: 'FORBIDDEN',
      message: 'No tenés permiso para editar este evento.',
    };
  }

  const organizerRejected = rejectsOrganizerFields(formData);
  if (organizerRejected) return organizerRejected;

  const parsed = parseEventFields(formData);
  if ('fieldErrors' in parsed) return validationFailure(parsed.fieldErrors);
  const { fields } = parsed;

  // R2: el cupo no puede quedar por debajo de las reservas ya confirmadas. Se
  // valida antes de resolver la imagen para no consumir una subida.
  if (fields.capacity !== null) {
    const [row] = await db
      .select({ total: count() })
      .from(bookings)
      .where(and(eq(bookings.eventId, existing.id), eq(bookings.status, 'confirmed')));
    const confirmedBookings = Number(row?.total ?? 0);
    if (fields.capacity < confirmedBookings) {
      return validationFailure({
        capacity: `La capacidad no puede ser menor que las reservas confirmadas (${confirmedBookings}).`,
      });
    }
  }

  // Se valida la imagen antes de consultar slugs o escribir: una imagen inválida
  // no debe consumir una subida ni dejar el evento a medio cambiar.
  const image = await resolveImage(formData, { existingImageUrl: existing.imageUrl });
  if (!image.ok) return image;

  const slugResult = await resolveSlug(fields.slugInput, fields.title, {
    mode: 'edit',
    currentSlug: existing.slug,
    currentId: existing.id,
  });
  if (!slugResult.ok) return validationFailure(slugResult.fieldErrors);

  const [updated] = await db
    .update(events)
    .set({
      slug: slugResult.slug,
      title: fields.title,
      description: fields.description,
      overview: fields.overview,
      imageUrl: image.url,
      venue: fields.venue,
      location: fields.location,
      startsAt: fields.startsAt,
      endsAt: fields.endsAt,
      mode: fields.mode,
      audience: fields.audience,
      capacity: fields.capacity,
      updatedAt: new Date(),
    })
    .where(eq(events.id, existing.id))
    .returning();

  await replaceTagsAndAgenda(existing.id, fields.tags, fields.agenda, true);

  const [withDetails] = await attachDetails([updated]);
  return { ok: true, event: withDetails ?? { ...updated, tags: fields.tags, agenda: fields.agenda } };
}

/** Borrado con cascada (tags, agenda y futuras reservas); exige dueño o admin. */
export async function deleteEvent(eventId: string): Promise<DeleteEventResult> {
  const authz = await requirePermission('event:delete');
  if (!authz.ok) return authFailure(authz.code);

  if (!eventId) return validationFailure({});
  const [existing] = await db
    .select({ id: events.id, organizerId: events.organizerId })
    .from(events)
    .where(eq(events.id, eventId))
    .limit(1);
  if (!existing) {
    return { ok: false, status: 404, code: 'NOT_FOUND', message: 'El evento no existe.' };
  }
  if (!can(authz.user.role, 'event:manage:any') && existing.organizerId !== authz.user.id) {
    return {
      ok: false,
      status: 403,
      code: 'FORBIDDEN',
      message: 'No tenés permiso para eliminar este evento.',
    };
  }

  await db.delete(events).where(eq(events.id, existing.id));
  return { ok: true };
}

function toFormState(result: EventMutationFailure): EventFormState {
  return { ok: false, message: result.message, fieldErrors: result.fieldErrors };
}

export async function createEventAction(
  _prev: EventFormState,
  formData: FormData,
): Promise<EventFormState> {
  const result = await createEventFromForm(formData);
  if (!result.ok) return toFormState(result);
  revalidatePath('/');
  revalidatePath('/panel');
  redirect('/panel');
  return { ok: true };
}

export async function updateEventAction(
  _prev: EventFormState,
  formData: FormData,
): Promise<EventFormState> {
  const eventId = formData.get('eventId');
  if (typeof eventId !== 'string' || !eventId.trim()) {
    return { ok: false, message: 'Falta el evento a editar.' };
  }
  const result = await updateEventFromForm(eventId.trim(), formData);
  if (!result.ok) return toFormState(result);
  revalidatePath('/');
  revalidatePath(`/events/${result.event.slug}`);
  revalidatePath('/panel');
  redirect('/panel');
  return { ok: true };
}

export async function deleteEventAction(
  _prev: EventFormState,
  formData: FormData,
): Promise<EventFormState> {
  const eventId = formData.get('eventId');
  if (typeof eventId !== 'string' || !eventId.trim()) {
    return { ok: false, message: 'Falta el evento a eliminar.' };
  }
  const result = await deleteEvent(eventId.trim());
  if (!result.ok) return toFormState(result);
  revalidatePath('/');
  revalidatePath('/panel');
  redirect('/panel');
  return { ok: true };
}

function slugifyLookup(slug: string): string {
  return typeof slug === 'string' ? slug.trim().toLowerCase() : '';
}

/** Acepta `2026-03-15` + `09:00` (o un ISO completo en `date`). */
function parseDateTime(date: string, time: string): Date | null {
  const value = time ? `${date}T${time}` : date;
  const parsed = new Date(withUtcZone(value));
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Sin zona horaria, una hora se interpreta como UTC: `lib/datetime.ts` formatea en
 * UTC, así que `09:00` se guarda y se vuelve a mostrar como `09:00` en cualquier
 * máquina. Una fecha sin hora ya es UTC por especificación, así que no se toca.
 */
function withUtcZone(value: string): string {
  const trimmed = value.trim();
  // Un cliente puede mandar fecha y hora juntas con espacio (`2026-03-15 09:00`).
  // Sin normalizar, ese formato se interpretaba como local y volvía el mismo
  // corrimiento de huso que este helper existe para evitar.
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(trimmed)
    ? trimmed.replace(' ', 'T')
    : trimmed;
  const hasTime = normalized.includes('T');
  const hasZone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(normalized);
  return hasTime && !hasZone ? `${normalized}Z` : normalized;
}

/** `null` = sin límite; `undefined` = valor inválido (se rechaza con 400). */
function parseCapacity(raw: string): number | null | undefined {
  if (!raw) return null;

  const value = Number(raw);
  return Number.isInteger(value) && value > 0 ? value : undefined;
}

async function uniqueSlug(source: string): Promise<string> {
  // Un título sin caracteres latinos no produce slug: sin este desvío se inserta
  // `''` y la tarjeta enlaza a `/events/`.
  const base = slugifyWithSuffix(source, 1);

  for (let suffix = 1; suffix <= 50; suffix += 1) {
    const candidate = base ? slugifyWithSuffix(source, suffix) : randomSlug();
    const [existing] = await db
      .select({ id: events.id })
      .from(events)
      .where(eq(events.slug, candidate))
      .limit(1);
    if (!existing) return candidate;
  }
  return base ? `${slugifyWithSuffix(source, 1)}-${Date.now()}` : randomSlug();
}
