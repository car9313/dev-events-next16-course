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
}));

vi.mock('../auth/guards', async () => {
  const { can } = await vi.importActual<typeof import('../auth/permissions')>('../auth/permissions');
  return {
    requirePermission: vi.fn(async (permission: Parameters<typeof can>[1]) => {
      const user = authState.user;
      if (!user) return { ok: false, code: 'UNAUTHENTICATED' };
      if (!can(user.role, permission)) return { ok: false, code: 'FORBIDDEN' };
      return { ok: true, user };
    }),
  };
});

import { GET as attendanceStream } from '../../app/panel/events/[id]/asistencia/stream/route';
import { signCheckInToken } from '../checkin/token';
import { db } from '../db/client';
import { auditLog, bookings, checkIns, events, roleRequests, users } from '../db/schema';
import { checkInByEmail, checkInByToken, getEventAttendance } from './checkin.actions';

const ATTENDEE: TestUser = {
  id: 'usr_attendee',
  email: 'attendee@example.com',
  name: 'Asistente Uno',
  role: 'attendee',
};
const ORGANIZER: TestUser = {
  id: 'usr_organizer',
  email: 'organizer@example.com',
  name: 'Organizador Uno',
  role: 'organizer',
};
const OTHER_ORGANIZER: TestUser = {
  id: 'usr_organizer_2',
  email: 'organizer2@example.com',
  name: 'Organizador Dos',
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

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

type EventOptions = {
  id?: string;
  startsAt?: Date;
  endsAt?: Date | null;
  organizerId?: string;
  capacity?: number | null;
  title?: string;
};

async function insertEvent(options: EventOptions = {}): Promise<string> {
  const id = options.id ?? crypto.randomUUID();
  const startsAt = options.startsAt ?? new Date(Date.now() - 5 * MINUTE);
  const endsAt = options.endsAt === undefined ? new Date(Date.now() + 2 * HOUR) : options.endsAt;
  await db.insert(events).values({
    id,
    slug: `evento-${id}`,
    title: options.title ?? 'Evento de prueba',
    description: 'Descripción del evento',
    overview: 'Resumen del evento',
    imageUrl: '/images/event1.png',
    venue: 'Auditorio',
    location: 'La Habana',
    startsAt,
    endsAt,
    mode: 'Presencial',
    audience: 'Developers',
    capacity: options.capacity === undefined ? 10 : options.capacity,
    organizerId: options.organizerId ?? ORGANIZER.id,
  });
  return id;
}

type BookingOptions = {
  id?: string;
  status?: 'confirmed' | 'cancelled';
  userId?: string | null;
  email?: string;
};

async function insertBooking(
  eventId: string,
  user: TestUser = ATTENDEE,
  options: BookingOptions = {},
): Promise<string> {
  const id = options.id ?? crypto.randomUUID();
  await db.insert(bookings).values({
    id,
    eventId,
    attendeeEmail: (options.email ?? user.email).trim().toLowerCase(),
    userId: options.userId === undefined ? user.id : options.userId,
    status: options.status ?? 'confirmed',
    createdAt: new Date(),
  });
  return id;
}

async function checkInRows(eventId?: string) {
  if (!eventId) return db.select().from(checkIns);
  const rows = await db
    .select({ id: checkIns.id, bookingId: checkIns.bookingId })
    .from(checkIns)
    .innerJoin(bookings, eq(checkIns.bookingId, bookings.id))
    .where(eq(bookings.eventId, eventId));
  return rows;
}

beforeAll(async () => {
  await migrate(db, { migrationsFolder: './drizzle' });
});

afterAll(() => {
  const client = (db as typeof db & { $client: { close: () => void } }).$client;
  client.close();
});

beforeEach(async () => {
  authState.user = ORGANIZER;
  await db.delete(checkIns);
  await db.delete(bookings);
  await db.delete(auditLog);
  await db.delete(roleRequests);
  await db.delete(events);
  await db.delete(users);
  await db.insert(users).values([ATTENDEE, ORGANIZER, OTHER_ORGANIZER, ADMIN]);
});

describe('checkInByToken', () => {
  it('registra un check-in exitoso y guarda checked_in_by', async () => {
    const eventId = await insertEvent();
    const bookingId = await insertBooking(eventId);
    const token = signCheckInToken({ bookingId, eventId });
    setUser(ORGANIZER);

    const result = await checkInByToken(eventId, token);

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.message);
    expect(result.alreadyCheckedIn).toBe(false);
    expect(result.checkIn).toMatchObject({
      bookingId,
      attendeeName: ATTENDEE.name,
      attendeeEmail: ATTENDEE.email,
      checkedInBy: ORGANIZER.id,
    });
    expect(Number.isNaN(Date.parse(result.checkIn.checkedInAt))).toBe(false);

    const rows = await checkInRows(eventId);
    expect(rows).toHaveLength(1);
    expect(rows[0].bookingId).toBe(bookingId);
    const [saved] = await db.select().from(checkIns).where(eq(checkIns.bookingId, bookingId));
    expect(saved.checkedInBy).toBe(ORGANIZER.id);
  });

  it('es idempotente: el segundo escaneo devuelve la hora original y no duplica', async () => {
    const eventId = await insertEvent();
    const bookingId = await insertBooking(eventId);
    const token = signCheckInToken({ bookingId, eventId });

    const first = await checkInByToken(eventId, token);
    const second = await checkInByToken(eventId, token);

    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    if (!first.ok || !second.ok) throw new Error('expected ok');
    expect(first.alreadyCheckedIn).toBe(false);
    expect(second.alreadyCheckedIn).toBe(true);
    expect(second.checkIn.checkedInAt).toBe(first.checkIn.checkedInAt);
    expect(await checkInRows(eventId)).toHaveLength(1);
  });

  it('tolera dos check-ins concurrentes de la misma reserva', async () => {
    const eventId = await insertEvent();
    const bookingId = await insertBooking(eventId);
    const token = signCheckInToken({ bookingId, eventId });

    const results = await Promise.all([
      checkInByToken(eventId, token),
      checkInByToken(eventId, token),
    ]);

    expect(results.every((result) => result.ok)).toBe(true);
    const flags = results
      .map((result) => (result.ok ? result.alreadyCheckedIn : null))
      .sort();
    expect(flags).toEqual([false, true]);
    expect(await checkInRows(eventId)).toHaveLength(1);
  });

  it('rechaza antes de empezar el evento con CHECKIN_NOT_STARTED', async () => {
    const eventId = await insertEvent({
      startsAt: new Date(Date.now() + HOUR),
      endsAt: new Date(Date.now() + 2 * HOUR),
    });
    const bookingId = await insertBooking(eventId);
    const token = signCheckInToken({ bookingId, eventId });

    const result = await checkInByToken(eventId, token);

    expect(result).toMatchObject({ ok: false, status: 409, code: 'CHECKIN_NOT_STARTED' });
    expect(await checkInRows(eventId)).toHaveLength(0);
  });

  it('rechaza después de endsAt con CHECKIN_CLOSED', async () => {
    const eventId = await insertEvent({
      startsAt: new Date(Date.now() - 2 * HOUR),
      endsAt: new Date(Date.now() - HOUR),
    });
    const bookingId = await insertBooking(eventId);
    const token = signCheckInToken({ bookingId, eventId });

    const result = await checkInByToken(eventId, token);

    expect(result).toMatchObject({ ok: false, status: 409, code: 'CHECKIN_CLOSED' });
    expect(await checkInRows(eventId)).toHaveLength(0);
  });

  it('sin endsAt rechaza después del final del día UTC del inicio', async () => {
    const eventId = await insertEvent({
      startsAt: new Date(Date.now() - 2 * 24 * HOUR),
      endsAt: null,
    });
    const bookingId = await insertBooking(eventId);
    const token = signCheckInToken({ bookingId, eventId });

    const result = await checkInByToken(eventId, token);

    expect(result).toMatchObject({ ok: false, status: 409, code: 'CHECKIN_CLOSED' });
    expect(await checkInRows(eventId)).toHaveLength(0);
  });

  it('rechaza una reserva cancelada con BOOKING_CANCELLED', async () => {
    const eventId = await insertEvent();
    const bookingId = await insertBooking(eventId, ATTENDEE, { status: 'cancelled' });
    const token = signCheckInToken({ bookingId, eventId });

    const result = await checkInByToken(eventId, token);

    expect(result).toMatchObject({ ok: false, status: 409, code: 'BOOKING_CANCELLED' });
    expect(await checkInRows(eventId)).toHaveLength(0);
  });

  it('rechaza un token inválido o manipulado sin consultar reservas', async () => {
    const eventId = await insertEvent();
    const bookingId = await insertBooking(eventId);
    const token = signCheckInToken({ bookingId, eventId });
    const tampered = `${token.slice(0, -1)}${token.endsWith('A') ? 'B' : 'A'}`;

    expect(await checkInByToken(eventId, 'no-es-token')).toMatchObject({
      ok: false,
      status: 400,
      code: 'INVALID_TOKEN',
    });
    expect(await checkInByToken(eventId, tampered)).toMatchObject({
      ok: false,
      status: 400,
      code: 'INVALID_TOKEN',
    });
    expect(await checkInRows(eventId)).toHaveLength(0);
  });

  it('rechaza un QR firmado para otro evento con WRONG_EVENT', async () => {
    const eventA = await insertEvent();
    const eventB = await insertEvent();
    const bookingB = await insertBooking(eventB);
    const tokenForB = signCheckInToken({ bookingId: bookingB, eventId: eventB });

    const result = await checkInByToken(eventA, tokenForB);

    expect(result).toMatchObject({ ok: false, status: 409, code: 'WRONG_EVENT' });
    expect(await checkInRows(eventA)).toHaveLength(0);
  });

  it('rechaza un token con payload de evento A pero reserva de evento B', async () => {
    const eventA = await insertEvent();
    const eventB = await insertEvent();
    const bookingB = await insertBooking(eventB);
    const token = signCheckInToken({ bookingId: bookingB, eventId: eventA });

    const result = await checkInByToken(eventA, token);

    expect(result).toMatchObject({ ok: false, status: 409, code: 'WRONG_EVENT' });
    expect(await checkInRows(eventA)).toHaveLength(0);
  });

  it('aplica permisos y ownership (401, 403, admin y evento inexistente)', async () => {
    const eventId = await insertEvent();
    const bookingId = await insertBooking(eventId);
    const token = signCheckInToken({ bookingId, eventId });

    setUser(null);
    expect(await checkInByToken(eventId, token)).toMatchObject({ ok: false, status: 401, code: 'UNAUTHENTICATED' });
    setUser(ATTENDEE);
    expect(await checkInByToken(eventId, token)).toMatchObject({ ok: false, status: 403, code: 'FORBIDDEN' });
    setUser(OTHER_ORGANIZER);
    expect(await checkInByToken(eventId, token)).toMatchObject({ ok: false, status: 403, code: 'FORBIDDEN' });
    setUser(ADMIN);
    expect(await checkInByToken('evt_inexistente', token)).toMatchObject({
      ok: false,
      status: 404,
      code: 'EVENT_NOT_FOUND',
    });
    expect(await checkInRows(eventId)).toHaveLength(0);

    const adminResult = await checkInByToken(eventId, token);
    expect(adminResult.ok).toBe(true);
    if (adminResult.ok) expect(adminResult.checkIn.checkedInBy).toBe(ADMIN.id);
  });
});

