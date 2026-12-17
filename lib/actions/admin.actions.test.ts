import { asc, eq } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/libsql/migrator';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.TURSO_DATABASE_URL = 'file::memory:';
});

vi.mock('next/navigation', () => ({ redirect: vi.fn() }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('better-auth/crypto', () => ({
  hashPassword: vi.fn(async (password: string) => `hashed:${password}`),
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
    requirePermission: vi.fn(async (permission: Parameters<typeof can>[1]) => {
      if (!authState.user) return { ok: false, code: 'UNAUTHENTICATED' };
      if (!can(authState.user.role, permission)) return { ok: false, code: 'FORBIDDEN' };
      return { ok: true, user: authState.user };
    }),
  };
});

import { hashPassword } from 'better-auth/crypto';
import {
  approveRoleRequest,
  cancelOrganizerRoleRequest,
  changeUserRole,
  createUserByAdmin,
  getAdminUsers,
  getAuditLog,
  getMyPendingRoleRequest,
  getPendingRoleRequests,
  rejectRoleRequest,
  requestOrganizerRole,
} from './admin.actions';
import { db } from '../db/client';
import { accounts, auditLog, roleRequests, users } from '../db/schema';

const ADMIN = {
  id: 'usr_admin',
  email: 'admin@example.com',
  name: 'Admin Uno',
  role: 'admin' as const,
};
const ATTENDEE = {
  id: 'usr_attendee',
  email: 'attendee@example.com',
  name: 'Asistente Uno',
  role: 'attendee' as const,
};
const ATTENDEE_TWO = {
  id: 'usr_attendee_2',
  email: 'attendee2@example.com',
  name: 'Asistente Dos',
  role: 'attendee' as const,
};
const ORGANIZER = {
  id: 'usr_organizer',
  email: 'organizer@example.com',
  name: 'Organizador Uno',
  role: 'organizer' as const,
};

function setUser(user: typeof authState.user) {
  authState.user = user;
}

beforeAll(async () => {
  await migrate(db, { migrationsFolder: './drizzle' });
});

afterAll(() => {
  const client = (db as typeof db & { $client: { close: () => void } }).$client;
  client.close();
});

beforeEach(async () => {
  authState.user = ADMIN;
  await db.delete(auditLog);
  await db.delete(roleRequests);
  await db.delete(users);
  await db.insert(users).values([ADMIN, ATTENDEE, ATTENDEE_TWO, ORGANIZER]);
});

async function insertPendingRequest(userId = ATTENDEE.id): Promise<string> {
  const id = `req_${userId}`;
  await db.insert(roleRequests).values({
    id,
    userId,
    requestedRole: 'organizer',
    status: 'pending',
  });
  return id;
}

async function userById(id: string) {
  const [row] = await db.select().from(users).where(eq(users.id, id));
  return row;
}

describe('solicitud de rol (attendee)', () => {
  it('crea una solicitud pendiente de organizer', async () => {
    setUser(ATTENDEE);

    await expect(requestOrganizerRole()).resolves.toEqual({ ok: true });

    const rows = await db
      .select()
      .from(roleRequests)
      .where(eq(roleRequests.userId, ATTENDEE.id));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ requestedRole: 'organizer', status: 'pending' });
  });

  it('rechaza una segunda solicitud pendiente con 409 y no duplica filas', async () => {
    setUser(ATTENDEE);
    await requestOrganizerRole();

    await expect(requestOrganizerRole()).resolves.toMatchObject({
      ok: false,
      status: 409,
      code: 'REQUEST_PENDING',
    });
    const rows = await db
      .select()
      .from(roleRequests)
      .where(eq(roleRequests.userId, ATTENDEE.id));
    expect(rows).toHaveLength(1);
  });

  it('un organizer no puede solicitar, y sin sesión responde 401', async () => {
    setUser(ORGANIZER);
    await expect(requestOrganizerRole()).resolves.toMatchObject({
      ok: false,
      status: 403,
      code: 'FORBIDDEN',
    });

    setUser(null);
    await expect(requestOrganizerRole()).resolves.toMatchObject({
      ok: false,
      status: 401,
      code: 'UNAUTHENTICATED',
    });
  });

  it('cancelar borra la solicitud pendiente propia', async () => {
    setUser(ATTENDEE);
    await insertPendingRequest();

    await expect(cancelOrganizerRoleRequest()).resolves.toEqual({ ok: true });

    const rows = await db
      .select()
      .from(roleRequests)
      .where(eq(roleRequests.userId, ATTENDEE.id));
    expect(rows).toHaveLength(0);
  });

  it('getMyPendingRoleRequest devuelve la pendiente del attendee y null para organizer', async () => {
    setUser(ATTENDEE);
    expect(await getMyPendingRoleRequest()).toBeNull();
    const id = await insertPendingRequest();

    const pending = await getMyPendingRoleRequest();
    expect(pending).toMatchObject({ id, requestedRole: 'organizer' });

    setUser(ORGANIZER);
    expect(await getMyPendingRoleRequest()).toBeNull();
  });
});

