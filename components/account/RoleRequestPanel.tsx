'use client';

import { Clock, Loader2, Send } from 'lucide-react';
import { useActionState } from 'react';

import {
  cancelOrganizerRoleRequestAction,
  requestOrganizerRoleAction,
  type AdminFormState,
} from '@/lib/actions/admin.actions';

const initialState: AdminFormState = { ok: false };
const primaryButtonClass =
  'inline-flex h-11 w-fit cursor-pointer items-center justify-center gap-2 rounded-lg bg-primary px-5 text-sm font-semibold text-black transition-colors duration-200 hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-dark-100 disabled:cursor-not-allowed disabled:opacity-60';
const secondaryButtonClass =
  'inline-flex h-10 w-fit cursor-pointer items-center justify-center gap-2 rounded-lg border border-white/10 px-4 text-sm text-light-100 transition-colors hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-dark-100 disabled:cursor-not-allowed disabled:opacity-60';

export default function RoleRequestPanel({ pendingDate }: { pendingDate: string | null }) {
  const [requestState, requestAction, requestPending] = useActionState(
    requestOrganizerRoleAction,
    initialState,
  );
  const [cancelState, cancelAction, cancelPending] = useActionState(
    cancelOrganizerRoleRequestAction,
    initialState,
  );
  const error = requestState.message ?? cancelState.message;

  if (pendingDate) {
    return (
      <div className="flex flex-col gap-3 rounded-xl border border-primary/30 bg-primary/10 p-4">
        <p className="inline-flex items-center gap-2 text-sm font-medium text-light-100">
          <Clock aria-hidden="true" className="size-4 text-primary" />
          Solicitud pendiente: rol Organizador
        </p>
        <p className="text-sm text-light-200">
          Enviada el {pendingDate}. Un administrador la va a revisar; cuando la apruebe, tu rol se
          actualiza en la siguiente pantalla.
        </p>
        <form action={cancelAction}>
          <button type="submit" disabled={cancelPending} className={secondaryButtonClass}>
            {cancelPending && (
              <Loader2
                aria-hidden="true"
                className="size-4 animate-spin motion-reduce:animate-none"
              />
            )}
            {cancelPending ? 'Cancelando…' : 'Cancelar solicitud'}
          </button>
        </form>
        {error && (
          <p role="alert" className="text-sm text-red-400">
            {error}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-light-200">
        Tu cuenta es de Asistente. Si querés publicar y gestionar tus propios eventos, pedí el rol
        de Organizador; un administrador revisa la solicitud.
      </p>
      <form action={requestAction}>
        <button type="submit" disabled={requestPending} className={primaryButtonClass}>
          {requestPending ? (
            <Loader2
              aria-hidden="true"
              className="size-4 animate-spin motion-reduce:animate-none"
            />
          ) : (
            <Send aria-hidden="true" className="size-4" />
          )}
          {requestPending ? 'Enviando…' : 'Solicitar ser organizador'}
        </button>
      </form>
      {error && (
        <p role="alert" className="text-sm text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}
