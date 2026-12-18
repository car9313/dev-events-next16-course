import { eq } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/libsql/migrator';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.TURSO_DATABASE_URL = 'file::memory:';
});

vi.mock('next/navigation', () => ({ redirect: vi.fn() }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

type TestUser = {
  id: string;
  email: string;
  name: string;
  role: 'attendee' | 'organizer' | 'admin';
};

const authState = vi.hoisted(() => ({
  user: null as TestUser | null,
  queue: [] as (TestUser | null)[],
}));

vi.mock('../auth/guards', async () => {
  const { can } = await vi.importActual<typeof import('../auth/permissions')>('../auth/permissions');
  return {
    requirePermission: vi.fn(async (permission: Parameters<typeof can>[1]) => {
      const user = authState.queue.length > 0 ? authState.queue.shift()! : authState.user;
      if (!user) return { ok: false, code: 'UNAUTHENTICATED' };
      if (!can(user.role, permission)) return { ok: false, code: 'FORBIDDEN' };
      return { ok: true, user };
    }),
    requireUser: vi.fn(async () => {
      if (!authState.user) return { ok: false, code: 'UNAUTHENTICATED' };
      return { ok: true, user: authState.user };
    }),
  };
});

import {
  cancelBooking,
  createBooking,
  exportEventBookingsCsv,
  getConfirmedBookingCount,
  getConfirmedBookingCounts,
  getEventManagement,
  getMyBookingForEvent,
  getMyBookings,
  getOrganizerDashboard,
  getOrganizerEventsPage,
  getOrganizerMetrics,
} from './booking.actions';
import { db } from '../db/client';
import { auditLog, bookings, checkIns, events, roleRequests, users } from '../db/schema';

const ATTENDEE: TestUser = {
  id: 'usr_attendee',
  email: 'attendee@example.com',
  name: 'Asistente Uno',
  role: 'attendee',
};
const ATTENDEE_TWO: TestUser = {
  id: 'usr_attendee_2',
  email: 'attendee2@example.com',
  name: 'Asistente Dos',
  role: 'attendee',
};
const ORGANIZER: TestUser = {
  id: 'usr_organizer',
  email: 'organizer@example.com',
  name: 'Organizador Uno',
  role: 'organizer',
};
const ADMIN: TestUser = {
  id: 'usr_admin',
  email: 'admin@example.com',
  name: 'Admin Uno',
  role: 'admin',
};

function setUser(user: TestUser | null) {
  authState.user = user;
}

function queueUsers(...list: (TestUser | null)[]) {
  authState.queue.push(...list);
}

type EventOptions = {
  id?: string;
  startsAt?: Date;
  capacity?: number | null;
  organizerId?: string;
  title?: string;
  slug?: string;
};

async function insertEvent(options: EventOptions = {}): Promise<string> {
  const id = options.id ?? crypto.randomUUID();
  await db.insert(events).values({
    id,
    slug: options.slug ?? `evento-${id}`,
    title: options.title ?? 'Evento de prueba',
    description: 'Descripción del evento',
    overview: 'Resumen del evento',
    imageUrl: '/images/event1.png',
    venue: 'Auditorio',
    location: 'Buenos Aires',
    startsAt: options.startsAt ?? futureDate(),
    endsAt: null,
    mode: 'Presencial',
    audience: 'Developers',
    capacity: options.capacity === undefined ? 10 : options.capacity,
    organizerId: options.organizerId ?? ORGANIZER.id,
  });
  return id;
}

const DAY = 24 * 60 * 60 * 1000;

function futureDate(): Date {
  return new Date(Date.now() + 1000 * 60 * 60 * 24 * 30);
}

function pastDate(): Date {
  return new Date(Date.now() - 1000 * 60 * 60 * 24);
}

beforeAll(async () => {
  await migrate(db, { migrationsFolder: './drizzle' });
});

afterAll(() => {
  const client = (db as typeof db & { $client: { close: () => void } }).$client;
  client.close();
});

beforeEach(async () => {
  authState.user = ATTENDEE;
  authState.queue = [];
  await db.delete(checkIns);
  await db.delete(bookings);
  await db.delete(auditLog);
  await db.delete(roleRequests);
  await db.delete(events);
  await db.delete(users);
  await db.insert(users).values([ATTENDEE, ATTENDEE_TWO, ORGANIZER, ADMIN]);
});

async function bookingRows(eventId?: string) {
  if (eventId) return db.select().from(bookings).where(eq(bookings.eventId, eventId));
  return db.select().from(bookings);
}

describe('createBooking', () => {
  it('crea una reserva confirmada con el email normalizado y el user_id de la sesión', async () => {
    const eventId = await insertEvent();
    setUser({ ...ATTENDEE, email: '  Attendee@Example.COM ' });

    const result = await createBooking(eventId);

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.message);
    expect(result.booking).toMatchObject({
      eventId,
      attendeeEmail: 'attendee@example.com',
      userId: ATTENDEE.id,
      status: 'confirmed',
    });

    const rows = await bookingRows(eventId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      attendeeEmail: 'attendee@example.com',
      userId: ATTENDEE.id,
      status: 'confirmed',
    });
  });

  it('rechaza sin sesión con 401 y no crea filas', async () => {
    const eventId = await insertEvent();
    setUser(null);

    const result = await createBooking(eventId);

    expect(result).toMatchObject({ ok: false, status: 401, code: 'UNAUTHENTICATED' });
    expect(await bookingRows()).toHaveLength(0);
  });

  it('devuelve 404 si el evento no existe', async () => {
    const result = await createBooking('evt_no_existe');
    expect(result).toMatchObject({ ok: false, status: 404, code: 'EVENT_NOT_FOUND' });
    expect(await bookingRows()).toHaveLength(0);
  });

  it('rechaza un evento ya pasado con EVENT_PAST', async () => {
    const eventId = await insertEvent({ startsAt: pastDate() });

    const result = await createBooking(eventId);

    expect(result).toMatchObject({ ok: false, status: 409, code: 'EVENT_PAST' });
    expect(await bookingRows()).toHaveLength(0);
  });

  it('rechaza una segunda reserva confirmada con ALREADY_BOOKED sin segunda fila', async () => {
    const eventId = await insertEvent();

    const first = await createBooking(eventId);
    const second = await createBooking(eventId);

    expect(first.ok).toBe(true);
    expect(second).toMatchObject({ ok: false, status: 409, code: 'ALREADY_BOOKED' });
    expect(await bookingRows(eventId)).toHaveLength(1);
  });

  it('con capacity null permite reservar a varios usuarios sin límite', async () => {
    const eventId = await insertEvent({ capacity: null });

    setUser(ATTENDEE);
    const first = await createBooking(eventId);
    setUser(ATTENDEE_TWO);
    const second = await createBooking(eventId);

    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    const rows = await bookingRows(eventId);
    expect(rows).toHaveLength(2);
    expect(rows.every((row) => row.status === 'confirmed')).toBe(true);
  });

  it('rechaza con EVENT_FULL cuando el cupo está lleno', async () => {
    const eventId = await insertEvent({ capacity: 1 });

    setUser(ATTENDEE);
    const first = await createBooking(eventId);
    setUser(ATTENDEE_TWO);
    const second = await createBooking(eventId);

    expect(first.ok).toBe(true);
    expect(second).toMatchObject({ ok: false, status: 409, code: 'EVENT_FULL' });
    const rows = await bookingRows(eventId);
    expect(rows).toHaveLength(1);
    expect(rows[0].attendeeEmail).toBe(ATTENDEE.email);
  });

  it('en una carrera por el último lugar una gana y la otra recibe EVENT_FULL', async () => {
    const eventId = await insertEvent({ capacity: 1 });
    queueUsers(ATTENDEE, ATTENDEE_TWO);

    const results = await Promise.all([createBooking(eventId), createBooking(eventId)]);

    const outcomes = results
      .map((result) => (result.ok ? 'ok' : result.code))
      .sort();
    expect(outcomes).toEqual(['EVENT_FULL', 'ok']);
    const rows = await bookingRows(eventId);
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe('confirmed');
  });

  it('en una carrera del mismo usuario por el mismo evento solo queda una reserva', async () => {
    const eventId = await insertEvent({ capacity: 5 });
    queueUsers(ATTENDEE, ATTENDEE);

    const results = await Promise.all([createBooking(eventId), createBooking(eventId)]);

    const outcomes = results
      .map((result) => (result.ok ? 'ok' : result.code))
      .sort();
    expect(outcomes).toEqual(['ALREADY_BOOKED', 'ok']);
    expect(await bookingRows(eventId)).toHaveLength(1);
  });

  it('solo un attendee puede reservar: organizer y admin reciben 403 sin crear filas', async () => {
    const eventId = await insertEvent();

    for (const user of [ORGANIZER, ADMIN]) {
      setUser(user);
      await expect(createBooking(eventId)).resolves.toMatchObject({
        ok: false,
        status: 403,
        code: 'FORBIDDEN',
      });
    }
    expect(await bookingRows(eventId)).toHaveLength(0);
  });
});