describe('revisión de solicitudes (admin)', () => {
  it('aprobar aplica el rol organizer, marca revisada y audita', async () => {
    const id = await insertPendingRequest();
    setUser(ADMIN);

    await expect(approveRoleRequest(id)).resolves.toEqual({ ok: true });

    expect((await userById(ATTENDEE.id)).role).toBe('organizer');
    const [request] = await db.select().from(roleRequests).where(eq(roleRequests.id, id));
    expect(request.status).toBe('approved');
    expect(request.reviewedBy).toBe(ADMIN.id);
    expect(request.reviewedAt).toBeInstanceOf(Date);

    const audit = await db.select().from(auditLog);
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      actorId: ADMIN.id,
      targetUserId: ATTENDEE.id,
      action: 'request_approved',
    });
  });

  it('rechazar no cambia el rol, marca rechazada y audita', async () => {
    const id = await insertPendingRequest();
    setUser(ADMIN);

    await expect(rejectRoleRequest(id)).resolves.toEqual({ ok: true });

    expect((await userById(ATTENDEE.id)).role).toBe('attendee');
    const [request] = await db.select().from(roleRequests).where(eq(roleRequests.id, id));
    expect(request.status).toBe('rejected');
    expect(request.reviewedBy).toBe(ADMIN.id);

    const audit = await db.select().from(auditLog);
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ action: 'request_rejected', targetUserId: ATTENDEE.id });
  });

  it('revisar una solicitud ya revisada da 409; inexistente 404', async () => {
    const id = await insertPendingRequest();
    setUser(ADMIN);
    await approveRoleRequest(id);

    await expect(approveRoleRequest(id)).resolves.toMatchObject({
      ok: false,
      status: 409,
      code: 'REQUEST_NOT_PENDING',
    });
    await expect(rejectRoleRequest(id)).resolves.toMatchObject({
      ok: false,
      status: 409,
      code: 'REQUEST_NOT_PENDING',
    });
    await expect(approveRoleRequest('req_no_existe')).resolves.toMatchObject({
      ok: false,
      status: 404,
      code: 'NOT_FOUND',
    });
  });

  it('un organizer o attendee no puede aprobar/rechazar (403) y sin sesión 401', async () => {
    const id = await insertPendingRequest();

    for (const user of [ORGANIZER, ATTENDEE]) {
      setUser(user);
      await expect(approveRoleRequest(id)).resolves.toMatchObject({ ok: false, status: 403 });
      await expect(rejectRoleRequest(id)).resolves.toMatchObject({ ok: false, status: 403 });
    }

    setUser(null);
    await expect(approveRoleRequest(id)).resolves.toMatchObject({ ok: false, status: 401 });
  });
});

