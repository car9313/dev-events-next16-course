import { eq } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/libsql/migrator';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Alta de eventos contra una base real, migrada con el mismo DDL versionado.
 *
 * `lib/db/client.ts` resuelve la URL al importarse, así que el valor se fija en
 * `vi.hoisted` (corre antes de los imports). La base vive en memoria: nunca toca
 * `.data/dev.db` y no deja archivos que limpiar.
 */
vi.hoisted(() => {
  process.env.TURSO_DATABASE_URL = 'file::memory:';
});

// Sin red: la subida a ImageKit es un efecto externo ajeno a lo que se prueba.
vi.mock('../imagekit-upload', () => ({
  uploadToImageKit: vi.fn(async () => ({
    url: 'https://example.com/banner.png',
    fileId: 'test-file-id',
  })),
}));

// La sesión se inyecta acá: fuera de una request HTTP real no hay cookies.
const authState = vi.hoisted(() => ({
  user: null as {
    id: string;
    email: string;
    name: string;
    role: 'attendee' | 'organizer' | 'admin';
  } | null,
}));

vi.mock('../auth/guards', () => ({
  requireRole: vi.fn(async () => {
    if (!authState.user) return { ok: false, code: 'UNAUTHENTICATED' };
    if (authState.user.role !== 'organizer' && authState.user.role !== 'admin') {
      return { ok: false, code: 'FORBIDDEN' };
    }
    return { ok: true, user: authState.user };
  }),
}));

import { db } from '../db/client';
import { formatEventTime } from '../datetime';
import { events, users } from '../db/schema';
import { uploadToImageKit } from '../imagekit-upload';
import { createEventFromForm, getEventBySlug, getEventDetailBySlug } from './event.actions';

const ORGANIZER_ID = 'usr_actions_organizer';
const ORGANIZER_SESSION = {
  id: ORGANIZER_ID,
  email: 'organizer-actions@example.com',
  name: 'Organizadora de prueba',
  role: 'organizer' as const,
};

beforeAll(async () => {
  await migrate(db, { migrationsFolder: './drizzle' });
  await db.insert(users).values({
    id: ORGANIZER_ID,
    email: 'organizer-actions@example.com',
    name: 'Organizadora de prueba',
    role: 'organizer',
  });
});

afterAll(() => {
  // `Database` (lib/db/client.ts) anota el tipo sin el `$client` que `drizzle()` sí
  // devuelve; cerrarlo libera el handle del worker. La base es en memoria.
  const client = (db as typeof db & { $client: { close: () => void } }).$client;
  client.close();
});

beforeEach(() => {
  authState.user = ORGANIZER_SESSION;
});

type FormOptions = {
  /** `null` omite el campo del formulario por completo. */
  fields?: Record<string, string | null>;
  withImage?: boolean;
};

function buildForm({ fields = {}, withImage = true }: FormOptions = {}): FormData {
  const base: Record<string, string> = {
    title: 'Evento de prueba',
    description: 'Descripción del evento de prueba',
    date: '2026-03-15',
    time: '09:00',
  };

  const formData = new FormData();
  for (const [key, value] of Object.entries({ ...base, ...fields })) {
    if (value !== null) formData.set(key, value);
  }

  if (withImage) {
    formData.set('image', new File([new Uint8Array([1, 2, 3])], 'banner.png', { type: 'image/png' }));
  }

  return formData;
}

async function eventsByTitle(title: string) {
  return db.select().from(events).where(eq(events.title, title));
}

