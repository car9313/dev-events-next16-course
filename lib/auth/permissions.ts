import type { UserRole } from './session';

/**
 * Permisos de la aplicación (F2.5). Misma idea que el evaluador puro de
 * dashboard-react (ADR-004): las reglas se deciden acá, sin React, y las usan
 * guards, server actions y la UI. El rol único del usuario se mapea a permisos.
 */
export const PERMISSIONS = [
  'event:create',
  'event:update',
  'event:delete',
  'event:manage:any',
  'attendance:checkin',
  'booking:create',
  'booking:cancel',
  'role:request',
  'role:manage',
  'user:manage',
] as const;

export type Permission = (typeof PERMISSIONS)[number];

const ADMIN_PERMISSIONS = PERMISSIONS.filter(
  (permission) => permission !== 'booking:create' && permission !== 'booking:cancel',
);

const ROLE_PERMISSIONS: Record<UserRole, readonly Permission[]> = {
  attendee: ['role:request', 'booking:create', 'booking:cancel'],
  organizer: ['event:create', 'event:update', 'event:delete', 'attendance:checkin'],
  admin: ADMIN_PERMISSIONS,
};

export function permissionsFor(role: UserRole): readonly Permission[] {
  return [...(ROLE_PERMISSIONS[role] ?? [])];
}

export function can(role: UserRole, permission: Permission): boolean {
  return permissionsFor(role).includes(permission);
}