describe('checkInByEmail', () => {
  it('registra el check-in buscando por email normalizado', async () => {
    const eventId = await insertEvent();
    await insertBooking(eventId, ATTENDEE, { email: '  Asistente@Example.COM ' });

    const result = await checkInByEmail(eventId, '  ASISTENTE@EXAMPLE.COM ');

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.message);
    expect(result.alreadyCheckedIn).toBe(false);
    expect(result.checkIn.attendeeEmail).toBe('asistente@example.com');
    expect(await checkInRows(eventId)).toHaveLength(1);
  });

  it('rechaza email inválido con INVALID_EMAIL', async () => {
    const eventId = await insertEvent();
    setUser(ORGANIZER);

    expect(await checkInByEmail(eventId, '')).toMatchObject({
      ok: false,
      status: 400,
      code: 'INVALID_EMAIL',
    });
    expect(await checkInByEmail(eventId, 'no-es-email')).toMatchObject({
      ok: false,
      status: 400,
      code: 'INVALID_EMAIL',
    });
    expect(await checkInRows(eventId)).toHaveLength(0);
  });

  it('devuelve 404 si no hay reserva con ese email en el evento', async () => {
    const eventId = await insertEvent();
    await insertBooking(eventId, ATTENDEE);

    const result = await checkInByEmail(eventId, 'otro@example.com');

    expect(result).toMatchObject({ ok: false, status: 404, code: 'BOOKING_NOT_FOUND' });
  });

  it('rechaza reserva cancelada y duplica de forma idempotente', async () => {
    const eventId = await insertEvent();
    await insertBooking(eventId, ATTENDEE, { status: 'cancelled' });
    expect(await checkInByEmail(eventId, ATTENDEE.email)).toMatchObject({
      ok: false,
      status: 409,
      code: 'BOOKING_CANCELLED',
    });

    const eventB = await insertEvent();
    await insertBooking(eventB, ATTENDEE);
    const first = await checkInByEmail(eventB, ATTENDEE.email);
    const second = await checkInByEmail(eventB, ATTENDEE.email);
    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    if (!first.ok || !second.ok) throw new Error('expected ok');
    expect(second.alreadyCheckedIn).toBe(true);
    expect(await checkInRows(eventB)).toHaveLength(1);
  });

  it('no permite a un attendee ni a un organizador ajeno', async () => {
    const eventId = await insertEvent();
    await insertBooking(eventId, ATTENDEE);
    setUser(ATTENDEE);
    expect(await checkInByEmail(eventId, ATTENDEE.email)).toMatchObject({
      ok: false,
      status: 403,
      code: 'FORBIDDEN',
    });
    setUser(OTHER_ORGANIZER);
    expect(await checkInByEmail(eventId, 'no-es-email')).toMatchObject({
      ok: false,
      status: 403,
      code: 'FORBIDDEN',
    });
  });
});

