import { eq } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/libsql/migrator';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Eventos (alta, edición, borrado y listado del panel) contra una base real,
 * migrada con el mismo DDL versionado. La base vive en memoria y la sesión se
 * inyecta con mocks (fuera de una request HTTP no hay cookies).
 */
vi.hoisted(() => {
  process.env.TURSO_DATABASE_URL = 'file::memory:';
});

vi.mock('../image-storage', () => ({
  storeImage: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  redirect: vi.fn(),
}));

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}));

const authState = vi.hoisted(() => ({
  user: null as {
    id: string;
    email: string;
    name: string;
    role: 'attendee' | 'organizer' | 'admin';
  } | null,
}));

vi.mock('../auth/guards', async () => {
  const { can } = await vi.importActual<typeof import('../auth/permissions')>('../auth/permissions');
  return {
    requireRole: vi.fn(async () => {
      if (!authState.user) return { ok: false, code: 'UNAUTHENTICATED' };
      if (authState.user.role !== 'organizer' && authState.user.role !== 'admin') {
        return { ok: false, code: 'FORBIDDEN' };
      }
      return { ok: true, user: authState.user };
    }),
    requirePermission: vi.fn(async (permission: Parameters<typeof can>[1]) => {
      if (!authState.user) return { ok: false, code: 'UNAUTHENTICATED' };
      if (!can(authState.user.role, permission)) return { ok: false, code: 'FORBIDDEN' };
      return { ok: true, user: authState.user };
    }),
  };
});

import { db } from '../db/client';
import { formatEventTime } from '../datetime';
import { bookings, eventTags, events, users } from '../db/schema';
import { storeImage } from '../image-storage';
import {
  createEventFromForm,
  deleteEvent,
  getEventBySlug,
  getEventCatalogFacets,
  getEventDetailBySlug,
  getEventsPage,
  getManagedEventById,
  getManagedEvents,
  getUpcomingEvents,
  updateEventFromForm,
} from './event.actions';

const ORGANIZER_ID = 'usr_actions_organizer';
const OTHER_ORGANIZER_ID = 'usr_other_organizer';
const ADMIN_ID = 'usr_admin_actions';

const ORGANIZER_SESSION = {
  id: ORGANIZER_ID,
  email: 'organizer-actions@example.com',
  name: 'Organizadora de prueba',
  role: 'organizer' as const,
};
const OTHER_SESSION = {
  id: OTHER_ORGANIZER_ID,
  email: 'other-actions@example.com',
  name: 'Otro Organizador',
  role: 'organizer' as const,
};
const ADMIN_SESSION = {
  id: ADMIN_ID,
  email: 'admin-actions@example.com',
  name: 'Admin de prueba',
  role: 'admin' as const,
};
const ATTENDEE_SESSION = {
  id: 'usr_actions_attendee',
  email: 'attendee-actions@example.com',
  name: 'Asistente de prueba',
  role: 'attendee' as const,
};

const VALID_PNG_BYTES = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function makePngFile(name = 'banner.png'): File {
  return new File([new Uint8Array(VALID_PNG_BYTES)], name, { type: 'image/png' });
}

function setUser(user: typeof authState.user) {
  authState.user = user;
}

beforeAll(async () => {
  await migrate(db, { migrationsFolder: './drizzle' });
  await db.insert(users).values([
    { id: ORGANIZER_ID, email: ORGANIZER_SESSION.email, name: ORGANIZER_SESSION.name, role: 'organizer' },
    { id: OTHER_ORGANIZER_ID, email: OTHER_SESSION.email, name: OTHER_SESSION.name, role: 'organizer' },
    { id: ADMIN_ID, email: ADMIN_SESSION.email, name: ADMIN_SESSION.name, role: 'admin' },
  ]);
});

afterAll(() => {
  const client = (db as typeof db & { $client: { close: () => void } }).$client;
  client.close();
});

beforeEach(() => {
  authState.user = ORGANIZER_SESSION;
  vi.mocked(storeImage).mockReset();
  vi.mocked(storeImage).mockResolvedValue({
    ok: true,
    url: 'https://example.com/banner.png',
    fileId: 'test-file-id',
  });
});

type FormOptions = {
  fields?: Record<string, string | null>;
  image?: File | null;
};

