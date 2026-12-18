'use server';

import { and, asc, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';

import { normalizeEmail } from '../auth/email';
import { requirePermission } from '../auth/guards';
import { can } from '../auth/permissions';
import type { AuthUser } from '../auth/session';
import {
  buildAttendanceBoard,
  type AttendanceBookingRow,
  type EventAttendance,
} from '../checkin/attendance';
import { verifyCheckInToken } from '../checkin/token';
import { getCheckInAvailability } from '../checkin/window';
import { db } from '../db/client';
import { bookings, checkIns, events, users } from '../db/schema';

export type CheckInFailureCode =
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'EVENT_NOT_FOUND'
  | 'INVALID_TOKEN'
  | 'WRONG_EVENT'
  | 'INVALID_EMAIL'
  | 'BOOKING_NOT_FOUND'
  | 'BOOKING_CANCELLED'
  | 'CHECKIN_NOT_STARTED'
  | 'CHECKIN_CLOSED'
  | 'CHECKIN_FAILED';

export type CheckInSuccess = {
  ok: true;
  alreadyCheckedIn: boolean;
  checkIn: {
    bookingId: string;
    attendeeName: string;
    attendeeEmail: string;
    checkedInAt: string;
    checkedInBy: string;
  };
};

export type CheckInFailure = {
  ok: false;
  status: number;
  code: CheckInFailureCode;
  message: string;
};

export type CheckInResult = CheckInSuccess | CheckInFailure;

export type AttendanceFailureCode =
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'EVENT_NOT_FOUND';

export type AttendanceFailure = {
  ok: false;
  status: number;
  code: AttendanceFailureCode;
  message: string;
};

export type EventAttendanceResult =
  | { ok: true; data: EventAttendance }
  | AttendanceFailure;

type EventRow = {
  id: string;
  slug: string;
  title: string;
  startsAt: Date;
  endsAt: Date | null;
  location: string;
  organizerId: string;
};

type AuthorizedEvent = {
  ok: true;
  user: AuthUser;
  event: EventRow;
};

type AuthorizeEventFailure = { ok: false } & CheckInFailure;

function failure(
  status: number,
  code: CheckInFailureCode,
  message: string,
): AuthorizeEventFailure {
  return { ok: false, status, code, message };
}

function authFailure(code: 'UNAUTHENTICATED' | 'FORBIDDEN'): AuthorizeEventFailure {
  return code === 'UNAUTHENTICATED'
    ? failure(401, code, 'Necesitás iniciar sesión.')
    : failure(403, code, 'No tenés permiso para realizar esta acción.');
}

/** Autoriza el check-in/asistencia: permiso + evento existente + dueño o admin. */
async function authorizeEvent(eventId: string): Promise<AuthorizedEvent | AuthorizeEventFailure> {
  const authz = await requirePermission('attendance:checkin');
  if (!authz.ok) return authFailure(authz.code);
  if (typeof eventId !== 'string' || !eventId.trim()) {
    return failure(404, 'EVENT_NOT_FOUND', 'El evento no existe.');
  }

  const [event] = await db
    .select({
      id: events.id,
      slug: events.slug,
      title: events.title,
      startsAt: events.startsAt,
      endsAt: events.endsAt,
      location: events.location,
      organizerId: events.organizerId,
    })
    .from(events)
    .where(eq(events.id, eventId))
    .limit(1);
  if (!event) return failure(404, 'EVENT_NOT_FOUND', 'El evento no existe.');

  if (!can(authz.user.role, 'event:manage:any') && event.organizerId !== authz.user.id) {
    return failure(403, 'FORBIDDEN', 'No podés hacer check-in en este evento.');
  }
  return { ok: true, user: authz.user, event };
}

function revalidateAttendance(eventId: string) {
  revalidatePath(`/panel/events/${eventId}`);
  revalidatePath(`/panel/events/${eventId}/asistencia`);
  revalidatePath('/account');
}

type ExistingBooking = {
  id: string;
  eventId: string;
  attendeeEmail: string;
  status: 'confirmed' | 'cancelled';
};

async function performCheckIn(
  user: AuthUser,
  event: EventRow,
  booking: ExistingBooking,
): Promise<CheckInResult> {
  if (booking.eventId !== event.id) {
    return failure(409, 'WRONG_EVENT', 'Este QR pertenece a otro evento.');
  }
  if (booking.status !== 'confirmed') {
    return failure(409, 'BOOKING_CANCELLED', 'La reserva fue cancelada.');
  }

  const availability = getCheckInAvailability(event.startsAt, event.endsAt, new Date());
  if (availability === 'not_started') {
    return failure(409, 'CHECKIN_NOT_STARTED', 'El check-in abre cuando empieza el evento.');
  }
  if (availability === 'closed') {
    return failure(409, 'CHECKIN_CLOSED', 'El check-in de este evento ya cerró.');
  }

  const inserted = await db
    .insert(checkIns)
    .values({
      id: crypto.randomUUID(),
      bookingId: booking.id,
      checkedInAt: new Date(),
      checkedInBy: user.id,
    })
    .onConflictDoNothing({ target: checkIns.bookingId })
    .returning({ id: checkIns.id });

  const [row] = await db
    .select({
      checkedInAt: checkIns.checkedInAt,
      checkedInBy: checkIns.checkedInBy,
      attendeeName: users.name,
    })
    .from(checkIns)
    .innerJoin(bookings, eq(checkIns.bookingId, bookings.id))
    .leftJoin(users, eq(bookings.userId, users.id))
    .where(eq(checkIns.bookingId, booking.id))
    .limit(1);
  if (!row) {
    return failure(500, 'CHECKIN_FAILED', 'No se pudo registrar el check-in.');
  }

  return {
    ok: true,
    alreadyCheckedIn: inserted.length === 0,
    checkIn: {
      bookingId: booking.id,
      attendeeName: row.attendeeName ?? '',
      attendeeEmail: booking.attendeeEmail,
      checkedInAt: row.checkedInAt.toISOString(),
      checkedInBy: row.checkedInBy,
    },
  };
}

async function findBookingByTokenOrEmail(
  where: ReturnType<typeof and> | ReturnType<typeof eq>,
): Promise<ExistingBooking | null> {
  const [booking] = await db
    .select({
      id: bookings.id,
      eventId: bookings.eventId,
      attendeeEmail: bookings.attendeeEmail,
      status: bookings.status,
    })
    .from(bookings)
    .where(where)
    .limit(1);
  return booking ?? null;
}

/** Check-in escaneando un QR firmado (o pegado) para el evento indicado. */
export async function checkInByToken(eventId: string, token: string): Promise<CheckInResult> {
  const authz = await authorizeEvent(eventId);
  if (!authz.ok) return authz;

  const verified = verifyCheckInToken(token, eventId);
  if (!verified.ok) {
    return verified.reason === 'wrong_event'
      ? failure(409, 'WRONG_EVENT', 'Este QR pertenece a otro evento.')
      : failure(400, 'INVALID_TOKEN', 'El código QR no es válido.');
  }

  const booking = await findBookingByTokenOrEmail(eq(bookings.id, verified.payload.bookingId));
  if (!booking) return failure(404, 'BOOKING_NOT_FOUND', 'La reserva no existe.');

  const result = await performCheckIn(authz.user, authz.event, booking);
  if (result.ok) revalidateAttendance(eventId);
  return result;
}

/** Fallback manual: busca la reserva confirmada del evento por email. */
export async function checkInByEmail(eventId: string, rawEmail: string): Promise<CheckInResult> {
  const authz = await authorizeEvent(eventId);
  if (!authz.ok) return authz;

  const email = normalizeEmail(typeof rawEmail === 'string' ? rawEmail : '');
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return failure(400, 'INVALID_EMAIL', 'Ingresá un email válido.');
  }

  const booking = await findBookingByTokenOrEmail(
    and(eq(bookings.eventId, eventId), eq(bookings.attendeeEmail, email)),
  );
  if (!booking) {
    return failure(404, 'BOOKING_NOT_FOUND', 'No hay una reserva con ese email en este evento.');
  }

  const result = await performCheckIn(authz.user, authz.event, booking);
  if (result.ok) revalidateAttendance(eventId);
  return result;
}

async function fetchAttendanceRows(eventId: string): Promise<AttendanceBookingRow[]> {
  return db
    .select({
      bookingId: bookings.id,
      attendeeName: users.name,
      attendeeEmail: bookings.attendeeEmail,
      status: bookings.status,
      checkedInAt: checkIns.checkedInAt,
    })
    .from(bookings)
    .leftJoin(users, eq(bookings.userId, users.id))
    .leftJoin(checkIns, eq(checkIns.bookingId, bookings.id))
    .where(eq(bookings.eventId, eventId))
    .orderBy(asc(bookings.createdAt), asc(bookings.id));
}

/** Snapshot actual del tablero de asistencia (lo usan la página y el SSE). */
export async function getEventAttendance(eventId: string): Promise<EventAttendanceResult> {
  const authz = await authorizeEvent(eventId);
  if (!authz.ok) {
    return {
      ok: false,
      status: authz.status,
      code: authz.code as AttendanceFailureCode,
      message: authz.message,
    };
  }

  const rows = await fetchAttendanceRows(authz.event.id);
  return {
    ok: true,
    data: buildAttendanceBoard({ event: authz.event, bookings: rows }),
  };
}