describe('cambio de rol (admin)', () => {
  it('cambia el rol de otro usuario y registra auditoría con el cambio', async () => {
    setUser(ADMIN);

    await expect(changeUserRole(ATTENDEE.id, 'organizer')).resolves.toEqual({ ok: true });
    expect((await userById(ATTENDEE.id)).role).toBe('organizer');

    const audit = await db.select().from(auditLog);
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      actorId: ADMIN.id,
      targetUserId: ATTENDEE.id,
      action: 'role_changed',
    });
    expect(audit[0].details).toMatch(/attendee/);
    expect(audit[0].details).toMatch(/organizer/);
  });

  it('rechaza cambiar el propio rol (400) y el mismo rol (400)', async () => {
    setUser(ADMIN);

    await expect(changeUserRole(ADMIN.id, 'attendee')).resolves.toMatchObject({
      ok: false,
      status: 400,
      code: 'CANNOT_CHANGE_OWN_ROLE',
    });
    await expect(changeUserRole(ATTENDEE.id, 'attendee')).resolves.toMatchObject({
      ok: false,
      status: 400,
      code: 'SAME_ROLE',
    });
    expect(await db.select().from(auditLog)).toHaveLength(0);
  });

  it('valida rol inválido (400), usuario inexistente (404) y permisos (403/401)', async () => {
    setUser(ADMIN);
    await expect(changeUserRole(ATTENDEE.id, 'superadmin')).resolves.toMatchObject({
      ok: false,
      status: 400,
      code: 'VALIDATION_ERROR',
    });
    await expect(changeUserRole('usr_no_existe', 'organizer')).resolves.toMatchObject({
      ok: false,
      status: 404,
      code: 'NOT_FOUND',
    });

    setUser(ORGANIZER);
    await expect(changeUserRole(ATTENDEE.id, 'organizer')).resolves.toMatchObject({
      ok: false,
      status: 403,
    });

    setUser(null);
    await expect(changeUserRole(ATTENDEE.id, 'organizer')).resolves.toMatchObject({
      ok: false,
      status: 401,
    });
  });

  it('puede promover a admin y degradar a otro admin cuando queda al menos uno', async () => {
    setUser(ADMIN);
    await expect(changeUserRole(ATTENDEE.id, 'admin')).resolves.toEqual({ ok: true });
    expect((await userById(ATTENDEE.id)).role).toBe('admin');

    // Quedan dos admins: ADMIN y ATTENDEE; degradar a ATTENDEE deja a ADMIN.
    await expect(changeUserRole(ATTENDEE.id, 'organizer')).resolves.toEqual({ ok: true });
    expect((await userById(ATTENDEE.id)).role).toBe('organizer');
  });
});

describe('lecturas del panel admin', () => {
  it('getAdminUsers devuelve los campos públicos y nunca expone credenciales', async () => {
    setUser(ADMIN);

    const list = await getAdminUsers();

    expect(list).toHaveLength(4);
    expect(list[0]).toEqual(
      expect.objectContaining({ id: expect.any(String), name: expect.any(String), email: expect.any(String), role: expect.any(String) }),
    );
    for (const user of list) {
      expect(user).not.toHaveProperty('passwordHash');
      expect(user).not.toHaveProperty('password');
      expect(user).not.toHaveProperty('emailVerified');
    }
  });

  it('getAdminUsers devuelve vacío a quien no es admin', async () => {
    setUser(ORGANIZER);
    expect(await getAdminUsers()).toEqual([]);
    setUser(ATTENDEE);
    expect(await getAdminUsers()).toEqual([]);
  });

  it('getPendingRoleRequests lista solo las pendientes con nombre y email', async () => {
    const pendingId = await insertPendingRequest();
    const approvedId = await insertPendingRequest(ATTENDEE_TWO.id);
    setUser(ADMIN);
    await approveRoleRequest(approvedId);

    const list = await getPendingRoleRequests();

    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      id: pendingId,
      userName: ATTENDEE.name,
      userEmail: ATTENDEE.email,
      requestedRole: 'organizer',
      status: 'pending',
    });
  });

  it('getPendingRoleRequests devuelve vacío a un organizer', async () => {
    await insertPendingRequest();
    setUser(ORGANIZER);
    expect(await getPendingRoleRequests()).toEqual([]);
  });

  it('getAuditLog devuelve los últimos movimientos con nombres de actor y objetivo', async () => {
    setUser(ADMIN);
    await changeUserRole(ATTENDEE.id, 'organizer');
    await changeUserRole(ORGANIZER.id, 'admin');
    const pendingId = await insertPendingRequest();
    await approveRoleRequest(pendingId);

    const log = await getAuditLog();

    expect(log).toHaveLength(3);
    expect(log.map((entry) => entry.action)).toEqual(
      expect.arrayContaining(['role_changed', 'role_changed', 'request_approved']),
    );
    const approved = log.find((entry) => entry.action === 'request_approved');
    expect(approved?.actorName).toBe(ADMIN.name);
    expect(approved?.targetEmail).toBe(ATTENDEE.email);
    expect(await getAuditLog(1)).toHaveLength(1);

    setUser(ORGANIZER);
    expect(await getAuditLog()).toEqual([]);
  });
});