describe('createEventFromForm: autorización y organizador de la sesión', () => {
  it('rechaza con 400 el campo `organizer` heredado', async () => {
    const title = 'Evento con organizer heredado';
    const result = await createEventFromForm(
      buildForm({ fields: { title, organizer: 'Equipo DevEvents' } }),
    );

    expect(result).toMatchObject({ ok: false, status: 400 });
    if (result.ok) throw new Error('se esperaba un rechazo');
    expect(result.message).toMatch(/organizer/);
    expect(await eventsByTitle(title)).toHaveLength(0);
  });

  it('rechaza con 400 un organizerId en el formulario: el organizador sale de la sesión', async () => {
    const title = 'Evento con organizerId inyectado';
    const result = await createEventFromForm(
      buildForm({ fields: { title, organizerId: 'usr_no_existe' } }),
    );

    expect(result).toMatchObject({ ok: false, status: 400 });
    if (result.ok) throw new Error('se esperaba un rechazo');
    expect(result.message).toMatch(/organizerId/);
    expect(await eventsByTitle(title)).toHaveLength(0);
  });

  it('rechaza con 401 sin sesión, sin insertar ni subir imagen', async () => {
    authState.user = null;
    const upload = vi.mocked(uploadToImageKit);
    const before = upload.mock.calls.length;
    const title = 'Evento sin sesión';

    const result = await createEventFromForm(buildForm({ fields: { title } }));

    expect(result).toMatchObject({ ok: false, status: 401, code: 'UNAUTHENTICATED' });
    expect(await eventsByTitle(title)).toHaveLength(0);
    expect(upload.mock.calls.length).toBe(before);
  });

  it('rechaza con 403 a un attendee, sin insertar ni subir imagen', async () => {
    authState.user = {
      id: 'usr_attendee',
      email: 'attendee@example.com',
      name: 'Asistente',
      role: 'attendee',
    };
    const upload = vi.mocked(uploadToImageKit);
    const before = upload.mock.calls.length;
    const title = 'Evento de attendee';

    const result = await createEventFromForm(buildForm({ fields: { title } }));

    expect(result).toMatchObject({ ok: false, status: 403, code: 'FORBIDDEN' });
    expect(await eventsByTitle(title)).toHaveLength(0);
    expect(upload.mock.calls.length).toBe(before);
  });

  it('asigna el organizador de la sesión aunque el rol sea admin', async () => {
    authState.user = {
      id: 'usr_admin_creator',
      email: 'admin@example.com',
      name: 'Admin',
      role: 'admin',
    };
    await db.insert(users).values({
      id: 'usr_admin_creator',
      email: 'admin@example.com',
      name: 'Admin',
      role: 'admin',
    });

    const title = 'Evento de admin';
    const created = await createEventFromForm(buildForm({ fields: { title } }));
    expect(created.ok).toBe(true);
    if (!created.ok) throw new Error(created.message);

    const [saved] = await eventsByTitle(title);
    expect(saved.organizerId).toBe('usr_admin_creator');
  });
});

describe('createEventFromForm: cupo', () => {
  it('rechaza una capacidad no numérica con 400', async () => {
    const title = 'Evento con cupo inválido';
    const result = await createEventFromForm(buildForm({ fields: { title, capacity: 'abc' } }));

    expect(result).toMatchObject({ ok: false, status: 400 });
    if (result.ok) throw new Error('se esperaba un rechazo');
    expect(result.message).toMatch(/capacity/);
    expect(await eventsByTitle(title)).toHaveLength(0);
  });
});

describe('createEventFromForm: horarios', () => {
  it('deja endsAt en null cuando no se envía endTime', async () => {
    const title = 'Evento sin hora de fin';
    const result = await createEventFromForm(buildForm({ fields: { title } }));

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.message);
    expect(result.event.endsAt).toBeNull();

    const [saved] = await eventsByTitle(title);
    expect(saved.endsAt).toBeNull();
  });

  it('rechaza un endTime anterior a startsAt con 400', async () => {
    const title = 'Evento con fin anterior al inicio';
    const result = await createEventFromForm(
      buildForm({ fields: { title, time: '18:00', endTime: '09:00' } }),
    );

    expect(result).toMatchObject({ ok: false, status: 400 });
    if (result.ok) throw new Error('se esperaba un rechazo');
    expect(result.message).toMatch(/endTime/);
    expect(await eventsByTitle(title)).toHaveLength(0);
  });

  it('guarda 09:00 y lo vuelve a mostrar como 09:00 sin depender del huso del servidor', async () => {
    const title = 'Evento con hora matinal';
    const result = await createEventFromForm(buildForm({ fields: { title, time: '09:00' } }));

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.message);

    const [saved] = await eventsByTitle(title);
    expect(saved.startsAt.toISOString()).toBe('2026-03-15T09:00:00.000Z');
    // Lo que ve la persona en la página: el formateo va en UTC a propósito.
    expect(formatEventTime(saved.startsAt)).toBe('09:00');
  });
});

describe('createEventFromForm: slug', () => {
  it('genera un slug no vacío cuando el título no tiene caracteres latinos', async () => {
    const title = '日本語イベント';
    const result = await createEventFromForm(buildForm({ fields: { title } }));

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.message);

    const [saved] = await eventsByTitle(title);
    expect(saved.slug).not.toBe('');
    expect(saved.slug).toMatch(/^evt-[0-9a-f]{8}$/);
    expect(result.event.slug).toBe(saved.slug);
  });
});