describe('cancelBooking', () => {
  async function reserveAs(user: TestUser, eventId: string) {
    setUser(user);
    const result = await createBooking(eventId);
    if (!result.ok) throw new Error(result.message);
    return result.booking;
  }

  it('cancela la reserva propia confirmada y libera el cupo', async () => {
    const eventId = await insertEvent({ capacity: 1 });
    const booking = await reserveAs(ATTENDEE, eventId);

    const cancelled = await cancelBooking(booking.id);

    expect(cancelled.ok).toBe(true);
    if (!cancelled.ok) throw new Error(cancelled.message);
    expect(cancelled.booking.status).toBe('cancelled');
    const [row] = await bookingRows(eventId);
    expect(row.status).toBe('cancelled');

    setUser(ATTENDEE_TWO);
    const other = await createBooking(eventId);
    expect(other.ok).toBe(true);
  });

  it('rechaza cancelar una reserva ajena con 403 y no la cambia', async () => {
    const eventId = await insertEvent();
    const booking = await reserveAs(ATTENDEE, eventId);
    setUser(ATTENDEE_TWO);

    const result = await cancelBooking(booking.id);

    expect(result).toMatchObject({ ok: false, status: 403, code: 'FORBIDDEN' });
    const [row] = await bookingRows(eventId);
    expect(row.status).toBe('confirmed');
  });

  it('el admin no cancela reservas ajenas', async () => {
    const eventId = await insertEvent();
    const booking = await reserveAs(ATTENDEE, eventId);
    setUser(ADMIN);

    const result = await cancelBooking(booking.id);

    expect(result).toMatchObject({ ok: false, status: 403, code: 'FORBIDDEN' });
    const [row] = await bookingRows(eventId);
    expect(row.status).toBe('confirmed');
  });

  it('devuelve 404 si no existe, 409 si ya estaba cancelada y 401 sin sesión', async () => {
    const eventId = await insertEvent();
    const booking = await reserveAs(ATTENDEE, eventId);
    await cancelBooking(booking.id);

    await expect(cancelBooking('bkg_no_existe')).resolves.toMatchObject({
      ok: false,
      status: 404,
      code: 'BOOKING_NOT_FOUND',
    });
    await expect(cancelBooking(booking.id)).resolves.toMatchObject({
      ok: false,
      status: 409,
      code: 'BOOKING_ALREADY_CANCELLED',
    });

    setUser(null);
    await expect(cancelBooking(booking.id)).resolves.toMatchObject({
      ok: false,
      status: 401,
      code: 'UNAUTHENTICATED',
    });
  });

  it('no permite cancelar si el evento ya pasó (CANCEL_NOT_ALLOWED)', async () => {
    const eventId = await insertEvent();
    const booking = await reserveAs(ATTENDEE, eventId);
    await db.update(events).set({ startsAt: pastDate() }).where(eq(events.id, eventId));

    const result = await cancelBooking(booking.id);

    expect(result).toMatchObject({ ok: false, status: 409, code: 'CANCEL_NOT_ALLOWED' });
    const [row] = await bookingRows(eventId);
    expect(row.status).toBe('confirmed');
  });

  it('organizer y admin no pueden cancelar ni una reserva histórica propia (403)', async () => {
    const eventId = await insertEvent({ capacity: 5 });

    for (const user of [ORGANIZER, ADMIN]) {
      const bookingId = await insertBookingRow({
        eventId,
        userId: user.id,
        email: user.email,
        createdAt: new Date(),
      });
      setUser(user);

      await expect(cancelBooking(bookingId)).resolves.toMatchObject({
        ok: false,
        status: 403,
        code: 'FORBIDDEN',
      });
      const [row] = await db.select().from(bookings).where(eq(bookings.id, bookingId));
      expect(row.status).toBe('confirmed');
    }
  });

  it('rebook tras cancelar reactiva la misma fila y mantiene un solo registro', async () => {
    const eventId = await insertEvent({ capacity: 5 });
    const booking = await reserveAs(ATTENDEE, eventId);
    await cancelBooking(booking.id);

    const rebooked = await createBooking(eventId);

    expect(rebooked.ok).toBe(true);
    if (!rebooked.ok) throw new Error(rebooked.message);
    expect(rebooked.booking.id).toBe(booking.id);
    expect(rebooked.booking.status).toBe('confirmed');
    expect(rebooked.booking.userId).toBe(ATTENDEE.id);
    const rows = await bookingRows(eventId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: booking.id, status: 'confirmed' });
  });

  it('rebook falla con EVENT_FULL si el evento se llenó mientras tanto', async () => {
    const eventId = await insertEvent({ capacity: 1 });
    const booking = await reserveAs(ATTENDEE, eventId);
    await cancelBooking(booking.id);
    await reserveAs(ATTENDEE_TWO, eventId);

    setUser(ATTENDEE);
    const rebooked = await createBooking(eventId);

    expect(rebooked).toMatchObject({ ok: false, status: 409, code: 'EVENT_FULL' });
    const rows = await bookingRows(eventId);
    expect(rows).toHaveLength(2);
    expect(rows.find((row) => row.id === booking.id)?.status).toBe('cancelled');
  });
});

