import { describe, expect, it } from 'vitest';

import { buildAttendanceBoard } from './attendance';

const event = {
  id: 'evt_1',
  slug: 'demo-night',
  title: 'Demo Night',
  startsAt: new Date('2026-12-18T10:00:00.000Z'),
  endsAt: new Date('2026-12-18T12:00:00.000Z'),
  location: 'La Habana',
};

const rows = [
  {
    bookingId: 'b1',
    attendeeName: 'Ana',
    attendeeEmail: 'ana@example.com',
    status: 'confirmed' as const,
    checkedInAt: new Date('2026-12-18T10:05:00.000Z'),
  },
  {
    bookingId: 'b2',
    attendeeName: null,
    attendeeEmail: 'luis@example.com',
    status: 'confirmed' as const,
    checkedInAt: null,
  },
  {
    bookingId: 'b3',
    attendeeName: 'Cancelada',
    attendeeEmail: 'c@example.com',
    status: 'cancelled' as const,
    checkedInAt: null,
  },
];

describe('snapshot de asistencia', () => {
  it('cuenta reservados, presentes, ausentes y porcentaje sólo con confirmadas', () => {
    const board = buildAttendanceBoard({
      event,
      bookings: rows,
      now: new Date('2026-12-18T10:30:00.000Z'),
    });

    expect(board.event).toEqual({
      id: event.id,
      slug: event.slug,
      title: event.title,
      startsAt: event.startsAt.toISOString(),
      endsAt: event.endsAt?.toISOString() ?? null,
      location: event.location,
    });
    expect(board.counts).toEqual({
      reserved: 2,
      present: 1,
      absent: 1,
      cancelled: 1,
      attendancePercent: 50,
    });
    expect(board.window).toEqual({
      state: 'open',
      opensAt: '2026-12-18T10:00:00.000Z',
      closesAt: '2026-12-18T12:00:00.000Z',
    });
    expect(board.bookings).toEqual([
      {
        bookingId: 'b1',
        attendeeName: 'Ana',
        attendeeEmail: 'ana@example.com',
        status: 'confirmed',
        checkedInAt: '2026-12-18T10:05:00.000Z',
      },
      {
        bookingId: 'b2',
        attendeeName: '',
        attendeeEmail: 'luis@example.com',
        status: 'confirmed',
        checkedInAt: null,
      },
      {
        bookingId: 'b3',
        attendeeName: 'Cancelada',
        attendeeEmail: 'c@example.com',
        status: 'cancelled',
        checkedInAt: null,
      },
    ]);
  });

  it('no cuenta como presente una cancelada con check-in residual', () => {
    const board = buildAttendanceBoard({
      event,
      bookings: [
        {
          bookingId: 'b4',
          attendeeName: 'Residual',
          attendeeEmail: 'r@example.com',
          status: 'cancelled',
          checkedInAt: new Date('2026-12-18T10:01:00.000Z'),
        },
      ],
      now: new Date('2026-12-18T10:30:00.000Z'),
    });

    expect(board.counts).toEqual({
      reserved: 0,
      present: 0,
      absent: 0,
      cancelled: 1,
      attendancePercent: null,
    });
  });

  it('sin reservas el porcentaje es null', () => {
    const board = buildAttendanceBoard({ event, bookings: [], now: event.startsAt });
    expect(board.counts.attendancePercent).toBeNull();
    expect(board.window.state).toBe('open');
  });

  it('refleja los estados not_started y closed de la ventana', () => {
    const before = buildAttendanceBoard({
      event,
      bookings: rows,
      now: new Date('2026-12-18T09:00:00.000Z'),
    });
    const after = buildAttendanceBoard({
      event,
      bookings: rows,
      now: new Date('2026-12-18T13:00:00.000Z'),
    });
    expect(before.window.state).toBe('not_started');
    expect(after.window.state).toBe('closed');
  });

  it('sin endsAt cierra al final del día UTC', () => {
    const board = buildAttendanceBoard({
      event: { ...event, endsAt: null },
      bookings: [],
      now: new Date('2026-12-19T00:00:00.000Z'),
    });
    expect(board.window.closesAt).toBe('2026-12-18T23:59:59.999Z');
    expect(board.window.state).toBe('closed');
  });

  it('redondea el porcentaje de asistencia', () => {
    const board = buildAttendanceBoard({
      event,
      bookings: [
        { bookingId: 'a', attendeeName: 'A', attendeeEmail: 'a@x.com', status: 'confirmed', checkedInAt: new Date() },
        { bookingId: 'b', attendeeName: 'B', attendeeEmail: 'b@x.com', status: 'confirmed', checkedInAt: new Date() },
        { bookingId: 'c', attendeeName: 'C', attendeeEmail: 'c@x.com', status: 'confirmed', checkedInAt: null },
      ],
      now: event.startsAt,
    });
    expect(board.counts.attendancePercent).toBe(67);
  });
});
