'use server';

import { and, asc, count, eq, inArray, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';

import { normalizeEmail } from '../auth/email';
import { requirePermission, requireUser } from '../auth/guards';
import { can } from '../auth/permissions';
import { buildBookingsCsv } from '../bookings/csv';
import { db } from '../db/client';
import { bookings, checkIns, events, users } from '../db/schema';
import { isEventPast } from '../datetime';

export type BookingStatus = 'confirmed' | 'cancelled';

export type BookingView = {
  id: string;
  eventId: string;
  attendeeEmail: string;
  userId: string | null;
  status: BookingStatus;
  createdAt: Date;
};

export type BookingFailureCode =
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'EVENT_NOT_FOUND'
  | 'EVENT_PAST'
  | 'EVENT_FULL'
  | 'ALREADY_BOOKED'
  | 'BOOKING_NOT_FOUND'
  | 'BOOKING_ALREADY_CANCELLED'
  | 'CANCEL_NOT_ALLOWED';

export type BookingResult =
  | { ok: true; booking: BookingView }
  | { ok: false; status: number; code: BookingFailureCode; message: string };

export type BookingFormState = {
  ok: boolean;
  code?: string;
  message?: string;
  booking?: BookingView;
};

export type MyBookingView = {
  id: string;
  status: BookingStatus;
  createdAt: Date;
  eventId: string;
  eventTitle: string;
  eventSlug: string;
  eventStartsAt: Date;
  eventEndsAt: Date | null;
  eventLocation: string;
};

export type ExportBookingsResult =
  | { ok: true; csv: string; filename: string }
  | { ok: false; status: number; code: string; message: string };

export type EventMetrics = {
  totalBookings: number;
  confirmed: number;
  cancelled: number;
  available: number | null;
  occupancyPercent: number | null;
};

export type EventBookingRow = {
  id: string;
  attendeeName: string;
  attendeeEmail: string;
  status: BookingStatus;
  createdAt: Date;
  checkedInAt: Date | null;
};

export type EventManagement = {
  event: {
    id: string;
    slug: string;
    title: string;
    startsAt: Date;
    endsAt: Date | null;
    location: string;
    capacity: number | null;
    organizerId: string;
  };
  metrics: EventMetrics;
  bookings: EventBookingRow[];
};

export type DashboardEventRow = {
  id: string;
  slug: string;
  title: string;
  startsAt: Date;
  endsAt: Date | null;
  location: string;
  capacity: number | null;
  confirmed: number;
  cancelled: number;
  totalBookings: number;
  available: number | null;
  occupancyPercent: number | null;
};

export type OrganizerMetrics = {
  events: { total: number; upcoming: number; past: number };
  bookings: { confirmed: number; cancelled: number; total: number };
  occupancy: {
    percent: number | null;
    confirmedWithCapacity: number;
    capacityTotal: number;
    unlimitedEvents: number;
  };
};

export type OrganizerDashboard = {
  metrics: OrganizerMetrics;
  events: DashboardEventRow[];
};

export type OrganizerEventsPageResult = {
  events: DashboardEventRow[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
};

function emptyOrganizerMetrics(): OrganizerMetrics {
  return {
    events: { total: 0, upcoming: 0, past: 0 },
    bookings: { confirmed: 0, cancelled: 0, total: 0 },
    occupancy: { percent: null, confirmedWithCapacity: 0, capacityTotal: 0, unlimitedEvents: 0 },
  };
}

function occupancyPercent(confirmed: number, capacity: number | null): number | null {
  if (capacity === null || capacity <= 0) return null;
  return Math.min(100, Math.round((confirmed / capacity) * 100));
}

function availableSeats(confirmed: number, capacity: number | null): number | null {
  if (capacity === null) return null;
  return Math.max(capacity - confirmed, 0);
}

type RawBookingRow = {
  id: string;
  attendeeName: string | null;
  attendeeEmail: string;
  status: BookingStatus;
  createdAt: Date;
  checkedInAt: Date | null;
};

async function fetchEventBookingRows(eventId: string): Promise<RawBookingRow[]> {
  return db
    .select({
      id: bookings.id,
      attendeeName: users.name,
      attendeeEmail: bookings.attendeeEmail,
      status: bookings.status,
      createdAt: bookings.createdAt,
      checkedInAt: checkIns.checkedInAt,
    })
    .from(bookings)
    .leftJoin(users, eq(bookings.userId, users.id))
    .leftJoin(checkIns, eq(checkIns.bookingId, bookings.id))
    .where(eq(bookings.eventId, eventId))
    .orderBy(asc(bookings.createdAt));
}

function failure(status: number, code: BookingFailureCode, message: string): BookingResult {
  return { ok: false, status, code, message };
}

function authFailure(code: 'UNAUTHENTICATED' | 'FORBIDDEN'): BookingResult {
  return code === 'UNAUTHENTICATED'
    ? failure(401, code, 'Necesitás iniciar sesión.')
    : failure(403, code, 'No tenés permiso para realizar esta acción.');
}

/** Drizzle envuelve el error del driver: el constraint real vive en `cause`. */
function constraintMessages(error: unknown): string {
  const messages: string[] = [];
  let current: unknown = error;
  while (current instanceof Error) {
    messages.push(current.message);
    current = current.cause;
  }
  return messages.join('\n');
}

function isUniqueBookingError(error: unknown): boolean {
  return /UNIQUE constraint failed: bookings\.event_id, bookings\.attendee_email|bookings_event_email_unique/i.test(
    constraintMessages(error),
  );
}

async function getBookingById(id: string): Promise<BookingView | null> {
  const [row] = await db
    .select({
      id: bookings.id,
      eventId: bookings.eventId,
      attendeeEmail: bookings.attendeeEmail,
      userId: bookings.userId,
      status: bookings.status,
      createdAt: bookings.createdAt,
    })
    .from(bookings)
    .where(eq(bookings.id, id))
    .limit(1);
  return row ?? null;
}

async function findExistingBooking(
  eventId: string,
  attendeeEmail: string,
): Promise<BookingView | null> {
  const [row] = await db
    .select({
      id: bookings.id,
      eventId: bookings.eventId,
      attendeeEmail: bookings.attendeeEmail,
      userId: bookings.userId,
      status: bookings.status,
      createdAt: bookings.createdAt,
    })
    .from(bookings)
    .where(sql`${bookings.eventId} = ${eventId} AND ${bookings.attendeeEmail} = ${attendeeEmail}`)
    .limit(1);
  return row ?? null;
}

/**
 * Reserva una plaza para el usuario de la sesión (el email sale de la cuenta).
 *
 * El cupo se controla en la misma sentencia SQL que escribe (INSERT … SELECT /
 * UPDATE … WHERE con subconsulta de cupo): dos peticiones por el último lugar
 * no pueden pasar ambas. El UNIQUE(event_id, attendee_email) se mapea a
 * ALREADY_BOOKED. Si el usuario ya tenía una reserva cancelada, se reactiva la
 * misma fila.
 */
export async function createBooking(eventId: string): Promise<BookingResult> {
  const authz = await requirePermission('booking:create');
  if (!authz.ok) return authFailure(authz.code);

  if (!eventId) return failure(404, 'EVENT_NOT_FOUND', 'El evento no existe.');
  const [event] = await db
    .select({ id: events.id, startsAt: events.startsAt, capacity: events.capacity })
    .from(events)
    .where(eq(events.id, eventId))
    .limit(1);
  if (!event) return failure(404, 'EVENT_NOT_FOUND', 'El evento no existe.');
  if (event.startsAt.getTime() < Date.now()) {
    return failure(409, 'EVENT_PAST', 'Este evento ya pasó.');
  }

  const attendeeEmail = normalizeEmail(authz.user.email);
  const userId = authz.user.id;
  const existing = await findExistingBooking(eventId, attendeeEmail);

  if (existing?.status === 'confirmed') {
    return failure(409, 'ALREADY_BOOKED', 'Ya tenés una reserva para este evento.');
  }

  if (existing) {
    try {
      const updated = await db.run(sql`
        UPDATE bookings
        SET status = 'confirmed', user_id = ${userId}
        WHERE id = ${existing.id}
          AND status = 'cancelled'
          AND (
            (SELECT capacity FROM events WHERE id = ${eventId}) IS NULL
            OR (SELECT COUNT(*) FROM bookings WHERE event_id = ${eventId} AND status = 'confirmed')
               < (SELECT capacity FROM events WHERE id = ${eventId})
          )
      `);
      if (Number(updated.rowsAffected) === 1) {
        const saved = await getBookingById(existing.id);
        if (saved) return { ok: true, booking: saved };
      }
    } catch (error) {
      if (!isUniqueBookingError(error)) throw error;
    }

    const after = await findExistingBooking(eventId, attendeeEmail);
    if (after?.status === 'confirmed') {
      return failure(409, 'ALREADY_BOOKED', 'Ya tenés una reserva para este evento.');
    }
    return failure(409, 'EVENT_FULL', 'No quedan plazas para este evento.');
  }

  const bookingId = crypto.randomUUID();
  try {
    const inserted = await db.run(sql`
      INSERT INTO bookings (id, event_id, attendee_email, user_id, status, created_at)
      SELECT ${bookingId}, ${eventId}, ${attendeeEmail}, ${userId}, 'confirmed', ${Date.now()}
      WHERE (
        (SELECT capacity FROM events WHERE id = ${eventId}) IS NULL
        OR (SELECT COUNT(*) FROM bookings WHERE event_id = ${eventId} AND status = 'confirmed')
           < (SELECT capacity FROM events WHERE id = ${eventId})
      )
    `);
    if (Number(inserted.rowsAffected) === 1) {
      const saved = await getBookingById(bookingId);
      if (saved) return { ok: true, booking: saved };
    }
  } catch (error) {
    if (!isUniqueBookingError(error)) throw error;
  }

  const after = await findExistingBooking(eventId, attendeeEmail);
  if (after?.status === 'confirmed') {
    return failure(409, 'ALREADY_BOOKED', 'Ya tenés una reserva para este evento.');
  }
  return failure(409, 'EVENT_FULL', 'No quedan plazas para este evento.');
}

/**
 * Cancela la reserva propia si el evento todavía no empezó. El admin no puede
 * cancelar reservas ajenas; el cupo se libera al pasar a `cancelled`.
 */
export async function cancelBooking(bookingId: string): Promise<BookingResult> {
  const authz = await requirePermission('booking:cancel');
  if (!authz.ok) return authFailure(authz.code);

  if (!bookingId) return failure(404, 'BOOKING_NOT_FOUND', 'La reserva no existe.');
  const [row] = await db
    .select({
      id: bookings.id,
      eventId: bookings.eventId,
      attendeeEmail: bookings.attendeeEmail,
      userId: bookings.userId,
      status: bookings.status,
      createdAt: bookings.createdAt,
      startsAt: events.startsAt,
    })
    .from(bookings)
    .innerJoin(events, eq(bookings.eventId, events.id))
    .where(eq(bookings.id, bookingId))
    .limit(1);
  if (!row) return failure(404, 'BOOKING_NOT_FOUND', 'La reserva no existe.');

  if (row.userId !== authz.user.id) {
    return failure(403, 'FORBIDDEN', 'No podés cancelar una reserva ajena.');
  }
  if (row.status !== 'confirmed') {
    return failure(409, 'BOOKING_ALREADY_CANCELLED', 'La reserva ya estaba cancelada.');
  }
  if (row.startsAt.getTime() < Date.now()) {
    return failure(
      409,
      'CANCEL_NOT_ALLOWED',
      'No se puede cancelar una reserva de un evento que ya pasó.',
    );
  }

  const updated = await db.run(sql`
    UPDATE bookings
    SET status = 'cancelled'
    WHERE id = ${row.id} AND status = 'confirmed' AND user_id = ${authz.user.id}
  `);
  if (Number(updated.rowsAffected) !== 1) {
    return failure(409, 'BOOKING_ALREADY_CANCELLED', 'La reserva ya estaba cancelada.');
  }
  const saved = await getBookingById(row.id);
  if (!saved) return failure(404, 'BOOKING_NOT_FOUND', 'La reserva no existe.');
  return { ok: true, booking: saved };
}

/** Cantidad pública de reservas confirmadas de un evento. */
export async function getConfirmedBookingCount(eventId: string): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(bookings)
    .where(and(eq(bookings.eventId, eventId), eq(bookings.status, 'confirmed')));
  return Number(row?.total ?? 0);
}

/** Mapa eventId → confirmadas para la lista del panel. */
export async function getConfirmedBookingCounts(
  eventIds: string[],
): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  for (const id of eventIds) counts[id] = 0;
  if (eventIds.length === 0) return counts;

  const rows = await db
    .select({ eventId: bookings.eventId, total: count() })
    .from(bookings)
    .where(and(inArray(bookings.eventId, eventIds), eq(bookings.status, 'confirmed')))
    .groupBy(bookings.eventId);
  for (const row of rows) counts[row.eventId] = Number(row.total);
  return counts;
}