describe('lecturas y contadores de reservas', () => {
  async function reserveAs(user: TestUser, eventId: string) {
    setUser(user);
    const result = await createBooking(eventId);
    if (!result.ok) throw new Error(result.message);
    return result.booking;
  }

  it('getConfirmedBookingCount y Counts cuentan solo las confirmadas', async () => {
    const eventA = await insertEvent({ capacity: 10 });
    const eventB = await insertEvent({ capacity: 10 });
    await reserveAs(ATTENDEE, eventA);
    await reserveAs(ATTENDEE_TWO, eventA);
    await insertBookingRow({
      eventId: eventA,
      userId: ORGANIZER.id,
      email: ORGANIZER.email,
      status: 'cancelled',
      createdAt: new Date('2027-01-01T10:00:00Z'),
    });

    expect(await getConfirmedBookingCount(eventA)).toBe(2);
    expect(await getConfirmedBookingCount(eventB)).toBe(0);
    expect(await getConfirmedBookingCounts([eventA, eventB, 'evt_none'])).toEqual({
      [eventA]: 2,
      [eventB]: 0,
      evt_none: 0,
    });
    expect(await getConfirmedBookingCounts([])).toEqual({});
  });

  it('getMyBookings devuelve solo las propias con los datos del evento y orden por inicio', async () => {
    const laterEvent = await insertEvent({
      title: 'Evento más lejano',
      startsAt: new Date(Date.now() + 1000 * 60 * 60 * 24 * 60),
    });
    const soonerEvent = await insertEvent({
      title: 'Evento más cercano',
      startsAt: new Date(Date.now() + 1000 * 60 * 60 * 24 * 15),
    });
    await reserveAs(ATTENDEE, laterEvent);
    await reserveAs(ATTENDEE, soonerEvent);
    await reserveAs(ATTENDEE_TWO, soonerEvent);

    setUser(ATTENDEE);
    const mine = await getMyBookings();

    expect(mine).toHaveLength(2);
    expect(mine.map((booking) => booking.eventTitle)).toEqual([
      'Evento más cercano',
      'Evento más lejano',
    ]);
    expect(mine[0]).toMatchObject({ status: 'confirmed', eventTitle: 'Evento más cercano' });
    expect(mine[0].eventSlug).toContain('evento-');
    expect(mine[0].eventStartsAt).toBeInstanceOf(Date);

    setUser(null);
    expect(await getMyBookings()).toEqual([]);
  });

  it('un organizer puede leer su reserva histórica aunque no pueda reservar ni cancelar', async () => {
    const eventId = await insertEvent();
    const bookingId = await insertBookingRow({
      eventId,
      userId: ORGANIZER.id,
      email: ORGANIZER.email,
      createdAt: new Date('2027-01-01T10:00:00Z'),
    });

    setUser(ORGANIZER);
    const mine = await getMyBookings();
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ id: bookingId, status: 'confirmed' });
  });

  it('getMyBookingForEvent devuelve la propia (confirmada o cancelada) y null si no hay', async () => {
    const eventId = await insertEvent();
    setUser(ATTENDEE);
    expect(await getMyBookingForEvent(eventId)).toBeNull();

    const booking = await reserveAs(ATTENDEE, eventId);
    expect(await getMyBookingForEvent(eventId)).toMatchObject({
      id: booking.id,
      status: 'confirmed',
      userId: ATTENDEE.id,
    });

    await cancelBooking(booking.id);
    expect(await getMyBookingForEvent(eventId)).toMatchObject({ id: booking.id, status: 'cancelled' });

    setUser(ATTENDEE_TWO);
    expect(await getMyBookingForEvent(eventId)).toBeNull();
    setUser(null);
    expect(await getMyBookingForEvent(eventId)).toBeNull();
  });
});