describe('getEventAttendance', () => {
  it('devuelve el snapshot con conteos y check-in para el dueño', async () => {
    const eventId = await insertEvent();
    const bookingId = await insertBooking(eventId, ATTENDEE);
    await insertBooking(eventId, OTHER_ORGANIZER, { userId: ATTENDEE.id, status: 'cancelled' });

    const before = await getEventAttendance(eventId);
    expect(before.ok).toBe(true);
    if (!before.ok) throw new Error(before.message);
    expect(before.data.counts).toEqual({
      reserved: 1,
      present: 0,
      absent: 1,
      cancelled: 1,
      attendancePercent: 0,
    });
    expect(before.data.window.state).toBe('open');

    await checkInByToken(eventId, signCheckInToken({ bookingId, eventId }));
    const after = await getEventAttendance(eventId);
    expect(after.ok).toBe(true);
    if (!after.ok) throw new Error(after.message);
    expect(after.data.counts).toEqual({
      reserved: 1,
      present: 1,
      absent: 0,
      cancelled: 1,
      attendancePercent: 100,
    });
    const attended = after.data.bookings.find((row) => row.bookingId === bookingId);
    expect(attended).toMatchObject({
      bookingId,
      attendeeName: ATTENDEE.name,
      attendeeEmail: ATTENDEE.email,
      status: 'confirmed',
    });
    expect(attended?.checkedInAt).not.toBeNull();
  });

  it('respeta autenticación, permisos, ownership y admin', async () => {
    const eventId = await insertEvent();
    setUser(null);
    expect(await getEventAttendance(eventId)).toMatchObject({ ok: false, status: 401 });
    setUser(ATTENDEE);
    expect(await getEventAttendance(eventId)).toMatchObject({ ok: false, status: 403 });
    setUser(OTHER_ORGANIZER);
    expect(await getEventAttendance(eventId)).toMatchObject({ ok: false, status: 403 });
    setUser(ORGANIZER);
    expect(await getEventAttendance('evt_inexistente')).toMatchObject({
      ok: false,
      status: 404,
      code: 'EVENT_NOT_FOUND',
    });
    setUser(ADMIN);
    expect((await getEventAttendance(eventId)).ok).toBe(true);
  });
});

