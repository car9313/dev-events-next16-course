import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./session', () => ({
  getCurrentUser: vi.fn(),
}));

import { getCurrentUser } from './session';
import { requireRole, requireUser } from './guards';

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