describe('exportEventBookingsCsv', () => {
  async function reserveAs(user: TestUser, eventId: string) {
    setUser(user);
    const result = await createBooking(eventId);
    if (!result.ok) throw new Error(result.message);
    return result.booking;
  }

  it('el organizador dueño exporta todas las reservas (incluidas canceladas) con nombre y check-in', async () => {
    const eventId = await insertEvent({ title: 'Evento con reservas', slug: 'evento-con-reservas' });
    await reserveAs(ATTENDEE, eventId);
    await new Promise((resolve) => setTimeout(resolve, 5));
    await reserveAs(ATTENDEE_TWO, eventId);
    await new Promise((resolve) => setTimeout(resolve, 5));
    await insertBookingRow({
      eventId,
      userId: ORGANIZER.id,
      email: ORGANIZER.email,
      status: 'cancelled',
      createdAt: new Date(),
    });
    await new Promise((resolve) => setTimeout(resolve, 5));
    const adminBookingId = await insertBookingRow({
      eventId,
      userId: ADMIN.id,
      email: ADMIN.email,
      createdAt: new Date(),
    });
    await db.insert(checkIns).values({
      id: crypto.randomUUID(),
      bookingId: adminBookingId,
      checkedInAt: new Date('2027-03-15T10:00:00.000Z'),
      checkedInBy: ORGANIZER.id,
    });

    setUser(ORGANIZER);
    const result = await exportEventBookingsCsv(eventId);

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.message);
    expect(result.filename).toBe('reservas-evento-con-reservas.csv');
    const lines = result.csv.replace('\uFEFF', '').trimEnd().split('\n');
    expect(lines[0]).toBe('nombre,email,estado,fecha_reserva,check_in');
    expect(lines).toHaveLength(5);
    expect(lines[1]).toContain('Asistente Uno,attendee@example.com,confirmada,');
    expect(lines[2]).toContain('Asistente Dos,attendee2@example.com,confirmada,');
    expect(lines[3]).toContain('Organizador Uno,organizer@example.com,cancelada,');
    expect(lines[4]).toContain('Admin Uno,admin@example.com,confirmada,');
    expect(lines[4]).toContain('2027-03-15T10:00:00.000Z');
    expect(lines[1].endsWith(',')).toBe(true);
  });

  it('el admin puede exportar cualquier evento, incluso uno ajeno', async () => {
    const eventId = await insertEvent();
    await reserveAs(ATTENDEE, eventId);
    setUser(ADMIN);

    const result = await exportEventBookingsCsv(eventId);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.message);
    expect(result.csv).toContain('attendee@example.com');
  });

  it('un organizador no dueño, un attendee y sin sesión son rechazados', async () => {
    const eventOfAdmin = await insertEvent({ organizerId: ADMIN.id });
    await reserveAs(ATTENDEE, eventOfAdmin);

    setUser(ORGANIZER);
    await expect(exportEventBookingsCsv(eventOfAdmin)).resolves.toMatchObject({
      ok: false,
      status: 403,
      code: 'FORBIDDEN',
    });

    setUser(ATTENDEE);
    await expect(exportEventBookingsCsv(eventOfAdmin)).resolves.toMatchObject({
      ok: false,
      status: 403,
      code: 'FORBIDDEN',
    });

    setUser(null);
    await expect(exportEventBookingsCsv(eventOfAdmin)).resolves.toMatchObject({
      ok: false,
      status: 401,
      code: 'UNAUTHENTICATED',
    });
  });

  it('devuelve 404 si el evento no existe', async () => {
    setUser(ORGANIZER);
    await expect(exportEventBookingsCsv('evt_no_existe')).resolves.toMatchObject({
      ok: false,
      status: 404,
      code: 'EVENT_NOT_FOUND',
    });
  });
});