/** Reservas propias (confirmadas y canceladas) ordenadas por inicio del evento. */
export async function getMyBookings(): Promise<MyBookingView[]> {
  const authz = await requireUser();
  if (!authz.ok) return [];

  return db
    .select({
      id: bookings.id,
      status: bookings.status,
      createdAt: bookings.createdAt,
      eventId: events.id,
      eventTitle: events.title,
      eventSlug: events.slug,
      eventStartsAt: events.startsAt,
      eventEndsAt: events.endsAt,
      eventLocation: events.location,
    })
    .from(bookings)
    .innerJoin(events, eq(bookings.eventId, events.id))
    .where(eq(bookings.userId, authz.user.id))
    .orderBy(asc(events.startsAt));
}

export async function getMyBookingForEvent(eventId: string): Promise<BookingView | null> {
  const authz = await requireUser();
  if (!authz.ok || !eventId) return null;

  const [row] = await db
    .select({
      id: bookings.id,
      eventId: bookings.eventId,
      attendeeEmail: bookings.attendeeEmail,
      userId: bookings.userId,
      status: bookings.status,
      createdAt: bookings.createdAt,
    })
    .from(bookings)
    .where(and(eq(bookings.eventId, eventId), eq(bookings.userId, authz.user.id)))
    .limit(1);
  return row ?? null;
}

