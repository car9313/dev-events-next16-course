import { randomUUID } from 'node:crypto';

import { createClient, type Client } from '@libsql/client';
import { eq } from 'drizzle-orm';
import { drizzle, type LibSQLDatabase } from 'drizzle-orm/libsql';
import { migrate } from 'drizzle-orm/libsql/migrator';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import * as schema from './schema';
import { bookings, checkIns, eventTags, events, users } from './schema';

/**
 * Los constraints del modelo se prueban contra una base real: SQLite en memoria
 * con el mismo DDL que la migración versionada. Si alguien quita el unique de
 * reservas, el unique de check-in o el cascade de los tags, estos tests caen.
 *
 * No se usa `lib/db/client.ts` a propósito: es el singleton de `.data/dev.db`.
 */

let client: Client;
let db: LibSQLDatabase<typeof schema>;

async function insertOrganizer(): Promise<string> {
  const id = randomUUID();
  await db.insert(users).values({
    id,
    email: `organizer-${id}@example.com`,
    name: 'Organizador de prueba',
    role: 'organizer',
  });
  return id;
}

async function insertEvent(organizerId: string): Promise<string> {
  const id = randomUUID();
  await db.insert(events).values({
    id,
    slug: `evento-${id}`,
    title: 'Evento de prueba',
    description: 'Descripción de prueba',
    overview: 'Resumen de prueba',
    imageUrl: 'https://example.com/evento.png',
    venue: 'Auditorio',
    location: 'Buenos Aires',
    startsAt: new Date('2026-03-15T09:00:00Z'),
    endsAt: new Date('2026-03-15T18:00:00Z'),
    mode: 'presencial',
    audience: 'developers',
    capacity: 100,
    organizerId,
  });
  return id;
}

async function insertBooking(eventId: string, attendeeEmail: string): Promise<string> {
  const id = randomUUID();
  await db.insert(bookings).values({ id, eventId, attendeeEmail });
  return id;
}

/**
 * Drizzle envuelve el error del driver: el `message` de primer nivel es
 * "Failed query: …" y el constraint real vive en la cadena de `cause`
 * (`LibsqlError: SQLITE_CONSTRAINT: UNIQUE constraint failed: …`).
 */
function constraintMessages(error: unknown): string {
  const messages: string[] = [];
  let current: unknown = error;
  while (current instanceof Error) {
    messages.push(current.message);
    current = current.cause;
  }
  return messages.join('\n');
}

/** Exige que la query sea rechazada por un constraint y devuelve el error. */
async function expectConstraintViolation(promise: Promise<unknown>, pattern: RegExp) {
  const error = await promise.then(
    () => {
      throw new Error('Se esperaba una violación de constraint y la query pasó');
    },
    (caught: unknown) => caught,
  );

  expect(constraintMessages(error)).toMatch(pattern);
  return error;
}

beforeAll(async () => {
  client = createClient({ url: 'file::memory:' });
  db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: './drizzle' });
  // libSQL ya viene con FKs activas, pero se declara explícitamente: el cascade
  // y las FK de este esquema dependen de esto.
  await client.execute('PRAGMA foreign_keys = ON');
});

afterAll(() => {
  client.close();
});

describe('checks de enum', () => {
  // `enum` de Drizzle es solo de TypeScript: el CHECK del DDL es lo que rechaza
  // un valor que no venga de la UI. Se inserta con SQL crudo a propósito, igual
  // que lo haría un cliente que no pasa por los tipos de la app.
  it('rechaza un rol fuera del enum de users', async () => {
    await expectConstraintViolation(
      client.execute({
        sql: 'insert into users (id, email, name, role, created_at) values (?, ?, ?, ?, ?)',
        args: [randomUUID(), 'hacker@example.com', 'Hacker', 'hacker', Date.now()],
      }),
      /CHECK constraint failed: users_role_check/,
    );

    const saved = await db.select().from(users).where(eq(users.email, 'hacker@example.com'));
    expect(saved).toHaveLength(0);
  });

  it('rechaza un estado de reserva fuera del enum de bookings', async () => {
    const organizerId = await insertOrganizer();
    const eventId = await insertEvent(organizerId);

    await expectConstraintViolation(
      client.execute({
        sql: 'insert into bookings (id, event_id, attendee_email, status, created_at) values (?, ?, ?, ?, ?)',
        args: [randomUUID(), eventId, 'bogus@example.com', 'bogus', Date.now()],
      }),
      /CHECK constraint failed: bookings_status_check/,
    );

    const saved = await db
      .select()
      .from(bookings)
      .where(eq(bookings.attendeeEmail, 'bogus@example.com'));
    expect(saved).toHaveLength(0);
  });
});