async function insertBookingRow(options: {
  eventId: string;
  userId: string;
  email: string;
  status?: 'confirmed' | 'cancelled';
  createdAt: Date;
}): Promise<string> {
  const id = crypto.randomUUID();
  await db.insert(bookings).values({
    id,
    eventId: options.eventId,
    userId: options.userId,
    attendeeEmail: options.email,
    status: options.status ?? 'confirmed',
    createdAt: options.createdAt,
  });
  return id;
}

describe('getEventManagement', () => {
  it('devuelve el evento, sus métricas y las reservas ordenadas con nombre y check-in', async () => {
    const eventId = await insertEvent({ capacity: 3, title: 'Evento gestionado' });
    const bookingA = await insertBookingRow({
      eventId,
      userId: ATTENDEE.id,
      email: ATTENDEE.email,
      createdAt: new Date('2027-01-01T10:00:00Z'),
    });
    await insertBookingRow({
      eventId,
      userId: ATTENDEE_TWO.id,
      email: ATTENDEE_TWO.email,
      createdAt: new Date('2027-01-01T11:00:00Z'),
    });
    await insertBookingRow({
      eventId,
      userId: ORGANIZER.id,
      email: ORGANIZER.email,
      status: 'cancelled',
      createdAt: new Date('2027-01-01T12:00:00Z'),
    });
    const checkedInAt = new Date('2027-01-02T09:00:00Z');
    await db.insert(checkIns).values({
      id: crypto.randomUUID(),
      bookingId: bookingA,
      checkedInAt,
      checkedInBy: ORGANIZER.id,
    });

    setUser(ORGANIZER);
    const detail = await getEventManagement(eventId);

    expect(detail).not.toBeNull();
    if (!detail) throw new Error('se esperaba el detalle');
    expect(detail.event).toMatchObject({ id: eventId, title: 'Evento gestionado' });
    expect(detail.metrics).toEqual({
      totalBookings: 3,
      confirmed: 2,
      cancelled: 1,
      available: 1,
      occupancyPercent: 67,
    });
    expect(detail.bookings.map((booking) => booking.attendeeEmail)).toEqual([
      'attendee@example.com',
      'attendee2@example.com',
      'organizer@example.com',
    ]);
    expect(detail.bookings[0]).toMatchObject({
      id: bookingA,
      attendeeName: 'Asistente Uno',
      status: 'confirmed',
    });
    expect(detail.bookings[0].checkedInAt).toEqual(checkedInAt);
    expect(detail.bookings[2]).toMatchObject({ status: 'cancelled', checkedInAt: null });
  });

  it('con cupo null, disponibles y ocupación son null', async () => {
    const eventId = await insertEvent({ capacity: null });
    await insertBookingRow({
      eventId,
      userId: ATTENDEE.id,
      email: ATTENDEE.email,
      createdAt: new Date('2027-01-01T10:00:00Z'),
    });

    setUser(ORGANIZER);
    const detail = await getEventManagement(eventId);

    expect(detail?.metrics).toEqual({
      totalBookings: 1,
      confirmed: 1,
      cancelled: 0,
      available: null,
      occupancyPercent: null,
    });
  });

  it('devuelve null para otro organizador, attendee, sin sesión o inexistente; admin accede a todos', async () => {
    const eventOfAdmin = await insertEvent({ organizerId: ADMIN.id });

    setUser(ORGANIZER);
    expect(await getEventManagement(eventOfAdmin)).toBeNull();
    setUser(ATTENDEE);
    expect(await getEventManagement(eventOfAdmin)).toBeNull();
    setUser(null);
    expect(await getEventManagement(eventOfAdmin)).toBeNull();
    setUser(ADMIN);
    expect(await getEventManagement(eventOfAdmin)).not.toBeNull();
    expect(await getEventManagement('evt_no_existe')).toBeNull();
  });
});

