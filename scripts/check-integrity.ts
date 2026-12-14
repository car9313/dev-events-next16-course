/**
 * Comprueba que la integridad vive en la base y no en el código.
 *
 * No reemplaza a los tests: los tests ya cubren esto y corren en el gate. Este
 * script existe para mirarlo con los propios ojos sobre la base real, porque
 * "los constraints están" es una afirmación que se demuestra, no se cree.
 *
 * Además imprime qué hay cargado, que es la forma rápida de responder
 * "¿está el evento que busco en la base?".
 *
 * Uso: pnpm db:check
 * Escribe filas de prueba y las borra al final. No toca datos del seed.
 */
import { createClient } from '@libsql/client';

const url = process.env.TURSO_DATABASE_URL ?? 'file:./.data/dev.db';
const authToken = process.env.TURSO_AUTH_TOKEN;
const db = createClient(authToken ? { url, authToken } : { url });

/** Prefijo de todo lo que crea este script, para poder borrarlo sin riesgo. */
const PREFIX = 'chk_';

type Result = { label: string; ok: boolean; detail: string };
const results: Result[] = [];

/**
 * Corre una escritura que la base debería rechazar.
 * `pattern` es el texto del constraint: si el rechazo viene por otro motivo
 * (por ejemplo un NOT NULL), el chequeo no vale.
 */
async function expectRejection(label: string, pattern: RegExp, run: () => Promise<unknown>) {
  try {
    await run();
    results.push({ label, ok: false, detail: 'la escritura entró: la base NO la rechazó' });
  } catch (error) {
    const message = (error instanceof Error ? error.message : String(error)).split('\n')[0];
    const converted = /converted to a BigInt/i.test(message)
      ? `${message} (timestamp fuera de rango)`
      : message;
    const ok = pattern.test(converted);
    results.push({
      label,
      ok,
      detail: ok ? converted : `rechazada por otro motivo: ${converted}`,
    });
  }
}

async function describeDatabase() {
  const tables = await db.execute(
    "select name from sqlite_master where type = 'table' and name not like 'sqlite_%' order by name",
  );
  console.log(`Base: ${url}`);
  console.log(`Tablas: ${tables.rows.map((row) => row.name).join(', ')}\n`);

  const eventRows = await db.execute(
    'select slug, title, starts_at from events order by starts_at',
  );
  console.log(`Eventos cargados: ${eventRows.rows.length}`);
  for (const row of eventRows.rows) {
    const date = new Date(Number(row.starts_at)).toISOString().slice(0, 10);
    console.log(`  ${String(row.slug).padEnd(32)} ${date}  ${row.title}`);
  }

  for (const table of ['users', 'bookings', 'check_ins', 'event_tags', 'event_agenda']) {
    const count = await db.execute(`select count(*) as n from ${table}`);
    console.log(`  ${table}: ${count.rows[0].n}`);
  }
  console.log('');
}

async function main() {
  await describeDatabase();

  const events = await db.execute('select id, slug from events order by starts_at limit 1');
  const organizers = await db.execute("select id from users where role = 'organizer' limit 1");
  const event = events.rows[0];
  const organizer = organizers.rows[0];

  if (!event || !organizer) {
    console.error('La base no tiene datos del seed. Corré primero: pnpm db:migrate && pnpm db:seed');
    process.exitCode = 1;
    return;
  }

  const eventId = String(event.id);
  const now = Date.now();
  const bookingId = `${PREFIX}booking_1`;

  try {
    // 1. El rol es un CHECK del DDL, no solo un tipo de TypeScript.
    await expectRejection('rol fuera del enum (role = hacker)', /CHECK constraint failed/i, () =>
      db.execute({
        sql: 'insert into users (id, email, name, role, created_at) values (?, ?, ?, ?, ?)',
        args: [`${PREFIX}user_1`, `${PREFIX}1@check.test`, 'Prueba', 'hacker', now],
      }),
    );

    // 2. El estado de una reserva, igual: lo decide la base.
    await expectRejection('estado fuera del enum (status = bogus)', /CHECK constraint failed/i, () =>
      db.execute({
        sql: 'insert into bookings (id, event_id, attendee_email, status, created_at) values (?, ?, ?, ?, ?)',
        args: [`${PREFIX}booking_bad`, eventId, `${PREFIX}bad@check.test`, 'bogus', now],
      }),
    );

    // 3. Un email reserva una sola vez el mismo evento: unique(event_id, attendee_email).
    await db.execute({
      sql: 'insert into bookings (id, event_id, attendee_email, status, created_at) values (?, ?, ?, ?, ?)',
      args: [bookingId, eventId, `${PREFIX}dup@check.test`, 'confirmed', now],
    });
    await expectRejection('reserva duplicada (mismo email y evento)', /UNIQUE constraint failed/i, () =>
      db.execute({
        sql: 'insert into bookings (id, event_id, attendee_email, status, created_at) values (?, ?, ?, ?, ?)',
        args: [`${PREFIX}booking_dup`, eventId, `${PREFIX}dup@check.test`, 'confirmed', now],
      }),
    );

    // 4. Una reserva no puede apuntar a un evento que no existe: foreign key.
    await expectRejection('reserva de un evento inexistente (FK)', /FOREIGN KEY constraint failed/i, () =>
      db.execute({
        sql: 'insert into bookings (id, event_id, attendee_email, status, created_at) values (?, ?, ?, ?, ?)',
        args: [`${PREFIX}booking_orphan`, `${PREFIX}no_such_event`, `${PREFIX}orphan@check.test`, 'confirmed', now],
      }),
    );

    // 5. Escanear dos veces el mismo QR es idempotente: unique(booking_id).
    await db.execute({
      sql: 'insert into check_ins (id, booking_id, checked_in_at, checked_in_by) values (?, ?, ?, ?)',
      args: [`${PREFIX}checkin_1`, bookingId, now, String(organizer.id)],
    });
    await expectRejection('check-in duplicado de la misma reserva', /UNIQUE constraint failed/i, () =>
      db.execute({
        sql: 'insert into check_ins (id, booking_id, checked_in_at, checked_in_by) values (?, ?, ?, ?)',
        args: [`${PREFIX}checkin_2`, bookingId, now, String(organizer.id)],
      }),
    );
  } finally {
    // Todo lo que este script creó se borra; el seed queda igual que estaba.
    await db.execute("delete from check_ins where substr(id, 1, 4) = 'chk_'");
    await db.execute("delete from bookings where substr(id, 1, 4) = 'chk_'");
    await db.execute("delete from users where substr(id, 1, 4) = 'chk_'");
  }

  console.log('Reglas verificadas contra la base:\n');
  for (const result of results) {
    console.log(`  ${result.ok ? 'OK  ' : 'FALLA'} ${result.label}`);
    console.log(`        ${result.detail}`);
  }

  const failed = results.filter((result) => !result.ok).length;
  console.log(
    failed === 0
      ? '\nTodo en orden: los constraints rechazan lo que tienen que rechazar.'
      : `\n${failed} comprobación(es) fallaron: la base no está imponiendo la integridad esperada.`,
  );
  if (failed > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