/** CSV de reservas para el organizador dueño o un admin. */
export async function exportEventBookingsCsv(eventId: string): Promise<ExportBookingsResult> {
  const authz = await requirePermission('event:create');
  if (!authz.ok) {
    return {
      ok: false,
      status: authz.code === 'UNAUTHENTICATED' ? 401 : 403,
      code: authz.code,
      message:
        authz.code === 'UNAUTHENTICATED'
          ? 'Necesitás iniciar sesión.'
          : 'No tenés permiso para exportar reservas.',
    };
  }
  if (!eventId) {
    return { ok: false, status: 404, code: 'EVENT_NOT_FOUND', message: 'El evento no existe.' };
  }

  const [event] = await db
    .select({ id: events.id, slug: events.slug, organizerId: events.organizerId })
    .from(events)
    .where(eq(events.id, eventId))
    .limit(1);
  if (!event) {
    return { ok: false, status: 404, code: 'EVENT_NOT_FOUND', message: 'El evento no existe.' };
  }
  if (!can(authz.user.role, 'event:manage:any') && event.organizerId !== authz.user.id) {
    return {
      ok: false,
      status: 403,
      code: 'FORBIDDEN',
      message: 'No podés exportar las reservas de este evento.',
    };
  }

  const rows = await fetchEventBookingRows(eventId);

  const csv = buildBookingsCsv(
    rows.map((row) => ({
      attendeeName: row.attendeeName ?? '',
      attendeeEmail: row.attendeeEmail,
      status: row.status,
      createdAt: row.createdAt,
      checkedInAt: row.checkedInAt,
    })),
  );
  return { ok: true, csv, filename: `reservas-${event.slug}.csv` };
}

