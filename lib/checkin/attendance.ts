import { getCheckInAvailability, getCheckInWindow, type CheckInAvailability } from './window';

export type AttendanceBookingStatus = 'confirmed' | 'cancelled';

export type AttendanceBookingRow = {
  bookingId: string;
  attendeeName: string | null;
  attendeeEmail: string;
  status: AttendanceBookingStatus;
  checkedInAt: Date | null;
};

export type AttendanceEvent = {
  id: string;
  slug: string;
  title: string;
  startsAt: Date;
  endsAt: Date | null;
  location: string;
};

export type AttendanceBoardBooking = {
  bookingId: string;
  attendeeName: string;
  attendeeEmail: string;
  status: AttendanceBookingStatus;
  checkedInAt: string | null;
};

export type EventAttendance = {
  event: {
    id: string;
    slug: string;
    title: string;
    startsAt: string;
    endsAt: string | null;
    location: string;
  };
  counts: {
    reserved: number;
    present: number;
    absent: number;
    cancelled: number;
    attendancePercent: number | null;
  };
  window: {
    state: CheckInAvailability;
    opensAt: string;
    closesAt: string;
  };
  bookings: AttendanceBoardBooking[];
};

/** Snapshot serializable del tablero; se recalcula en cada tick del SSE. */
export function buildAttendanceBoard(input: {
  event: AttendanceEvent;
  bookings: readonly AttendanceBookingRow[];
  now?: Date;
}): EventAttendance {
  const { event, bookings } = input;
  const now = input.now ?? new Date();
  const confirmed = bookings.filter((row) => row.status === 'confirmed');
  const reserved = confirmed.length;
  const present = confirmed.filter((row) => row.checkedInAt !== null).length;
  const cancelled = bookings.length - reserved;
  const window = getCheckInWindow(event.startsAt, event.endsAt);

  return {
    event: {
      id: event.id,
      slug: event.slug,
      title: event.title,
      startsAt: event.startsAt.toISOString(),
      endsAt: event.endsAt?.toISOString() ?? null,
      location: event.location,
    },
    counts: {
      reserved,
      present,
      absent: reserved - present,
      cancelled,
      attendancePercent: reserved > 0 ? Math.round((present / reserved) * 100) : null,
    },
    window: {
      state: getCheckInAvailability(event.startsAt, event.endsAt, now),
      opensAt: window.opensAt.toISOString(),
      closesAt: window.closesAt.toISOString(),
    },
    bookings: bookings.map((row) => ({
      bookingId: row.bookingId,
      attendeeName: row.attendeeName ?? '',
      attendeeEmail: row.attendeeEmail,
      status: row.status,
      checkedInAt: row.checkedInAt?.toISOString() ?? null,
    })),
  };
}