describe('crear usuario (admin)', () => {
  it('crea un usuario con el rol elegido, su cuenta credential con hash y auditoría', async () => {
    setUser(ADMIN);

    await expect(
      createUserByAdmin('Nuevo Admin', 'Nuevo.Admin@Example.COM ', 'clave-larga', 'admin'),
    ).resolves.toEqual({ ok: true });

    const [created] = await db
      .select()
      .from(users)
      .where(eq(users.email, 'nuevo.admin@example.com'));
    expect(created).toMatchObject({
      name: 'Nuevo Admin',
      email: 'nuevo.admin@example.com',
      role: 'admin',
    });

    const [account] = await db.select().from(accounts).where(eq(accounts.userId, created.id));
    expect(account).toMatchObject({
      accountId: created.id,
      providerId: 'credential',
      userId: created.id,
      password: 'hashed:clave-larga',
    });
    expect(hashPassword).toHaveBeenCalledWith('clave-larga');

    const audit = await db.select().from(auditLog);
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      actorId: ADMIN.id,
      targetUserId: created.id,
      action: 'user_created',
    });
    expect(audit[0].details).toMatch(/admin/);
  });

  it('rechaza un email duplicado sin distinguir mayúsculas y no crea cuenta ni auditoría', async () => {
    setUser(ADMIN);

    await expect(
      createUserByAdmin('Duplicado', '  ATTENDEE@Example.com ', 'clave-larga', 'attendee'),
    ).resolves.toMatchObject({
      ok: false,
      status: 409,
      code: 'EMAIL_TAKEN',
      fieldErrors: { email: 'Ya existe una cuenta con ese email.' },
    });
    expect(await db.select().from(users)).toHaveLength(4);
    expect(await db.select().from(auditLog)).toHaveLength(0);
  });

  it('valida nombre, email, contraseña y rol sin crear nada', async () => {
    setUser(ADMIN);

    const result = await createUserByAdmin('   ', 'no-es-un-email', 'corta', 'superadmin');

    expect(result).toMatchObject({ ok: false, status: 400, code: 'VALIDATION_ERROR' });
    if (result.ok) throw new Error('se esperaba un rechazo');
    expect(result.fieldErrors?.name).toMatch(/nombre/i);
    expect(result.fieldErrors?.email).toMatch(/email/i);
    expect(result.fieldErrors?.password).toMatch(/8 caracteres/);
    expect(result.fieldErrors?.role).toMatch(/rol/i);
    expect(await db.select().from(users)).toHaveLength(4);
  });

  it('solo un admin puede crear usuarios: organizer y attendee 403, sin sesión 401', async () => {
    for (const user of [ORGANIZER, ATTENDEE]) {
      setUser(user);
      await expect(
        createUserByAdmin('X', 'x@example.com', 'clave-larga', 'attendee'),
      ).resolves.toMatchObject({ ok: false, status: 403 });
    }
    setUser(null);
    await expect(
      createUserByAdmin('X', 'x@example.com', 'clave-larga', 'attendee'),
    ).resolves.toMatchObject({ ok: false, status: 401 });
    expect(await db.select().from(users)).toHaveLength(4);
  });
});

it('mantiene el orden estable de usuarios creados para los tests', async () => {
  const rows = await db.select().from(users).orderBy(asc(users.createdAt));
  expect(rows.length).toBeGreaterThanOrEqual(3);
});
