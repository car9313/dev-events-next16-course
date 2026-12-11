'use server';

import { and, asc, desc, eq, inArray, ne } from 'drizzle-orm';

import { db } from '../db/client';
import {
  eventAgenda,
  eventTags,
  events,
  type Event,
  type NewEvent,
} from '../db/schema';
import { uploadToImageKit } from '../imagekit-upload';
import { slugifyWithSuffix } from '../slug';

/** Evento con sus relaciones ya resueltas: es la forma que consume la UI. */
export type EventWithDetails = Event & { tags: string[]; agenda: string[] };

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

  if (!organizerId) {
    return {
      ok: false,
      status: 400,
      message: 'Missing required field: organizerId',
    };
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
    endsAt: parseDateTime(date, read('endTime')),
    mode: read('mode') || 'Presencial',
    audience: read('audience') || 'Developers',
    capacity: read('capacity') ? Number(read('capacity')) : null,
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
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

async function uniqueSlug(source: string): Promise<string> {
  for (let suffix = 1; suffix <= 50; suffix += 1) {
    const candidate = slugifyWithSuffix(source, suffix);
    const [existing] = await db
      .select({ id: events.id })
      .from(events)
      .where(eq(events.slug, candidate))
      .limit(1);
    if (!existing) return candidate;
  }
  return `${slugifyWithSuffix(source, 1)}-${Date.now()}`;
}
