'use client';

import { Loader2 } from 'lucide-react';
import { useActionState, useState } from 'react';

import {
  changeUserRoleAction,
  type AdminFormState,
  type AdminUser,
} from '@/lib/actions/admin.actions';

const ROLE_LABELS: Record<AdminUser['role'], string> = {
  attendee: 'Asistente',
  organizer: 'Organizador',
  admin: 'Administrador',
};

const initialState: AdminFormState = { ok: false };
const selectClass =
  'h-9 w-36 rounded-lg border border-white/10 bg-dark-200/70 px-2 text-sm text-light-100 outline-none transition focus-visible:border-primary/60 focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-dark-100 [color-scheme:dark]';
const primaryButtonClass =
  'inline-flex h-9 cursor-pointer items-center justify-center gap-2 rounded-lg bg-primary px-3 text-sm font-semibold text-black transition-colors duration-200 hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-dark-100 disabled:cursor-not-allowed disabled:opacity-60';
const secondaryButtonClass =
  'inline-flex h-9 cursor-pointer items-center justify-center rounded-lg border border-white/10 px-3 text-sm text-light-100 transition-colors hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-dark-100 disabled:cursor-not-allowed disabled:opacity-60';

export default function ChangeUserRoleForm({ user }: { user: AdminUser }) {
  const [role, setRole] = useState<AdminUser['role']>(user.role);
  const [confirming, setConfirming] = useState(false);
  const [state, formAction, isPending] = useActionState(changeUserRoleAction, initialState);
  const changed = role !== user.role;

  return (
    <div className="flex flex-col items-start gap-1.5 sm:items-end">
      {!confirming ? (
        <div className="flex items-center gap-2">
          <label htmlFor={`role-${user.id}`} className="sr-only">
            Rol de {user.name}
          </label>
          <select
            id={`role-${user.id}`}
            value={role}
            onChange={(event) => setRole(event.target.value as AdminUser['role'])}
            disabled={isPending}
            className={selectClass}
          >
            <option value="attendee">Asistente</option>
            <option value="organizer">Organizador</option>
            <option value="admin">Administrador</option>
          </select>
          <button
            type="button"
            disabled={!changed || isPending}
            onClick={() => setConfirming(true)}
            className={primaryButtonClass}
          >
            Cambiar rol
          </button>
        </div>
      ) : (
        <form action={formAction} className="flex flex-col items-start gap-2 sm:items-end">
          <p className="text-sm text-light-100">
            ¿Confirmás cambiar el rol de <strong>{user.name}</strong> a{' '}
            <strong>{ROLE_LABELS[role]}</strong>?
          </p>
          <input type="hidden" name="userId" value={user.id} />
          <input type="hidden" name="role" value={role} />
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirming(false)}
              disabled={isPending}
              className={secondaryButtonClass}
            >
              Cancelar
            </button>
            <button type="submit" disabled={isPending} className={primaryButtonClass}>
              {isPending && (
                <Loader2
                  aria-hidden="true"
                  className="size-4 animate-spin motion-reduce:animate-none"
                />
              )}
              Confirmar cambio
            </button>
          </div>
        </form>
      )}
      {state.message && (
        <p role="alert" className="text-sm text-red-400">
          {state.message}
        </p>
      )}
    </div>
  );
}