describe('getOrganizerDashboard', () => {
  const emptyMetrics = {
    events: { total: 0, upcoming: 0, past: 0 },
    bookings: { confirmed: 0, cancelled: 0, total: 0 },
    occupancy: { percent: null, confirmedWithCapacity: 0, capacityTotal: 0, unlimitedEvents: 0 },
  };

  it('calcula KPIs propios, próximos/pasados, ocupación media y stats por evento', async () => {
    const futureCap = await insertEvent({
      title: 'Futuro con cupo',
      capacity: 10,
      startsAt: futureDate(),
      organizerId: ORGANIZER.id,
    });
    const pastUnlimited = await insertEvent({
      title: 'Pasado sin cupo',
      capacity: null,
      startsAt: pastDate(),
      organizerId: ORGANIZER.id,
    });
    await insertBookingRow({
      eventId: futureCap,
      userId: ATTENDEE.id,
      email: ATTENDEE.email,
      createdAt: new Date('2027-01-01T10:00:00Z'),
    });
    await insertBookingRow({
      eventId: futureCap,
      userId: ATTENDEE_TWO.id,
      email: ATTENDEE_TWO.email,
      createdAt: new Date('2027-01-01T11:00:00Z'),
    });
    await insertBookingRow({
      eventId: futureCap,
      userId: ORGANIZER.id,
      email: ORGANIZER.email,
      status: 'cancelled',
      createdAt: new Date('2027-01-01T12:00:00Z'),
    });
    await insertBookingRow({
      eventId: pastUnlimited,
      userId: ATTENDEE.id,
      email: ATTENDEE.email,
      createdAt: new Date('2026-12-01T10:00:00Z'),
    });

    // Evento de otro organizador que no debe entrar al tablero del ORGANIZER.
    const adminEvent = await insertEvent({ capacity: 4, organizerId: ADMIN.id });
    await insertBookingRow({
      eventId: adminEvent,
      userId: ATTENDEE.id,
      email: ATTENDEE.email,
      createdAt: new Date('2027-01-01T10:00:00Z'),
    });

    setUser(ORGANIZER);
    const dashboard = await getOrganizerDashboard();

    expect(dashboard.metrics).toEqual({
      events: { total: 2, upcoming: 1, past: 1 },
      bookings: { confirmed: 3, cancelled: 1, total: 4 },
      occupancy: { percent: 20, confirmedWithCapacity: 2, capacityTotal: 10, unlimitedEvents: 1 },
    });
    expect(dashboard.events).toHaveLength(2);
    expect(dashboard.events.find((event) => event.id === futureCap)).toMatchObject({
      title: 'Futuro con cupo',
      confirmed: 2,
      cancelled: 1,
      totalBookings: 3,
      available: 8,
      occupancyPercent: 20,
    });
    expect(dashboard.events.find((event) => event.id === pastUnlimited)).toMatchObject({
      confirmed: 1,
      cancelled: 0,
      totalBookings: 1,
      available: null,
      occupancyPercent: null,
    });
    expect(dashboard.events.some((event) => event.id === adminEvent)).toBe(false);
  });

  it('el admin ve todos los eventos y suma sus reservas en las métricas', async () => {
    const ownEvent = await insertEvent({ capacity: 10, organizerId: ORGANIZER.id });
    const adminEvent = await insertEvent({ capacity: 4, organizerId: ADMIN.id });
    await insertBookingRow({
      eventId: ownEvent,
      userId: ATTENDEE.id,
      email: ATTENDEE.email,
      createdAt: new Date('2027-01-01T10:00:00Z'),
    });
    await insertBookingRow({
      eventId: adminEvent,
      userId: ATTENDEE.id,
      email: ATTENDEE.email,
      createdAt: new Date('2027-01-01T11:00:00Z'),
    });

    setUser(ADMIN);
    const dashboard = await getOrganizerDashboard();

    expect(dashboard.events).toHaveLength(2);
    expect(dashboard.events.some((event) => event.id === adminEvent)).toBe(true);
    expect(dashboard.metrics.bookings).toEqual({ confirmed: 2, cancelled: 0, total: 2 });
    expect(dashboard.metrics.occupancy).toEqual({
      percent: 14,
      confirmedWithCapacity: 2,
      capacityTotal: 14,
      unlimitedEvents: 0,
    });
  });

  it('sin permiso o sin sesión devuelve eventos vacíos y métricas en cero', async () => {
    await insertEvent();

    setUser(ATTENDEE);
    expect(await getOrganizerDashboard()).toEqual({ metrics: emptyMetrics, events: [] });
    setUser(null);
    expect(await getOrganizerDashboard()).toEqual({ metrics: emptyMetrics, events: [] });
  });

  it('sin eventos devuelve métricas en cero y lista vacía', async () => {
    setUser(ORGANIZER);
    expect(await getOrganizerDashboard()).toEqual({ metrics: emptyMetrics, events: [] });
  });
});