/** Detalle de un evento propio (o de cualquiera si es admin) con sus reservas y KPIs. */
export async function getEventManagement(eventId: string): Promise<EventManagement | null> {
  const authz = await requirePermission('event:create');
  if (!authz.ok || !eventId) return null;

  const [event] = await db
    .select({
      id: events.id,
      slug: events.slug,
      title: events.title,
      startsAt: events.startsAt,
      endsAt: events.endsAt,
      location: events.location,
      capacity: events.capacity,
      organizerId: events.organizerId,
    })
    .from(events)
    .where(eq(events.id, eventId))
    .limit(1);
  if (!event) return null;
  if (!can(authz.user.role, 'event:manage:any') && event.organizerId !== authz.user.id) return null;

  const rows = await fetchEventBookingRows(eventId);
  const confirmed = rows.filter((row) => row.status === 'confirmed').length;
  const cancelled = rows.filter((row) => row.status === 'cancelled').length;

  return {
    event,
    metrics: {
      totalBookings: rows.length,
      confirmed,
      cancelled,
      available: availableSeats(confirmed, event.capacity),
      occupancyPercent: occupancyPercent(confirmed, event.capacity),
    },
    bookings: rows.map((row) => ({
      id: row.id,
      attendeeName: row.attendeeName ?? '',
      attendeeEmail: row.attendeeEmail,
      status: row.status,
      createdAt: row.createdAt,
      checkedInAt: row.checkedInAt,
    })),
  };
}