describe('SSE de asistencia', () => {
  it('rechaza sin sesión con JSON 401', async () => {
    const eventId = await insertEvent();
    setUser(null);

    const response = await attendanceStream(
      new Request(`http://localhost/panel/events/${eventId}/asistencia/stream`),
      { params: Promise.resolve({ id: eventId }) },
    );

    expect(response.status).toBe(401);
  });

  it('emite text/event-stream con el snapshot inicial', async () => {
    const eventId = await insertEvent();
    const bookingId = await insertBooking(eventId);
    const controller = new AbortController();
    setUser(ORGANIZER);

    const response = await attendanceStream(
      new Request(`http://localhost/panel/events/${eventId}/asistencia/stream`, {
        signal: controller.signal,
      }),
      { params: Promise.resolve({ id: eventId }) },
    );

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/event-stream');
    expect(response.headers.get('cache-control')).toContain('no-cache');

    const reader = response.body?.getReader();
    if (!reader) throw new Error('stream expected');
    const first = await reader.read();
    const chunk = new TextDecoder().decode(first.value);
    expect(chunk).toContain('event: attendance');
    expect(chunk).toContain(bookingId);
    expect(chunk).toContain('"reserved":1');

    controller.abort();
    await reader.cancel();
  });

  it('emite un snapshot actualizado en menos de 2 segundos tras un check-in', async () => {
    const eventId = await insertEvent();
    const bookingId = await insertBooking(eventId);
    const controller = new AbortController();
    setUser(ORGANIZER);

    const response = await attendanceStream(
      new Request(`http://localhost/panel/events/${eventId}/asistencia/stream`, {
        signal: controller.signal,
      }),
      { params: Promise.resolve({ id: eventId }) },
    );
    const reader = response.body?.getReader();
    if (!reader) throw new Error('stream expected');
    const decoder = new TextDecoder();
    const first = await reader.read();
    expect(decoder.decode(first.value)).toContain('"present":0');

    const startedAt = Date.now();
    await checkInByToken(eventId, signCheckInToken({ bookingId, eventId }));

    let pendingTimer: ReturnType<typeof setTimeout> | undefined;
    const next = await Promise.race([
      reader.read(),
      new Promise<never>((_, reject) => {
        pendingTimer = setTimeout(() => reject(new Error('SSE timeout')), 2000);
      }),
    ]);
    if (pendingTimer) clearTimeout(pendingTimer);
    const updated = decoder.decode(next.value);
    expect(Date.now() - startedAt).toBeLessThan(2000);
    expect(updated).toContain('event: attendance');
    expect(updated).toContain('"present":1');
    expect(updated).toContain(bookingId);

    controller.abort();
    await reader.cancel();
  });
});
