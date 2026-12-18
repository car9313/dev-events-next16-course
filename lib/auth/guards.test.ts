import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./session', () => ({
  getCurrentUser: vi.fn(),
}));

import { getCurrentUser } from './session';
import { requirePermission, requireRole, requireUser } from './guards';

const mockedUser = vi.mocked(getCurrentUser);

beforeEach(() => {
  mockedUser.mockReset();
});

describe('requireUser', () => {
  it('rechaza con UNAUTHENTICATED cuando no hay sesión', async () => {
    mockedUser.mockResolvedValue(null);
    await expect(requireUser()).resolves.toEqual({ ok: false, code: 'UNAUTHENTICATED' });
  });

  it('devuelve el usuario cuando hay sesión', async () => {
    mockedUser.mockResolvedValue({
      id: 'usr_1',
      email: 'ana@example.com',
      name: 'Ana',
      role: 'attendee',
    });
    const result = await requireUser();
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('se esperaba ok');
    expect(result.user.id).toBe('usr_1');
  });
});

describe('requireRole', () => {
  it('rechaza sin sesión con UNAUTHENTICATED', async () => {
    mockedUser.mockResolvedValue(null);
    await expect(requireRole(['organizer', 'admin'])).resolves.toEqual({
      ok: false,
      code: 'UNAUTHENTICATED',
    });
  });

  it('rechaza a un attendee con FORBIDDEN', async () => {
    mockedUser.mockResolvedValue({
      id: 'usr_2',
      email: 'asistente@example.com',
      name: 'Asistente',
      role: 'attendee',
    });
    await expect(requireRole(['organizer', 'admin'])).resolves.toEqual({
      ok: false,
      code: 'FORBIDDEN',
    });
  });

  it('acepta a organizer y admin', async () => {
    for (const role of ['organizer', 'admin'] as const) {
      mockedUser.mockResolvedValue({
        id: `usr_${role}`,
        email: `${role}@example.com`,
        name: role,
        role,
      });
      const result = await requireRole(['organizer', 'admin']);
      expect(result.ok).toBe(true);
    }
  });
});

describe('requirePermission', () => {
  it('rechaza sin sesión con UNAUTHENTICATED', async () => {
    mockedUser.mockResolvedValue(null);
    await expect(requirePermission('event:create')).resolves.toEqual({
      ok: false,
      code: 'UNAUTHENTICATED',
    });
  });

  it('rechaza a un attendee con FORBIDDEN en permisos de eventos y administración', async () => {
    mockedUser.mockResolvedValue({
      id: 'usr_attendee',
      email: 'asistente@example.com',
      name: 'Asistente',
      role: 'attendee',
    });
    for (const permission of ['event:create', 'event:update', 'event:delete', 'role:manage', 'user:manage'] as const) {
      await expect(requirePermission(permission)).resolves.toEqual({ ok: false, code: 'FORBIDDEN' });
    }
    await expect(requirePermission('role:request')).resolves.toMatchObject({ ok: true });
    await expect(requirePermission('booking:create')).resolves.toMatchObject({ ok: true });
    await expect(requirePermission('booking:cancel')).resolves.toMatchObject({ ok: true });
  });

  it('acepta organizer en permisos de eventos pero no en reservas ni administración', async () => {
    mockedUser.mockResolvedValue({
      id: 'usr_organizer',
      email: 'org@example.com',
      name: 'Organizador',
      role: 'organizer',
    });
    await expect(requirePermission('event:create')).resolves.toMatchObject({ ok: true });
    await expect(requirePermission('booking:create')).resolves.toEqual({ ok: false, code: 'FORBIDDEN' });
    await expect(requirePermission('booking:cancel')).resolves.toEqual({ ok: false, code: 'FORBIDDEN' });
    await expect(requirePermission('role:manage')).resolves.toEqual({ ok: false, code: 'FORBIDDEN' });
  });

  it('acepta admin en permisos de administración y eventos, pero no reserva ni cancela', async () => {
    mockedUser.mockResolvedValue({
      id: 'usr_admin',
      email: 'admin@example.com',
      name: 'Admin',
      role: 'admin',
    });
    for (const permission of ['event:create', 'event:manage:any', 'role:manage', 'user:manage'] as const) {
      await expect(requirePermission(permission)).resolves.toMatchObject({ ok: true });
    }
    await expect(requirePermission('booking:create')).resolves.toEqual({ ok: false, code: 'FORBIDDEN' });
    await expect(requirePermission('booking:cancel')).resolves.toEqual({ ok: false, code: 'FORBIDDEN' });
  });
});