describe('getOrganizerMetrics y getOrganizerEventsPage (F3.7)', () => {
  const zeroMetrics = {
    events: { total: 0, upcoming: 0, past: 0 },
    bookings: { confirmed: 0, cancelled: 0, total: 0 },
    occupancy: { percent: null, confirmedWithCapacity: 0, capacityTotal: 0, unlimitedEvents: 0 },
  };

  it('getOrganizerMetrics agrega eventos, reservas y ocupación en SQL para organizer y admin', async () => {
    const base = Date.now();
    const futureCap = await insertEvent({
      capacity: 10,
      startsAt: new Date(base + 10 * DAY),
      organizerId: ORGANIZER.id,
    });
    const pastUnlimited = await insertEvent({
      capacity: null,
      startsAt: new Date(base - 10 * DAY),
      organizerId: ORGANIZER.id,
    });
    const adminEvent = await insertEvent({
      capacity: 4,
      startsAt: new Date(base + 11 * DAY),
      organizerId: ADMIN.id,
    });
    await insertBookingRow({
      eventId: futureCap,
      userId: ATTENDEE.id,
      email: ATTENDEE.email,
      createdAt: new Date(),
    });
    await insertBookingRow({
      eventId: futureCap,
      userId: ATTENDEE_TWO.id,
      email: ATTENDEE_TWO.email,
      createdAt: new Date(),
    });
    await insertBookingRow({
      eventId: futureCap,
      userId: ORGANIZER.id,
      email: ORGANIZER.email,
      status: 'cancelled',
      createdAt: new Date(),
    });
    await insertBookingRow({
      eventId: pastUnlimited,
      userId: ATTENDEE.id,
      email: ATTENDEE.email,
      createdAt: new Date(),
    });
    await insertBookingRow({
      eventId: adminEvent,
      userId: ATTENDEE.id,
      email: ATTENDEE.email,
      createdAt: new Date(),
    });

    setUser(ORGANIZER);
    expect(await getOrganizerMetrics()).toEqual({
      events: { total: 2, upcoming: 1, past: 1 },
      bookings: { confirmed: 3, cancelled: 1, total: 4 },
      occupancy: { percent: 20, confirmedWithCapacity: 2, capacityTotal: 10, unlimitedEvents: 1 },
    });

    setUser(ADMIN);
    expect(await getOrganizerMetrics()).toEqual({
      events: { total: 3, upcoming: 2, past: 1 },
      bookings: { confirmed: 4, cancelled: 1, total: 5 },
      occupancy: { percent: 21, confirmedWithCapacity: 3, capacityTotal: 14, unlimitedEvents: 1 },
    });

    setUser(ATTENDEE);
    expect(await getOrganizerMetrics()).toEqual(zeroMetrics);
    setUser(null);
    expect(await getOrganizerMetrics()).toEqual(zeroMetrics);
  });

  it('getOrganizerEventsPage pagina, clampa y trae stats solo de la página (organizer y admin)', async () => {
    const base = Date.now();
    const ownIds: string[] = [];
    for (let i = 1; i <= 5; i += 1) {
      ownIds.push(
        await insertEvent({
          title: `Pag ${i}`,
          startsAt: new Date(base + i * DAY),
          capacity: 5,
          organizerId: ORGANIZER.id,
        }),
      );
    }
    const adminEvent = await insertEvent({
      title: 'Pag Admin',
      startsAt: new Date(base + 0.5 * DAY),
      capacity: 5,
      organizerId: ADMIN.id,
    });

    await insertBookingRow({
      eventId: ownIds[0],
      userId: ATTENDEE.id,
      email: ATTENDEE.email,
      createdAt: new Date(),
    });
    await insertBookingRow({
      eventId: ownIds[0],
      userId: ATTENDEE_TWO.id,
      email: ATTENDEE_TWO.email,
      createdAt: new Date(),
    });
    await insertBookingRow({
      eventId: ownIds[0],
      userId: ORGANIZER.id,
      email: ORGANIZER.email,
      status: 'cancelled',
      createdAt: new Date(),
    });
    await insertBookingRow({
      eventId: ownIds[1],
      userId: ATTENDEE.id,
      email: ATTENDEE.email,
      createdAt: new Date(),
    });
    await insertBookingRow({
      eventId: adminEvent,
      userId: ATTENDEE.id,
      email: ATTENDEE.email,
      createdAt: new Date(),
    });

    setUser(ORGANIZER);
    const page1 = await getOrganizerEventsPage({ page: 1, pageSize: 2 });
    expect(page1).toMatchObject({ page: 1, pageSize: 2, total: 5, totalPages: 3 });
    expect(page1.events.map((event) => event.title)).toEqual(['Pag 1', 'Pag 2']);
    expect(page1.events[0]).toMatchObject({
      confirmed: 2,
      cancelled: 1,
      totalBookings: 3,
      available: 3,
      occupancyPercent: 40,
    });
    expect(page1.events[1]).toMatchObject({
      confirmed: 1,
      cancelled: 0,
      totalBookings: 1,
      available: 4,
      occupancyPercent: 20,
    });

    const page3 = await getOrganizerEventsPage({ page: 3, pageSize: 2 });
    expect(page3.events.map((event) => event.title)).toEqual(['Pag 5']);
    const clamped = await getOrganizerEventsPage({ page: 99, pageSize: 2 });
    expect(clamped.page).toBe(3);
    expect(clamped.events.map((event) => event.title)).toEqual(['Pag 5']);

    const defaults = await getOrganizerEventsPage();
    expect(defaults).toMatchObject({ page: 1, pageSize: 10, total: 5, totalPages: 1 });

    setUser(ADMIN);
    const adminPage = await getOrganizerEventsPage({ page: 1, pageSize: 10 });
    expect(adminPage.total).toBe(6);
    expect(adminPage.events.some((event) => event.title === 'Pag Admin')).toBe(true);

    setUser(ATTENDEE);
    expect(await getOrganizerEventsPage({ page: 2, pageSize: 2 })).toEqual({
      events: [],
      page: 1,
      pageSize: 2,
      total: 0,
      totalPages: 1,
    });
    setUser(null);
    expect(await getOrganizerEventsPage({ page: 2, pageSize: 2 })).toEqual({
      events: [],
      page: 1,
      pageSize: 2,
      total: 0,
      totalPages: 1,
    });
  });
});