/** Tablero de métricas de los eventos gestionados (propios del organizer; todos del admin). */
export async function getOrganizerDashboard(): Promise<OrganizerDashboard> {
  const authz = await requirePermission('event:create');
  if (!authz.ok) return { metrics: emptyOrganizerMetrics(), events: [] };

  const baseSelect = {
    id: events.id,
    slug: events.slug,
    title: events.title,
    startsAt: events.startsAt,
    endsAt: events.endsAt,
    location: events.location,
    capacity: events.capacity,
  };
  const eventRows =
    authz.user.role === 'admin'
      ? await db.select(baseSelect).from(events).orderBy(asc(events.startsAt))
      : await db
          .select(baseSelect)
          .from(events)
          .where(eq(events.organizerId, authz.user.id))
          .orderBy(asc(events.startsAt));

  const ids = eventRows.map((event) => event.id);
  const statsByEvent = new Map<string, { confirmed: number; cancelled: number; total: number }>();
  for (const id of ids) statsByEvent.set(id, { confirmed: 0, cancelled: 0, total: 0 });

  if (ids.length > 0) {
    const grouped = await db
      .select({ eventId: bookings.eventId, status: bookings.status, total: count() })
      .from(bookings)
      .where(inArray(bookings.eventId, ids))
      .groupBy(bookings.eventId, bookings.status);
    for (const row of grouped) {
      const stats = statsByEvent.get(row.eventId);
      if (!stats) continue;
      const total = Number(row.total);
      stats.total += total;
      if (row.status === 'confirmed') stats.confirmed += total;
      else if (row.status === 'cancelled') stats.cancelled += total;
    }
  }

  let upcoming = 0;
  let past = 0;
  let confirmedBookings = 0;
  let cancelledBookings = 0;
  let capacityTotal = 0;
  let confirmedWithCapacity = 0;
  let unlimitedEvents = 0;

  const dashboardEvents: DashboardEventRow[] = eventRows.map((event) => {
    const stats = statsByEvent.get(event.id) ?? { confirmed: 0, cancelled: 0, total: 0 };
    confirmedBookings += stats.confirmed;
    cancelledBookings += stats.cancelled;
    if (isEventPast(event.startsAt)) past += 1;
    else upcoming += 1;
    if (event.capacity === null) {
      unlimitedEvents += 1;
    } else {
      capacityTotal += event.capacity;
      confirmedWithCapacity += stats.confirmed;
    }
    return {
      ...event,
      confirmed: stats.confirmed,
      cancelled: stats.cancelled,
      totalBookings: stats.total,
      available: availableSeats(stats.confirmed, event.capacity),
      occupancyPercent: occupancyPercent(stats.confirmed, event.capacity),
    };
  });

  return {
    metrics: {
      events: { total: eventRows.length, upcoming, past },
      bookings: {
        confirmed: confirmedBookings,
        cancelled: cancelledBookings,
        total: confirmedBookings + cancelledBookings,
      },
      occupancy: {
        percent: capacityTotal > 0 ? Math.min(100, Math.round((confirmedWithCapacity / capacityTotal) * 100)) : null,
        confirmedWithCapacity,
        capacityTotal,
        unlimitedEvents,
      },
    },
    events: dashboardEvents,
  };
}

