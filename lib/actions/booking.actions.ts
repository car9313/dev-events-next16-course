'use server';

import { eq, sql } from 'drizzle-orm';

import { normalizeEmail } from '../auth/email';
import { requirePermission } from '../auth/guards';
import { db } from '../db/client';
import { bookings, events } from '../db/schema';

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
