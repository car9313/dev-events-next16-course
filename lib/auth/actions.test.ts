import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./auth', () => ({
  auth: {
    api: {
      signUpEmail: vi.fn(),
      signInEmail: vi.fn(),
      signOut: vi.fn(),
    },
  },
}));

vi.mock('../db/client', () => ({
  db: {
    update: vi.fn(() => ({
      set: vi.fn(() => ({
        where: vi.fn(async () => undefined),
      })),
    })),
  },
}));

vi.mock('next/headers', () => ({
  headers: vi.fn(async () => new Headers()),
}));

vi.mock('next/navigation', () => ({
  redirect: vi.fn(),
}));

import { redirect } from 'next/navigation';
import { auth } from './auth';
import { loginAction, registerAction, type AuthFormState } from './actions';

const api = auth.api as unknown as {
  signUpEmail: ReturnType<typeof vi.fn>;
  signInEmail: ReturnType<typeof vi.fn>;
  signOut: ReturnType<typeof vi.fn>;
};

function registerForm(fields: Record<string, string>): FormData {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  return form;
}

const base = {
  name: 'Ana',
  email: '  Ana@Example.COM ',
  password: 'una-clave-larga',
  role: 'organizer',
};

beforeEach(() => {
  vi.clearAllMocks();
  api.signUpEmail.mockResolvedValue({ user: { id: 'usr_1' } });
});

describe('registerAction', () => {
  it('normaliza el email antes de registrarlo', async () => {
    const state: AuthFormState = { ok: false };
    await registerAction(state, registerForm(base));
    expect(api.signUpEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        body: expect.objectContaining({ email: 'ana@example.com' }),
      }),
    );
  });

  it('ignora el campo role del formulario: nunca auto-asigna admin ni organizer', async () => {
    for (const role of ['admin', 'organizer']) {
      vi.clearAllMocks();
      api.signUpEmail.mockResolvedValue({ user: { id: 'usr_1' } });
      const state: AuthFormState = { ok: false };
      const result = await registerAction(state, registerForm({ ...base, role }));

      expect(result.ok).toBe(true);
      expect(api.signUpEmail).toHaveBeenCalledTimes(1);
      expect(api.signUpEmail.mock.calls[0][0].body).toEqual({
        name: base.name,
        email: 'ana@example.com',
        password: base.password,
      });
    }
  });

  it('rechaza una contraseña de menos de 8 caracteres sin llamar al registro', async () => {
    const state: AuthFormState = { ok: false };
    const result = await registerAction(state, registerForm({ ...base, password: 'corta' }));
    expect(result.ok).toBe(false);
    expect(result.fieldErrors?.password).toMatch(/8 caracteres/);
    expect(api.signUpEmail).not.toHaveBeenCalled();
  });

  it('devuelve fieldErrors.name cuando falta el nombre', async () => {
    const state: AuthFormState = { ok: false };
    const result = await registerAction(state, registerForm({ ...base, name: '   ' }));
    expect(result.ok).toBe(false);
    expect(result.fieldErrors?.name).toMatch(/nombre/i);
    expect(api.signUpEmail).not.toHaveBeenCalled();
  });

  it('marca el email como campo con error cuando ya existe una cuenta', async () => {
    api.signUpEmail.mockRejectedValue({ body: { code: 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL' } });
    const state: AuthFormState = { ok: false };
    const result = await registerAction(state, registerForm(base));
    expect(result.ok).toBe(false);
    expect(result.fieldErrors?.email).toMatch(/Ya existe una cuenta/);
  });

  it('marca el email como campo con error cuando el formato no es válido', async () => {
    api.signUpEmail.mockRejectedValue({ body: { code: 'INVALID_EMAIL' } });
    const state: AuthFormState = { ok: false };
    const result = await registerAction(state, registerForm(base));
    expect(result.ok).toBe(false);
    expect(result.fieldErrors?.email).toMatch(/email no es válido/i);
  });
});

describe('loginAction', () => {
  it('normaliza el email y redirige a una ruta local', async () => {
    api.signInEmail.mockResolvedValue({ user: { id: 'usr_1' } });
    const state: AuthFormState = { ok: false };
    await loginAction(state, registerForm({ ...base, next: '/account' }));

    expect(api.signInEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        body: expect.objectContaining({ email: 'ana@example.com' }),
      }),
    );
    expect(redirect).toHaveBeenCalledWith('/account');
  });

  it('ignora un next externo y redirige a la home', async () => {
    api.signInEmail.mockResolvedValue({ user: { id: 'usr_1' } });
    const state: AuthFormState = { ok: false };
    await loginAction(state, registerForm({ ...base, next: '//evil.example' }));
    expect(redirect).toHaveBeenCalledWith('/');
  });

  it('devuelve un error genérico cuando las credenciales fallan', async () => {
    api.signInEmail.mockRejectedValue({
      body: { code: 'INVALID_EMAIL_OR_PASSWORD' },
      status: 'UNAUTHORIZED',
    });
    const state: AuthFormState = { ok: false };
    const result = await loginAction(state, registerForm({ ...base }));
    expect(result.ok).toBe(false);
    expect(result.message).toMatch(/Email o contraseña incorrectos/);
    expect(result.fieldErrors).toBeUndefined();
  });

  it('devuelve fieldErrors cuando faltan email o contraseña', async () => {
    const state: AuthFormState = { ok: false };
    const result = await loginAction(state, registerForm({ email: '  ', password: '' }));
    expect(result.ok).toBe(false);
    expect(result.fieldErrors?.email).toMatch(/email/i);
    expect(result.fieldErrors?.password).toMatch(/contraseña/i);
    expect(api.signInEmail).not.toHaveBeenCalled();
  });
});