export async function createBookingAction(
  _prev: BookingFormState,
  formData: FormData,
): Promise<BookingFormState> {
  const eventId = formData.get('eventId');
  if (typeof eventId !== 'string' || !eventId.trim()) {
    return { ok: false, message: 'Falta el evento a reservar.' };
  }

  const result = await createBooking(eventId.trim());
  if (!result.ok) return { ok: false, code: result.code, message: result.message };

  revalidatePath('/');
  revalidatePath('/account');
  revalidatePath('/panel');
  return { ok: true, booking: result.booking };
}

export async function cancelBookingAction(
  _prev: BookingFormState,
  formData: FormData,
): Promise<BookingFormState> {
  const bookingId = formData.get('bookingId');
  if (typeof bookingId !== 'string' || !bookingId.trim()) {
    return { ok: false, message: 'Falta la reserva a cancelar.' };
  }

  const result = await cancelBooking(bookingId.trim());
  if (!result.ok) return { ok: false, code: result.code, message: result.message };

  revalidatePath('/');
  revalidatePath('/account');
  revalidatePath('/panel');
  return { ok: true, booking: result.booking };
}

/** KPIs globales de todos los eventos gestionados, agregados en SQL. */
export async function getOrganizerMetrics(): Promise<OrganizerMetrics> {
  const authz = await requirePermission('event:create');
  if (!authz.ok) return emptyOrganizerMetrics();

  const scope = authz.user.role === 'admin' ? undefined : eq(events.organizerId, authz.user.id);
  const now = Date.now();

  const [eventAgg] = await db
    .select({
      total: count(),
      upcoming: sql<number>`coalesce(sum(case when ${events.startsAt} >= ${now} then 1 else 0 end), 0)`,
      past: sql<number>`coalesce(sum(case when ${events.startsAt} < ${now} then 1 else 0 end), 0)`,
      capacityTotal: sql<number>`coalesce(sum(case when ${events.capacity} is not null then ${events.capacity} else 0 end), 0)`,
      unlimitedEvents: sql<number>`coalesce(sum(case when ${events.capacity} is null then 1 else 0 end), 0)`,
    })
    .from(events)
    .where(scope);

  const [bookingAgg] = await db
    .select({
      confirmed: sql<number>`coalesce(sum(case when ${bookings.status} = 'confirmed' then 1 else 0 end), 0)`,
      cancelled: sql<number>`coalesce(sum(case when ${bookings.status} = 'cancelled' then 1 else 0 end), 0)`,
      confirmedWithCapacity: sql<number>`coalesce(sum(case when ${bookings.status} = 'confirmed' and ${events.capacity} is not null then 1 else 0 end), 0)`,
    })
    .from(bookings)
    .innerJoin(events, eq(bookings.eventId, events.id))
    .where(scope);

  const totalEvents = Number(eventAgg?.total ?? 0);
  const upcoming = Number(eventAgg?.upcoming ?? 0);
  const past = Number(eventAgg?.past ?? 0);
  const capacityTotal = Number(eventAgg?.capacityTotal ?? 0);
  const unlimitedEvents = Number(eventAgg?.unlimitedEvents ?? 0);
  const confirmed = Number(bookingAgg?.confirmed ?? 0);
  const cancelled = Number(bookingAgg?.cancelled ?? 0);
  const confirmedWithCapacity = Number(bookingAgg?.confirmedWithCapacity ?? 0);

  return {
    events: { total: totalEvents, upcoming, past },
    bookings: { confirmed, cancelled, total: confirmed + cancelled },
    occupancy: {
      percent:
        capacityTotal > 0
          ? Math.min(100, Math.round((confirmedWithCapacity / capacityTotal) * 100))
          : null,
      confirmedWithCapacity,
      capacityTotal,
      unlimitedEvents,
    },
  };
}