function buildForm({ fields = {}, image }: FormOptions = {}): FormData {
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

  if (image !== null) {
    formData.set('image', image ?? makePngFile());
  }

  return formData;
}

async function eventsByTitle(title: string) {
  return db.select().from(events).where(eq(events.title, title));
}

async function createEvent(title: string, session = ORGANIZER_SESSION) {
  setUser(session);
  const result = await createEventFromForm(buildForm({ fields: { title } }));
  if (!result.ok) throw new Error(`No se pudo crear el evento de prueba: ${result.message}`);
  return result.event;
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

  it('rechaza con 401 sin sesión, sin insertar ni guardar la imagen', async () => {
    setUser(null);
    const title = 'Evento sin sesión';

    const result = await createEventFromForm(buildForm({ fields: { title } }));

    expect(result).toMatchObject({ ok: false, status: 401, code: 'UNAUTHENTICATED' });
    expect(await eventsByTitle(title)).toHaveLength(0);
    expect(storeImage).not.toHaveBeenCalled();
  });

  it('rechaza con 403 a un attendee, sin insertar ni guardar la imagen', async () => {
    setUser(ATTENDEE_SESSION);
    const title = 'Evento de attendee';

    const result = await createEventFromForm(buildForm({ fields: { title } }));

    expect(result).toMatchObject({ ok: false, status: 403, code: 'FORBIDDEN' });
    expect(await eventsByTitle(title)).toHaveLength(0);
    expect(storeImage).not.toHaveBeenCalled();
  });

  it('asigna el organizador de la sesión aunque el rol sea admin', async () => {
    setUser(ADMIN_SESSION);
    const title = 'Evento de admin';
    const created = await createEventFromForm(buildForm({ fields: { title } }));
    expect(created.ok).toBe(true);
    if (!created.ok) throw new Error(created.message);

    const [saved] = await eventsByTitle(title);
    expect(saved.organizerId).toBe(ADMIN_ID);
  });
});

describe('createEventFromForm: validación de campos', () => {
  it('rechaza una capacidad no numérica con 400', async () => {
    const title = 'Evento con cupo inválido';
    const result = await createEventFromForm(buildForm({ fields: { title, capacity: 'abc' } }));

    expect(result).toMatchObject({ ok: false, status: 400 });
    if (result.ok) throw new Error('se esperaba un rechazo');
    expect(result.fieldErrors?.capacity).toMatch(/capacidad/i);
    expect(await eventsByTitle(title)).toHaveLength(0);
  });

  it('rechaza campos obligatorios faltantes con errores por campo', async () => {
    const result = await createEventFromForm(
      buildForm({ fields: { title: null, description: null, date: null } }),
    );

    expect(result).toMatchObject({ ok: false, status: 400 });
    if (result.ok) throw new Error('se esperaba un rechazo');
    expect(result.fieldErrors?.title).toMatch(/título/i);
    expect(result.fieldErrors?.description).toMatch(/descripción/i);
    expect(result.fieldErrors?.date).toMatch(/fecha/i);
    expect(storeImage).not.toHaveBeenCalled();
  });

  it('rechaza 0, negativos y fracciones; sin cupo queda null', async () => {
    for (const value of ['0', '-3', '1.5']) {
      const title = `Evento con cupo ${value}`;
      const result = await createEventFromForm(buildForm({ fields: { title, capacity: value } }));

      expect(result).toMatchObject({ ok: false, status: 400 });
      if (result.ok) throw new Error('se esperaba un rechazo');
      expect(result.fieldErrors?.capacity).toMatch(/capacidad/i);
      expect(await eventsByTitle(title)).toHaveLength(0);
    }

    const title = 'Evento sin cupo';
    const result = await createEventFromForm(buildForm({ fields: { title, capacity: null } }));
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.message);
    expect(result.event.capacity).toBeNull();
  });

  it('rechaza un endTime anterior a startsAt con 400', async () => {
    const title = 'Evento con fin anterior al inicio';
    const result = await createEventFromForm(
      buildForm({ fields: { title, time: '18:00', endTime: '09:00' } }),
    );

    expect(result).toMatchObject({ ok: false, status: 400 });
    if (result.ok) throw new Error('se esperaba un rechazo');
    expect(result.fieldErrors?.endTime).toMatch(/hora de fin/i);
    expect(await eventsByTitle(title)).toHaveLength(0);
  });

  it('deja endsAt en null cuando no se envía endTime', async () => {
    const title = 'Evento sin hora de fin';
    const result = await createEventFromForm(buildForm({ fields: { title } }));

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.message);
    expect(result.event.endsAt).toBeNull();

    const [saved] = await eventsByTitle(title);
    expect(saved.endsAt).toBeNull();
  });

  it('guarda 09:00 y lo vuelve a mostrar como 09:00 sin depender del huso del servidor', async () => {
    const title = 'Evento con hora matinal';
    const result = await createEventFromForm(buildForm({ fields: { title, time: '09:00' } }));

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.message);

    const [saved] = await eventsByTitle(title);
    expect(saved.startsAt.toISOString()).toBe('2026-03-15T09:00:00.000Z');
    expect(formatEventTime(saved.startsAt)).toBe('09:00');
  });
});

