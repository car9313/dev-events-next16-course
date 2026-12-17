import { can, type Permission } from './permissions';
import { getCurrentUser, type AuthUser, type UserRole } from './session';

export type AuthFailureCode = 'UNAUTHENTICATED' | 'FORBIDDEN';

export type RequireUserResult = { ok: true; user: AuthUser } | { ok: false; code: 'UNAUTHENTICATED' };

export type RequireRoleResult =
  | { ok: true; user: AuthUser }
  | { ok: false; code: AuthFailureCode };

export async function requireUser(): Promise<RequireUserResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, code: 'UNAUTHENTICATED' };
  return { ok: true, user };
}

export async function requireRole(roles: readonly UserRole[]): Promise<RequireRoleResult> {
  const result = await requireUser();
  if (!result.ok) return result;
  if (!roles.includes(result.user.role)) return { ok: false, code: 'FORBIDDEN' };
  return result;
}

export type RequirePermissionResult =
  | { ok: true; user: AuthUser }
  | { ok: false; code: AuthFailureCode };

export async function requirePermission(permission: Permission): Promise<RequirePermissionResult> {
  const result = await requireUser();
  if (!result.ok) return result;
  if (!can(result.user.role, permission)) return { ok: false, code: 'FORBIDDEN' };
  return result;
}