/** Página de eventos gestionados (10 por defecto) con las stats de cada fila. */
export async function getOrganizerEventsPage(
  params: { page?: number; pageSize?: number } = {},
): Promise<OrganizerEventsPageResult> {
  const rawPageSize = params.pageSize ?? 10;
  const pageSize = Number.isFinite(rawPageSize)
    ? Math.min(Math.max(Math.trunc(rawPageSize), 1), 50)
    : 10;
  const rawPage = params.page ?? 1;
  const requestedPage = Number.isFinite(rawPage) ? Math.trunc(rawPage) : 1;

  const authz = await requirePermission('event:create');
  if (!authz.ok) {
    return { events: [], page: 1, pageSize, total: 0, totalPages: 1 };
  }

  const scope = authz.user.role === 'admin' ? undefined : eq(events.organizerId, authz.user.id);
  const [totalRow] = await db.select({ total: count() }).from(events).where(scope);
  const total = Number(totalRow?.total ?? 0);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(requestedPage, 1), totalPages);

  const rows = await db
    .select({
      id: events.id,
      slug: events.slug,
      title: events.title,
      startsAt: events.startsAt,
      endsAt: events.endsAt,
      location: events.location,
      capacity: events.capacity,
    })
    .from(events)
    .where(scope)
    .orderBy(asc(events.startsAt), asc(events.id))
    .limit(pageSize)
    .offset((page - 1) * pageSize);

  const ids = rows.map((row) => row.id);
  const statsByEvent = new Map<string, { confirmed: number; cancelled: number; total: number }>();
  for (const id of ids) statsByEvent.set(id, { confirmed: 0, cancelled: 0, total: 0 });

  if (ids.length > 0) {
    const grouped = await db
      .select({ eventId: bookings.eventId, status: bookings.status, total: count() })
      .from(bookings)
      .where(inArray(bookings.eventId, ids))
      .groupBy(bookings.eventId, bookings.status);
    for (const row of grouped) {
      const stats = statsByEvent.get(row.eventId);
      if (!stats) continue;
      const amount = Number(row.total);
      stats.total += amount;
      if (row.status === 'confirmed') stats.confirmed += amount;
      else if (row.status === 'cancelled') stats.cancelled += amount;
    }
  }

  return {
    events: rows.map((event) => {
      const stats = statsByEvent.get(event.id) ?? { confirmed: 0, cancelled: 0, total: 0 };
      return {
        ...event,
        confirmed: stats.confirmed,
        cancelled: stats.cancelled,
        totalBookings: stats.total,
        available: availableSeats(stats.confirmed, event.capacity),
        occupancyPercent: occupancyPercent(stats.confirmed, event.capacity),
      };
    }),
    page,
    pageSize,
    total,
    totalPages,
  };
}