describe('createEventFromForm: imagen (F2)', () => {
  it('rechaza un .exe renombrado a .png sin consumir una subida ni crear el evento', async () => {
    const title = 'Evento con exe disfrazado';
    const exeFile = new File([new Uint8Array([0x4d, 0x5a, 0x90, 0x00])], 'virus.png', {
      type: 'image/png',
    });

    const result = await createEventFromForm(buildForm({ fields: { title }, image: exeFile }));

    expect(result).toMatchObject({ ok: false, status: 400, code: 'VALIDATION_ERROR' });
    if (result.ok) throw new Error('se esperaba un rechazo');
    expect(result.fieldErrors?.image).toMatch(/no parece una imagen válida/i);
    expect(storeImage).not.toHaveBeenCalled();
    expect(await eventsByTitle(title)).toHaveLength(0);
  });

  it('rechaza una imagen de más de 5 MB sin guardarla', async () => {
    const title = 'Evento con imagen gigante';
    const bigFile = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'grande.png', {
      type: 'image/png',
    });

    const result = await createEventFromForm(buildForm({ fields: { title }, image: bigFile }));

    expect(result).toMatchObject({ ok: false, status: 400 });
    if (result.ok) throw new Error('se esperaba un rechazo');
    expect(result.fieldErrors?.image).toMatch(/5 MB/);
    expect(storeImage).not.toHaveBeenCalled();
    expect(await eventsByTitle(title)).toHaveLength(0);
  });

  it('exige imagen en el alta', async () => {
    const title = 'Evento sin imagen';
    const result = await createEventFromForm(buildForm({ fields: { title }, image: null }));

    expect(result).toMatchObject({ ok: false, status: 400 });
    if (result.ok) throw new Error('se esperaba un rechazo');
    expect(result.fieldErrors?.image).toMatch(/imagen/i);
    expect(storeImage).not.toHaveBeenCalled();
    expect(await eventsByTitle(title)).toHaveLength(0);
  });

  it('no guarda la imagen cuando rechaza la entrada', async () => {
    await createEventFromForm(buildForm({ fields: { capacity: 'abc' } }));
    await createEventFromForm(buildForm({ fields: { organizerId: 'usr_no_existe' } }));
    await createEventFromForm(buildForm({ fields: { organizer: 'Equipo DevEvents' } }));
    await createEventFromForm(buildForm({ fields: { time: '18:00', endTime: '09:00' } }));

    expect(storeImage).not.toHaveBeenCalled();
  });

  it('devuelve error de dominio si el almacén falla y no crea el evento', async () => {
    vi.mocked(storeImage).mockResolvedValueOnce({
      ok: false,
      code: 'IMAGE_UPLOAD_FAILED',
      message: 'No se pudo subir la imagen. Intentá de nuevo.',
    });
    const title = 'Evento con fallo de almacén';

    const result = await createEventFromForm(buildForm({ fields: { title } }));

    expect(result).toMatchObject({ ok: false, status: 500, code: 'IMAGE_UPLOAD_FAILED' });
    expect(await eventsByTitle(title)).toHaveLength(0);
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

  it('usa el slug explícito normalizado y rechaza uno duplicado con error por campo', async () => {
    const first = await createEventFromForm(
      buildForm({ fields: { title: 'Evento con slug propio', slug: 'Mi Slug Custom!' } }),
    );
    expect(first.ok).toBe(true);
    if (!first.ok) throw new Error(first.message);
    expect(first.event.slug).toBe('mi-slug-custom');

    const second = await createEventFromForm(
      buildForm({ fields: { title: 'Evento con slug repetido', slug: 'mi-slug-custom' } }),
    );
    expect(second).toMatchObject({ ok: false, status: 400 });
    if (second.ok) throw new Error('se esperaba un rechazo');
    expect(second.fieldErrors?.slug).toMatch(/ya existe/i);
    expect(await eventsByTitle('Evento con slug repetido')).toHaveLength(0);
  });

  it('da slugs distintos a dos títulos sin caracteres latinos', async () => {
    const first = await createEventFromForm(buildForm({ fields: { title: '日本語イベント' } }));
    const second = await createEventFromForm(
      buildForm({ fields: { title: '日本語カンファレンス' } }),
    );
    if (!first.ok) throw new Error(first.message);
    if (!second.ok) throw new Error(second.message);

    expect(first.event.slug).not.toBe(second.event.slug);
    expect(await getEventBySlug(second.event.slug)).not.toBeNull();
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

describe('getEventDetailBySlug y contrato de la API', () => {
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

describe('updateEventFromForm: edición de eventos propios', () => {
  it('actualiza campos, reemplaza tags y agenda y conserva la imagen si no se envía una nueva', async () => {
    const event = await createEventFromForm(
      buildForm({
        fields: { title: 'Evento a editar', tags: 'react, nextjs', agenda: 'Charla 1\nCharla 2' },
      }),
    );
    if (!event.ok) throw new Error(event.message);
    const id = event.event.id;
    const originalSlug = event.event.slug;
    vi.mocked(storeImage).mockClear();

    const result = await updateEventFromForm(
      id,
      buildForm({
        fields: {
          title: 'Evento editado',
          description: 'Descripción editada',
          date: '2026-04-01',
          time: '10:00',
          tags: 'vue',
          agenda: 'Nueva charla',
        },
        image: null,
      }),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.message);
    expect(result.event.title).toBe('Evento editado');
    expect(result.event.slug).toBe(originalSlug);
    expect(result.event.imageUrl).toBe('https://example.com/banner.png');
    expect(result.event.tags).toEqual(['vue']);
    expect(result.event.agenda).toEqual(['Nueva charla']);
    expect(storeImage).not.toHaveBeenCalled();

    const [saved] = await eventsByTitle('Evento editado');
    expect(saved.description).toBe('Descripción editada');
    expect(saved.startsAt.toISOString()).toBe('2026-04-01T10:00:00.000Z');
  });

  it('sube la imagen nueva cuando se envía una válida', async () => {
    const event = await createEvent('Evento con imagen nueva');
    vi.mocked(storeImage).mockReset();
    vi.mocked(storeImage).mockResolvedValueOnce({
      ok: true,
      url: 'https://example.com/nueva.png',
      fileId: 'nuevo-id',
    });

    const result = await updateEventFromForm(
      event.id,
      buildForm({ fields: { title: 'Evento con imagen nueva' }, image: makePngFile('nueva.png') }),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.message);
    expect(result.event.imageUrl).toBe('https://example.com/nueva.png');
    expect(storeImage).toHaveBeenCalledTimes(1);
  });

  it('rechaza una imagen inválida sin guardarla y sin modificar el evento', async () => {
    const event = await createEvent('Evento protegido ante imagen inválida');
    vi.mocked(storeImage).mockClear();
    const badImage = new File([new Uint8Array([0x4d, 0x5a])], 'virus.png', {
      type: 'image/png',
    });

    const result = await updateEventFromForm(
      event.id,
      buildForm({
        fields: { title: 'Título que no debe guardarse' },
        image: badImage,
      }),
    );

    expect(result).toMatchObject({ ok: false, status: 400 });
    if (result.ok) throw new Error('se esperaba un rechazo');
    expect(result.fieldErrors?.image).toMatch(/no parece una imagen válida/i);
    expect(storeImage).not.toHaveBeenCalled();
    expect(await eventsByTitle('Título que no debe guardarse')).toHaveLength(0);
    expect(await eventsByTitle('Evento protegido ante imagen inválida')).toHaveLength(1);
  });

  it('un organizador no puede editar el evento de otro (403, nada cambia)', async () => {
    const event = await createEvent('Evento ajeno para editar');
    setUser(OTHER_SESSION);
    vi.mocked(storeImage).mockClear();

    const result = await updateEventFromForm(
      event.id,
      buildForm({ fields: { title: 'Hackeado' }, image: null }),
    );

    expect(result).toMatchObject({ ok: false, status: 403, code: 'FORBIDDEN' });
    expect(storeImage).not.toHaveBeenCalled();
    expect(await eventsByTitle('Hackeado')).toHaveLength(0);
    expect(await eventsByTitle('Evento ajeno para editar')).toHaveLength(1);
  });

  it('rechaza con 403 a un attendee y con 401 sin sesión', async () => {
    const event = await createEvent('Evento para roles sin permiso');
    setUser(ATTENDEE_SESSION);
    await expect(
      updateEventFromForm(event.id, buildForm({ fields: { title: 'x' }, image: null })),
    ).resolves.toMatchObject({ ok: false, status: 403, code: 'FORBIDDEN' });

    setUser(null);
    await expect(
      updateEventFromForm(event.id, buildForm({ fields: { title: 'x' }, image: null })),
    ).resolves.toMatchObject({ ok: false, status: 401, code: 'UNAUTHENTICATED' });
  });

  it('un admin puede editar el evento de un organizador sin cambiar el dueño', async () => {
    const event = await createEvent('Evento editable por admin');
    setUser(ADMIN_SESSION);

    const result = await updateEventFromForm(
      event.id,
      buildForm({ fields: { title: 'Evento editado por admin' }, image: null }),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.message);
    expect(result.event.organizerId).toBe(ORGANIZER_ID);
    expect(result.event.title).toBe('Evento editado por admin');
  });

  it('rechaza organizerId en la edición sin cambiar el dueño', async () => {
    const event = await createEvent('Evento con dueño fijo');

    const result = await updateEventFromForm(
      event.id,
      buildForm({ fields: { title: 'Intento de cambio de dueño', organizerId: OTHER_ORGANIZER_ID }, image: null }),
    );

    expect(result).toMatchObject({ ok: false, status: 400 });
    if (result.ok) throw new Error('se esperaba un rechazo');
    expect(result.message).toMatch(/organizerId/);

    const [saved] = await eventsByTitle('Evento con dueño fijo');
    expect(saved.organizerId).toBe(ORGANIZER_ID);
  });

  it('valida slug único al cambiarlo y permite uno nuevo libre', async () => {
    const first = await createEvent('Evento con slug A');
    const second = await createEvent('Evento con slug B');

    const conflict = await updateEventFromForm(
      first.id,
      buildForm({ fields: { title: 'Evento con slug A', slug: second.slug }, image: null }),
    );
    expect(conflict).toMatchObject({ ok: false, status: 400 });
    if (conflict.ok) throw new Error('se esperaba un rechazo');
    expect(conflict.fieldErrors?.slug).toMatch(/ya existe/i);

    const ok = await updateEventFromForm(
      first.id,
      buildForm({ fields: { title: 'Evento con slug A', slug: 'Nuevo Slug Libre' }, image: null }),
    );
    expect(ok.ok).toBe(true);
    if (!ok.ok) throw new Error(ok.message);
    expect(ok.event.slug).toBe('nuevo-slug-libre');
  });

  it('devuelve 404 si el evento no existe', async () => {
    await expect(
      updateEventFromForm('evt_no_existe', buildForm({ fields: { title: 'x' }, image: null })),
    ).resolves.toMatchObject({ ok: false, status: 404, code: 'NOT_FOUND' });
  });
});

describe('deleteEvent', () => {
  it('el dueño borra su evento (y sus tags) y desaparece del detalle', async () => {
    const event = await createEventFromForm(
      buildForm({ fields: { title: 'Evento para borrar propio', tags: 'react' } }),
    );
    if (!event.ok) throw new Error(event.message);

    await expect(deleteEvent(event.event.id)).resolves.toEqual({ ok: true });

    expect(await getEventBySlug(event.event.slug)).toBeNull();
    const remainingTags = await db
      .select()
      .from(eventTags)
      .where(eq(eventTags.eventId, event.event.id));
    expect(remainingTags).toHaveLength(0);
  });

  it('otro organizador recibe 403 y el evento sigue existiendo', async () => {
    const event = await createEvent('Evento ajeno para borrar');
    setUser(OTHER_SESSION);

    await expect(deleteEvent(event.id)).resolves.toMatchObject({
      ok: false,
      status: 403,
      code: 'FORBIDDEN',
    });
    expect(await getEventBySlug(event.slug)).not.toBeNull();
  });

  it('un attendee recibe 403 y sin sesión 401', async () => {
    const event = await createEvent('Evento para borrar sin permiso');
    setUser(ATTENDEE_SESSION);
    await expect(deleteEvent(event.id)).resolves.toMatchObject({ ok: false, status: 403 });
    setUser(null);
    await expect(deleteEvent(event.id)).resolves.toMatchObject({ ok: false, status: 401 });
    expect(await getEventBySlug(event.slug)).not.toBeNull();
  });

  it('un admin puede borrar el evento de un organizador', async () => {
    const event = await createEvent('Evento borrado por admin');
    setUser(ADMIN_SESSION);

    await expect(deleteEvent(event.id)).resolves.toEqual({ ok: true });
    expect(await getEventBySlug(event.slug)).toBeNull();
  });

  it('devuelve 404 si el evento no existe', async () => {
    await expect(deleteEvent('evt_no_existe')).resolves.toMatchObject({
      ok: false,
      status: 404,
      code: 'NOT_FOUND',
    });
  });
});

describe('listado y acceso del panel', () => {
  it('getManagedEvents: el organizador ve solo lo propio y el admin ve todo', async () => {
    const own = await createEvent('Evento propio del listado', ORGANIZER_SESSION);
    const other = await createEvent('Evento ajeno del listado', OTHER_SESSION);

    setUser(ORGANIZER_SESSION);
    const organizerEvents = await getManagedEvents();
    expect(organizerEvents.some((event) => event.id === own.id)).toBe(true);
    expect(organizerEvents.some((event) => event.id === other.id)).toBe(false);
    expect(organizerEvents.every((event) => event.organizerId === ORGANIZER_ID)).toBe(true);

    setUser(ADMIN_SESSION);
    const adminEvents = await getManagedEvents();
    expect(adminEvents.some((event) => event.id === own.id)).toBe(true);
    expect(adminEvents.some((event) => event.id === other.id)).toBe(true);
  });

  it('getManagedEvents devuelve vacío a attendee y sin sesión', async () => {
    setUser(ATTENDEE_SESSION);
    expect(await getManagedEvents()).toEqual([]);
    setUser(null);
    expect(await getManagedEvents()).toEqual([]);
  });

  it('getManagedEventById: propio sí, ajeno no, admin sí, attendee no', async () => {
    const event = await createEvent('Evento por id del panel');

    setUser(ORGANIZER_SESSION);
    const own = await getManagedEventById(event.id);
    expect(own?.id).toBe(event.id);

    setUser(OTHER_SESSION);
    expect(await getManagedEventById(event.id)).toBeNull();

    setUser(ADMIN_SESSION);
    expect((await getManagedEventById(event.id))?.id).toBe(event.id);

    setUser(ATTENDEE_SESSION);
    expect(await getManagedEventById(event.id)).toBeNull();
  });
});

describe('updateEventFromForm: capacidad contra reservas confirmadas (R2)', () => {
  async function insertBooking(eventId: string, email: string, status: 'confirmed' | 'cancelled') {
    await db.insert(bookings).values({
      id: crypto.randomUUID(),
      eventId,
      attendeeEmail: email,
      userId: ORGANIZER_ID,
      status,
    });
  }

  it('rechaza bajar la capacidad por debajo de las reservas confirmadas sin guardar la imagen', async () => {
    const title = `Evento con reservas ${crypto.randomUUID()}`;
    const created = await createEventFromForm(
      buildForm({ fields: { title, capacity: '3' } }),
    );
    if (!created.ok) throw new Error(created.message);
    await insertBooking(created.event.id, 'b1@example.com', 'confirmed');
    await insertBooking(created.event.id, 'b2@example.com', 'confirmed');
    await insertBooking(created.event.id, 'c1@example.com', 'cancelled');
    vi.mocked(storeImage).mockClear();

    const result = await updateEventFromForm(
      created.event.id,
      buildForm({
        fields: { title, capacity: '1' },
        image: makePngFile('nueva.png'),
      }),
    );

    expect(result).toMatchObject({ ok: false, status: 400 });
    if (result.ok) throw new Error('se esperaba un rechazo');
    expect(result.fieldErrors?.capacity).toMatch(/confirmadas \(2\)/);
    expect(storeImage).not.toHaveBeenCalled();
    const [saved] = await eventsByTitle(title);
    expect(saved.capacity).toBe(3);
  });

  it('permite igualar las confirmadas, subir el cupo o dejarlo sin límite; las canceladas no cuentan', async () => {
    const title = `Evento cupo ajustable ${crypto.randomUUID()}`;
    const created = await createEventFromForm(
      buildForm({ fields: { title, capacity: '3' } }),
    );
    if (!created.ok) throw new Error(created.message);
    await insertBooking(created.event.id, 'b1@example.com', 'confirmed');
    await insertBooking(created.event.id, 'b2@example.com', 'confirmed');
    await insertBooking(created.event.id, 'c1@example.com', 'cancelled');

    for (const capacity of ['2', '5']) {
      const result = await updateEventFromForm(
        created.event.id,
        buildForm({ fields: { title, capacity }, image: null }),
      );
      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error(result.message);
      expect(result.event.capacity).toBe(Number(capacity));
    }

    const unlimited = await updateEventFromForm(
      created.event.id,
      buildForm({ fields: { title, capacity: null }, image: null }),
    );
    expect(unlimited.ok).toBe(true);
    if (!unlimited.ok) throw new Error(unlimited.message);
    expect(unlimited.event.capacity).toBeNull();
  });
});

const DAY_MS = 24 * 60 * 60 * 1000;

async function createCatalogEvent(options: {
  title: string;
  startsAt: Date;
  mode?: string;
  tags?: string;
}) {
  setUser(ORGANIZER_SESSION);
  const fields: Record<string, string | null> = {
    title: options.title,
    date: options.startsAt.toISOString(),
    time: null,
    mode: options.mode ?? 'Presencial',
  };
  if (options.tags !== undefined) fields.tags = options.tags;
  const result = await createEventFromForm(buildForm({ fields }));
  if (!result.ok) throw new Error(result.message);
  return result.event;
}

describe('getUpcomingEvents (F3.7)', () => {
  it('devuelve solo futuros, ordenados por inicio ascendente y con límite', async () => {
    const far = await createCatalogEvent({
      title: `Evento lejano ${crypto.randomUUID()}`,
      startsAt: new Date(Date.now() + 20 * DAY_MS),
    });
    const near = await createCatalogEvent({
      title: `Evento cercano ${crypto.randomUUID()}`,
      startsAt: new Date(Date.now() + 5 * DAY_MS),
    });
    const past = await createCatalogEvent({
      title: `Evento pasado ${crypto.randomUUID()}`,
      startsAt: new Date(Date.now() - DAY_MS),
    });

    const result = await getUpcomingEvents({ limit: 2 });

    expect(result).toHaveLength(2);
    expect(result.map((event) => event.id)).toEqual([near.id, far.id]);
    expect(result.some((event) => event.id === past.id)).toBe(false);
  });
});

describe('getEventsPage (F3.7)', () => {
  it('filtra por mode, ordena próximos asc / pasados desc, pagina y clampa páginas fuera de rango', async () => {
    const mode = `Mode Cat ${crypto.randomUUID()}`;
    const base = Date.now();
    const third = await createCatalogEvent({
      title: `Catalogo Tercero ${mode}`,
      startsAt: new Date(base + 3 * DAY_MS),
      mode,
    });
    const first = await createCatalogEvent({
      title: `Catalogo Primero ${mode}`,
      startsAt: new Date(base + 1 * DAY_MS),
      mode,
    });
    const second = await createCatalogEvent({
      title: `Catalogo Segundo ${mode}`,
      startsAt: new Date(base + 2 * DAY_MS),
      mode,
    });
    const past = await createCatalogEvent({
      title: `Catalogo Pasado ${mode}`,
      startsAt: new Date(base - 1 * DAY_MS),
      mode,
    });

    const page1 = await getEventsPage({ mode, view: 'upcoming', page: 1, pageSize: 2 });
    expect(page1.total).toBe(3);
    expect(page1.totalPages).toBe(2);
    expect(page1.page).toBe(1);
    expect(page1.events.map((event) => event.id)).toEqual([first.id, second.id]);

    const page2 = await getEventsPage({ mode, view: 'upcoming', page: 2, pageSize: 2 });
    expect(page2.events.map((event) => event.id)).toEqual([third.id]);

    const outOfRange = await getEventsPage({ mode, view: 'upcoming', page: 99, pageSize: 2 });
    expect(outOfRange.page).toBe(2);
    expect(outOfRange.events.map((event) => event.id)).toEqual([third.id]);

    const pastPage = await getEventsPage({ mode, view: 'past', page: 1, pageSize: 9 });
    expect(pastPage.total).toBe(1);
    expect(pastPage.events.map((event) => event.id)).toEqual([past.id]);
  });

  it('busca por texto sin distinguir mayúsculas y con comodines literales, y filtra por tag', async () => {
    const unique = crypto.randomUUID().slice(0, 8);
    const mode = `Mode Q ${unique}`;
    const tag = `tag-${unique}`;
    const future = Date.now() + 10 * DAY_MS;
    const target = await createCatalogEvent({
      title: `Workshop F37${unique} 100% real`,
      startsAt: new Date(future),
      mode,
      tags: `${tag}, react`,
    });
    const other = await createCatalogEvent({
      title: `Otro encuentro distinto`,
      startsAt: new Date(future + DAY_MS),
      mode,
      tags: tag,
    });

    const byQuery = await getEventsPage({
      q: `f37${unique.toUpperCase()}`,
      mode,
      view: 'upcoming',
    });
    expect(byQuery.total).toBe(1);
    expect(byQuery.events.map((event) => event.id)).toEqual([target.id]);

    const literalPercent = await getEventsPage({ q: '%', mode, view: 'upcoming' });
    expect(literalPercent.total).toBe(1);
    expect(literalPercent.events.map((event) => event.id)).toEqual([target.id]);

    const byTag = await getEventsPage({ tag, view: 'upcoming', pageSize: 9 });
    expect(byTag.total).toBe(2);
    expect(byTag.events.map((event) => event.id)).toEqual([target.id, other.id]);

    const combined = await getEventsPage({
      q: 'workshop',
      tag,
      mode: mode.toUpperCase(),
      view: 'upcoming',
    });
    expect(combined.events.map((event) => event.id)).toEqual([target.id]);

    const empty = await getEventsPage({ q: `no-existe-${unique}`, mode, view: 'upcoming' });
    expect(empty).toMatchObject({ page: 1, total: 0, totalPages: 1 });
    expect(empty.events).toEqual([]);
  });
});

describe('getEventCatalogFacets (F3.7)', () => {
  it('devuelve tags y modalidades distintas y ordenadas', async () => {
    const unique = crypto.randomUUID().slice(0, 8);
    const tagA = `alfa-${unique}`;
    const tagB = `zeta-${unique}`;
    const mode = `Mode Facet ${unique}`;
    await createCatalogEvent({
      title: `Facet uno ${unique}`,
      startsAt: new Date(Date.now() + 12 * DAY_MS),
      mode,
      tags: `${tagB}, ${tagA}`,
    });
    await createCatalogEvent({
      title: `Facet dos ${unique}`,
      startsAt: new Date(Date.now() + 13 * DAY_MS),
      mode,
      tags: tagA,
    });

    const facets = await getEventCatalogFacets();

    expect(facets.tags).toContain(tagA);
    expect(facets.tags).toContain(tagB);
    expect(new Set(facets.tags).size).toBe(facets.tags.length);
    expect([...facets.tags].sort()).toEqual(facets.tags);
    expect(facets.modes).toContain(mode);
    expect(new Set(facets.modes).size).toBe(facets.modes.length);
    expect([...facets.modes].sort()).toEqual(facets.modes);
  });
});