describe('getEventDetailBySlug', () => {
  it('resuelve el nombre del organizador en lugar de exponer su id', async () => {
    const title = 'Evento con organizadora conocida';
    const created = await createEventFromForm(buildForm({ fields: { title } }));
    if (!created.ok) throw new Error(created.message);

    const detail = await getEventDetailBySlug(created.event.slug);
    expect(detail?.organizerName).toBe('Organizadora de prueba');
    expect(detail?.organizerId).toBe(ORGANIZER_ID);
  });

  it('devuelve null para un slug que no existe', async () => {
    expect(await getEventDetailBySlug('no-existe')).toBeNull();
  });
});

describe('createEventFromForm: bordes del cupo', () => {
  it('rechaza 0, negativos y fracciones; sin cupo queda null', async () => {
    for (const value of ['0', '-3', '1.5']) {
      const title = `Evento con cupo ${value}`;
      const result = await createEventFromForm(buildForm({ fields: { title, capacity: value } }));

      expect(result).toMatchObject({ ok: false, status: 400 });
      if (result.ok) throw new Error('se esperaba un rechazo');
      expect(result.message).toMatch(/capacity/);
      expect(await eventsByTitle(title)).toHaveLength(0);
    }

    const title = 'Evento sin cupo';
    const result = await createEventFromForm(buildForm({ fields: { title, capacity: null } }));
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.message);
    expect(result.event.capacity).toBeNull();
  });
});

describe('createEventFromForm: efectos externos', () => {
  it('no sube la imagen cuando rechaza la entrada', async () => {
    const upload = vi.mocked(uploadToImageKit);
    const before = upload.mock.calls.length;

    await createEventFromForm(buildForm({ fields: { capacity: 'abc' } }));
    await createEventFromForm(buildForm({ fields: { organizerId: 'usr_no_existe' } }));
    await createEventFromForm(buildForm({ fields: { organizer: 'Equipo DevEvents' } }));
    await createEventFromForm(buildForm({ fields: { time: '18:00', endTime: '09:00' } }));

    // Validar después de subir gastaría una subida por cada formulario inválido.
    expect(upload.mock.calls.length).toBe(before);
  });
});

describe('createEventFromForm: formatos de fecha', () => {
  it('acepta una fecha sin hora y respeta la zona cuando ya viene puesta', async () => {
    const dateOnly = await createEventFromForm(
      buildForm({ fields: { date: '2026-03-15', time: null } }),
    );
    if (!dateOnly.ok) throw new Error(dateOnly.message);
    expect(dateOnly.event.startsAt.toISOString()).toBe('2026-03-15T00:00:00.000Z');

    const withZ = await createEventFromForm(
      buildForm({ fields: { date: '2026-03-15T09:00:00Z', time: null } }),
    );
    if (!withZ.ok) throw new Error(withZ.message);
    expect(withZ.event.startsAt.toISOString()).toBe('2026-03-15T09:00:00.000Z');

    const withOffset = await createEventFromForm(
      buildForm({ fields: { date: '2026-03-15T09:00:00+02:00', time: null } }),
    );
    if (!withOffset.ok) throw new Error(withOffset.message);
    expect(withOffset.event.startsAt.toISOString()).toBe('2026-03-15T07:00:00.000Z');
  });

  it('trata como UTC una fecha y hora separadas por espacio', async () => {
    const result = await createEventFromForm(
      buildForm({ fields: { date: '2026-03-15 09:00', time: null } }),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.message);
    expect(result.event.startsAt.toISOString()).toBe('2026-03-15T09:00:00.000Z');
  });
});

describe('getEventBySlug: contrato de la API', () => {
  it('no expone el nombre del organizador: ese dato es solo del detalle', async () => {
    const created = await createEventFromForm(
      buildForm({ fields: { title: 'Evento con contrato congelado' } }),
    );
    if (!created.ok) throw new Error(created.message);

    const api = await getEventBySlug(created.event.slug);
    const detail = await getEventDetailBySlug(created.event.slug);
    expect(api).not.toBeNull();
    expect(detail).not.toBeNull();
    expect('organizerName' in api!).toBe(false);
    expect(Object.keys(api!).sort()).toEqual(
      Object.keys(detail!)
        .filter((key) => key !== 'organizerName')
        .sort(),
    );
  });
});

describe('createEventFromForm: slug aleatorio', () => {
  it('da slugs distintos a dos títulos sin caracteres latinos', async () => {
    const first = await createEventFromForm(buildForm({ fields: { title: '日本語イベント' } }));
    const second = await createEventFromForm(buildForm({ fields: { title: '日本語カンファレンス' } }));
    if (!first.ok) throw new Error(first.message);
    if (!second.ok) throw new Error(second.message);

    expect(first.event.slug).not.toBe(second.event.slug);
    expect(await getEventBySlug(second.event.slug)).not.toBeNull();
  });
});