describe('bookings', () => {
  it('rechaza una segunda reserva del mismo email al mismo evento', async () => {
    const organizerId = await insertOrganizer();
    const eventId = await insertEvent(organizerId);
    await insertBooking(eventId, 'attendee@example.com');

    await expectConstraintViolation(
      insertBooking(eventId, 'attendee@example.com'),
      /UNIQUE constraint failed: bookings\.event_id, bookings\.attendee_email/,
    );

    const saved = await db.select().from(bookings).where(eq(bookings.eventId, eventId));
    expect(saved).toHaveLength(1);
  });

  it('acepta el mismo email en otro evento', async () => {
    const organizerId = await insertOrganizer();
    const firstEventId = await insertEvent(organizerId);
    const secondEventId = await insertEvent(organizerId);

    await insertBooking(firstEventId, 'repeat@example.com');
    await insertBooking(secondEventId, 'repeat@example.com');

    const saved = await db
      .select()
      .from(bookings)
      .where(eq(bookings.attendeeEmail, 'repeat@example.com'));
    expect(saved).toHaveLength(2);
  });

  it('rechaza una reserva sobre un evento inexistente', async () => {
    await expectConstraintViolation(
      insertBooking(randomUUID(), 'orphan@example.com'),
      /FOREIGN KEY constraint failed/,
    );

    const saved = await db
      .select()
      .from(bookings)
      .where(eq(bookings.attendeeEmail, 'orphan@example.com'));
    expect(saved).toHaveLength(0);
  });
});

describe('check_ins', () => {
  it('rechaza el segundo check-in sobre el mismo booking', async () => {
    const organizerId = await insertOrganizer();
    const eventId = await insertEvent(organizerId);
    const bookingId = await insertBooking(eventId, 'checkin@example.com');

    await db.insert(checkIns).values({ id: randomUUID(), bookingId, checkedInBy: organizerId });

    await expectConstraintViolation(
      db.insert(checkIns).values({ id: randomUUID(), bookingId, checkedInBy: organizerId }),
      /UNIQUE constraint failed: check_ins\.booking_id/,
    );

    const saved = await db.select().from(checkIns).where(eq(checkIns.bookingId, bookingId));
    expect(saved).toHaveLength(1);
  });
});

describe('event_tags', () => {
  it('borra los tags en cascada al borrar el evento', async () => {
    const organizerId = await insertOrganizer();
    const eventId = await insertEvent(organizerId);
    await db.insert(eventTags).values([
      { eventId, tag: 'react' },
      { eventId, tag: 'nextjs' },
    ]);

    await db.delete(events).where(eq(events.id, eventId));

    const remaining = await db.select().from(eventTags).where(eq(eventTags.eventId, eventId));
    expect(remaining).toHaveLength(0);
  });
});

describe('DDL de los enums', () => {
  it('declara los dos CHECK en el schema migrado, no solo en TypeScript', async () => {
    // Probar el rechazo no alcanza: si alguien serializa el CHECK de otra forma
    // válida, queremos saber que sigue ahí y con qué valores.
    const usersTable = await client.execute(
      "select sql from sqlite_master where type = 'table' and name = 'users'",
    );
    const bookingsTable = await client.execute(
      "select sql from sqlite_master where type = 'table' and name = 'bookings'",
    );

    expect(String(usersTable.rows[0].sql)).toMatch(
      /CHECK\("users"\."role" in \('attendee', 'organizer', 'admin'\)\)/,
    );
    expect(String(bookingsTable.rows[0].sql)).toMatch(
      /CHECK\("bookings"\."status" in \('confirmed', 'cancelled'\)\)/,
    );
  });
});

