'use server';

import { and, asc, desc, eq, inArray, ne } from 'drizzle-orm';

import { db } from '../db/client';
import {
  eventAgenda,
  eventTags,
  events,
  users,
  type Event,
  type NewEvent,
} from '../db/schema';
import { uploadToImageKit } from '../imagekit-upload';
import { randomSlug, slugifyWithSuffix } from '../slug';

/** Evento con sus relaciones ya resueltas: es la forma que consume la UI. */
export type EventWithDetails = Event & { tags: string[]; agenda: string[] };

/** Lo que necesita la página de detalle: el nombre del organizador, no su id. */
export type EventDetail = EventWithDetails & { organizerName: string | null };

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

export type CreateEventResult =
  | { ok: true; event: EventWithDetails }
  | { ok: false; status: number; message: string };

/**
 * Alta de evento desde un formulario multipart.
 *
 * F0 conserva el contrato del route handler: exige `organizerId` en el formulario.
 * F2 lo reemplaza por el usuario de la sesión (ADR-005).
 */
export async function createEventFromForm(formData: FormData): Promise<CreateEventResult> {
  const read = (key: string) => {
    const value = formData.get(key);
    return typeof value === 'string' ? value.trim() : '';
  };
  const readList = (key: string) =>
    formData
      .getAll(key)
      .filter((value): value is string => typeof value === 'string')
      .map((value) => value.trim())
      .filter(Boolean);

  const title = read('title');
  const description = read('description');
  const date = read('date');
  const organizerId = read('organizerId');

  // El contrato anterior guardaba `organizer` como texto libre. Ignorarlo dejaría
  // un 201 con el dato perdido: se rechaza diciendo qué mandar en su lugar.
  if (read('organizer')) {
    return {
      ok: false,
      status: 400,
      message: 'The `organizer` field is no longer accepted: send `organizerId` with the user id',
    };
  }

  if (!title || !description || !date) {
    return {
      ok: false,
      status: 400,
      message: 'Missing required fields: title, description, and date are required',
    };
  }

  const startsAt = parseDateTime(date, read('time'));
  if (!startsAt) {
    return { ok: false, status: 400, message: 'Invalid date or time format' };
  }

  // Sin `endTime` no hay hora de fin: `parseDateTime` devolvería la medianoche de
  // la fecha y la página mostraría un rango que termina antes de empezar.
  const endTime = read('endTime');
  const endsAt = endTime ? parseDateTime(date, endTime) : null;
  if (endTime && !endsAt) {
    return { ok: false, status: 400, message: 'Invalid date or time format' };
  }
  if (endsAt && endsAt.getTime() < startsAt.getTime()) {
    return { ok: false, status: 400, message: 'endTime must not be earlier than time' };
  }

  if (!organizerId) {
    return {
      ok: false,
      status: 400,
      message: 'Missing required field: organizerId',
    };
  }

  // La FK reventaría dentro del insert con el SQL en el body del 500: se verifica
  // antes y se responde un 400 con un mensaje de dominio.
  const [organizer] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.id, organizerId))
    .limit(1);
  if (!organizer) {
    return { ok: false, status: 400, message: `Unknown organizerId: ${organizerId}` };
  }

  const capacity = parseCapacity(read('capacity'));
  if (capacity === undefined) {
    return { ok: false, status: 400, message: 'capacity must be a positive integer' };
  }

  const file = formData.get('image');
  if (!(file instanceof File)) {
    return { ok: false, status: 400, message: 'Image is required' };
  }

  const upload = await uploadToImageKit(file);
  const slug = await uniqueSlug(read('slug') || title);

  const values: NewEvent = {
    id: crypto.randomUUID(),
    slug,
    title,
    description,
    overview: read('overview') || description,
    imageUrl: upload.url,
    venue: read('venue') || 'Por confirmar',
    location: read('location') || 'Por confirmar',
    startsAt,
    endsAt,
    mode: read('mode') || 'Presencial',
    audience: read('audience') || 'Developers',
    capacity,
    organizerId,
  };

  const tags = readList('tags');
  const agenda = readList('agenda');

  const [created] = await db.insert(events).values(values).returning();

  if (tags.length > 0) {
    await db
      .insert(eventTags)
      .values(tags.map((tag) => ({ eventId: created.id, tag })))
      .onConflictDoNothing();
  }
  if (agenda.length > 0) {
    await db
      .insert(eventAgenda)
      .values(agenda.map((item, i) => ({ eventId: created.id, position: i + 1, item })))
      .onConflictDoNothing();
  }

  const [withDetails] = await attachDetails([created]);
  return { ok: true, event: withDetails ?? { ...created, tags, agenda } };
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
