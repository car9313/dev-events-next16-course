'use server';

import { eq } from 'drizzle-orm';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';

import { auth } from './auth';
import { normalizeEmail } from './email';
import { db } from '../db/client';
import { users } from '../db/schema';

export type AuthField = 'name' | 'email' | 'password' | 'role';

export type AuthFormState = {
  ok: boolean;
  message?: string;
  fieldErrors?: Partial<Record<AuthField, string>>;
};

const REGISTER_ROLES = ['attendee', 'organizer'] as const;
type RegisterRole = (typeof REGISTER_ROLES)[number];

const MIN_PASSWORD_LENGTH = 8;

function readForm(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === 'string' ? value.trim() : '';
}

function errorCode(error: unknown): string | undefined {
  const body = (error as { body?: { code?: unknown } } | null)?.body;
  return typeof body?.code === 'string' ? body.code : undefined;
}

function mapRegisterError(error: unknown): Omit<AuthFormState, 'ok'> {
  switch (errorCode(error)) {
    case 'USER_ALREADY_EXISTS':
    case 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL':
      return { fieldErrors: { email: 'Ya existe una cuenta con ese email.' } };
    case 'PASSWORD_TOO_SHORT':
      return {
        fieldErrors: {
          password: `La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`,
        },
      };
    case 'PASSWORD_TOO_LONG':
      return { fieldErrors: { password: 'La contraseña es demasiado larga.' } };
    case 'INVALID_EMAIL':
      return { fieldErrors: { email: 'El email no es válido.' } };
    default:
      console.error('Registro falló:', error);
      return { message: 'No se pudo crear la cuenta. Intentá de nuevo.' };
  }
}

/** Solo rutas locales: `next=//evil.example` no puede sacarte del sitio. */
function safeNext(raw: string): string {
  return raw.startsWith('/') && !raw.startsWith('//') ? raw : '/';
}

export async function registerAction(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const name = readForm(formData, 'name');
  const email = normalizeEmail(readForm(formData, 'email'));
  const password = readForm(formData, 'password');
  const rawRole = readForm(formData, 'role') || 'attendee';

  const fieldErrors: Partial<Record<AuthField, string>> = {};
  if (!name) fieldErrors.name = 'Ingresá tu nombre.';
  if (!email) fieldErrors.email = 'Ingresá tu email.';
  if (!REGISTER_ROLES.includes(rawRole as RegisterRole)) {
    fieldErrors.role = 'Elegí un rol válido.';
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    fieldErrors.password = `La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`;
  }
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };
  const role = rawRole as RegisterRole;

  let userId: string;
  try {
    const created = await auth.api.signUpEmail({
      body: { name, email, password },
      headers: await headers(),
    });
    userId = created.user.id;
  } catch (error) {
    return { ok: false, ...mapRegisterError(error) };
  }

  // El rol no se acepta por la API de better-auth: se aplica acá tras pasar la
  // allowlist de arriba. `admin` nunca se auto-asigna (ADR-007).
  if (role === 'organizer') {
    await db
      .update(users)
      .set({ role: 'organizer', updatedAt: new Date() })
      .where(eq(users.id, userId));
  }

  redirect('/account');
  return { ok: true };
}

export async function loginAction(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const email = normalizeEmail(readForm(formData, 'email'));
  const password = readForm(formData, 'password');
  const next = safeNext(readForm(formData, 'next'));

  if (!email || !password) {
    const fieldErrors: Partial<Record<AuthField, string>> = {};
    if (!email) fieldErrors.email = 'Ingresá tu email.';
    if (!password) fieldErrors.password = 'Ingresá tu contraseña.';
    return { ok: false, fieldErrors };
  }

  try {
    await auth.api.signInEmail({
      body: { email, password },
      headers: await headers(),
    });
  } catch {
    // Mismo mensaje para email inexistente y contraseña incorrecta: no se filtra
    // si una cuenta existe.
    return { ok: false, message: 'Email o contraseña incorrectos.' };
  }

  redirect(next);
  return { ok: true };
}

export async function logoutAction(): Promise<void> {
  await auth.api.signOut({ headers: await headers() });
  redirect('/');
}