describe('tablas de autenticación (F1)', () => {
  it('crea la sesión y la borra en cascada cuando se borra el usuario', async () => {
    const userId = await insertOrganizer();
    const sessionId = randomUUID();
    await db.insert(schema.sessions).values({
      id: sessionId,
      token: `token-${sessionId}`,
      userId,
      expiresAt: new Date(Date.now() + 60_000),
    });

    await db.delete(users).where(eq(users.id, userId));

    const remaining = await db
      .select()
      .from(schema.sessions)
      .where(eq(schema.sessions.id, sessionId));
    expect(remaining).toHaveLength(0);
  });

  it('rechaza dos sesiones con el mismo token', async () => {
    const userId = await insertOrganizer();
    const token = `dup-${randomUUID()}`;
    await db.insert(schema.sessions).values({
      id: randomUUID(),
      token,
      userId,
      expiresAt: new Date(Date.now() + 60_000),
    });

    await expectConstraintViolation(
      db.insert(schema.sessions).values({
        id: randomUUID(),
        token,
        userId,
        expiresAt: new Date(Date.now() + 60_000),
      }),
      /UNIQUE constraint failed: sessions\.token/,
    );
  });

  it('guarda la contraseña hasheada en accounts con provider credential', async () => {
    const userId = await insertOrganizer();
    const accountId = randomUUID();
    await db.insert(schema.accounts).values({
      id: accountId,
      accountId: userId,
      providerId: 'credential',
      userId,
      password: 'hash-de-prueba',
    });

    const [saved] = await db
      .select()
      .from(schema.accounts)
      .where(eq(schema.accounts.id, accountId));
    expect(saved.providerId).toBe('credential');
    expect(saved.password).toBe('hash-de-prueba');
  });
});

describe('tablas de administración (F2.5)', () => {
  it('crea una solicitud de rol pending por defecto y la borra en cascada con el usuario', async () => {
    const userId = await insertOrganizer();
    const requestId = randomUUID();
    await db
      .insert(schema.roleRequests)
      .values({ id: requestId, userId, requestedRole: 'organizer' });

    const [saved] = await db
      .select()
      .from(schema.roleRequests)
      .where(eq(schema.roleRequests.id, requestId));
    expect(saved.status).toBe('pending');

    await db.delete(users).where(eq(users.id, userId));
    expect(
      await db
        .select()
        .from(schema.roleRequests)
        .where(eq(schema.roleRequests.id, requestId)),
    ).toHaveLength(0);
  });

  it('rechaza roles solicitados fuera de organizer y estados fuera del enum', async () => {
    const userId = await insertOrganizer();

    await expectConstraintViolation(
      client.execute({
        sql: 'insert into role_requests (id, user_id, requested_role, status, created_at) values (?, ?, ?, ?, ?)',
        args: [randomUUID(), userId, 'admin', 'pending', Date.now()],
      }),
      /CHECK constraint failed: role_requests_role_check/,
    );

    await expectConstraintViolation(
      client.execute({
        sql: 'insert into role_requests (id, user_id, requested_role, status, created_at) values (?, ?, ?, ?, ?)',
        args: [randomUUID(), userId, 'organizer', 'bogus', Date.now()],
      }),
      /CHECK constraint failed: role_requests_status_check/,
    );
  });

  it('registra una entrada de auditoría con actor y objetivo existentes', async () => {
    const actor = await insertOrganizer();
    const target = await insertOrganizer();
    const id = randomUUID();
    await db.insert(schema.auditLog).values({
      id,
      actorId: actor,
      targetUserId: target,
      action: 'role_changed',
      details: 'attendee → organizer',
    });

    const [saved] = await db.select().from(schema.auditLog).where(eq(schema.auditLog.id, id));
    expect(saved.action).toBe('role_changed');
  });
});

describe('bookings.user_id (F3)', () => {
  it('guarda el usuario que reservó y rechaza un user_id inexistente por FK', async () => {
    const organizerId = await insertOrganizer();
    const eventId = await insertEvent(organizerId);
    const bookingId = randomUUID();

    await db
      .insert(bookings)
      .values({ id: bookingId, eventId, attendeeEmail: 'con-user@example.com', userId: organizerId });
    const [saved] = await db.select().from(bookings).where(eq(bookings.id, bookingId));
    expect(saved.userId).toBe(organizerId);

    await expectConstraintViolation(
      db.insert(bookings).values({
        id: randomUUID(),
        eventId,
        attendeeEmail: 'sin-user@example.com',
        userId: 'usr_no_existe',
      }),
      /FOREIGN KEY constraint failed/,
    );
  });
});
