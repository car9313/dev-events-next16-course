import { describe, expect, it } from 'vitest';

import { PERMISSIONS, can, permissionsFor } from './permissions';

describe('matriz de permisos por rol', () => {
  it('attendee puede solicitar el rol de organizador y reservar/cancelar sus plazas', () => {
    expect(can('attendee', 'role:request')).toBe(true);
    expect(can('attendee', 'booking:create')).toBe(true);
    expect(can('attendee', 'booking:cancel')).toBe(true);
    expect(can('attendee', 'event:create')).toBe(false);
    expect(can('attendee', 'event:update')).toBe(false);
    expect(can('attendee', 'event:delete')).toBe(false);
    expect(can('attendee', 'role:manage')).toBe(false);
    expect(can('attendee', 'user:manage')).toBe(false);
    expect(can('attendee', 'event:manage:any')).toBe(false);
  });

  it('organizer crea, edita y borra eventos, reserva plazas y no administra roles ni usuarios', () => {
    expect(can('organizer', 'event:create')).toBe(true);
    expect(can('organizer', 'event:update')).toBe(true);
    expect(can('organizer', 'event:delete')).toBe(true);
    expect(can('organizer', 'booking:create')).toBe(true);
    expect(can('organizer', 'booking:cancel')).toBe(true);
    expect(can('organizer', 'event:manage:any')).toBe(false);
    expect(can('organizer', 'role:manage')).toBe(false);
    expect(can('organizer', 'user:manage')).toBe(false);
    expect(can('organizer', 'role:request')).toBe(false);
  });

  it('admin tiene todos los permisos', () => {
    for (const permission of PERMISSIONS) {
      expect(can('admin', permission)).toBe(true);
    }
  });

  it('permissionsFor devuelve la lista del rol y no muta la matriz', () => {
    const list = permissionsFor('attendee');
    expect(list).toEqual(['role:request', 'booking:create', 'booking:cancel']);
    (list as string[]).push('event:create');
    expect(permissionsFor('attendee')).toEqual(['role:request', 'booking:create', 'booking:cancel']);
  });
});
