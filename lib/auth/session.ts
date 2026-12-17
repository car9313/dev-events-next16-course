import { headers } from 'next/headers';

import { auth } from './auth';
import { USER_ROLES } from '../db/schema';

export type UserRole = (typeof USER_ROLES)[number];

export type AuthUser = {
  id: string;
  email: string;
  name: string;
  role: UserRole;
};

/** Un rol inesperado en la base nunca escala privilegios: cae a `attendee`. */
function sanitizeRole(value: unknown): UserRole {
  return USER_ROLES.includes(value as UserRole) ? (value as UserRole) : 'attendee';
}

export async function getCurrentUser(): Promise<AuthUser | null> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) return null;

  const user = session.user as { id: string; email: string; name: string; role?: unknown };
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: sanitizeRole(user.role),
  };
}
