'use client';

import { Loader2 } from 'lucide-react';
import { useActionState } from 'react';

import { reviewRoleRequestAction, type AdminFormState } from '@/lib/actions/admin.actions';

const initialState: AdminFormState = { ok: false };
const primaryButtonClass =
  'inline-flex h-9 cursor-pointer items-center justify-center gap-2 rounded-lg bg-primary px-3 text-sm font-semibold text-black transition-colors duration-200 hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-dark-100 disabled:cursor-not-allowed disabled:opacity-60';
const secondaryButtonClass =
  'inline-flex h-9 cursor-pointer items-center justify-center rounded-lg border border-white/10 px-3 text-sm text-light-100 transition-colors hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-dark-100 disabled:cursor-not-allowed disabled:opacity-60';

export default function RequestActions({
  requestId,
  userName,
}: {
  requestId: string;
  userName: string;
}) {
  const [state, formAction, isPending] = useActionState(reviewRoleRequestAction, initialState);

  return (
    <div className="flex flex-col items-start gap-1.5 sm:items-end">
      <form action={formAction} className="flex flex-wrap items-center gap-2">
        <input type="hidden" name="requestId" value={requestId} />
        <button
          type="submit"
          name="decision"
          value="reject"
          disabled={isPending}
          aria-label={`Rechazar solicitud de ${userName}`}
          className={secondaryButtonClass}
        >
          Rechazar
        </button>
        <button
          type="submit"
          name="decision"
          value="approve"
          disabled={isPending}
          aria-label={`Aprobar solicitud de ${userName}`}
          className={primaryButtonClass}
        >
          {isPending && (
            <Loader2
              aria-hidden="true"
              className="size-4 animate-spin motion-reduce:animate-none"
            />
          )}
          Aprobar
        </button>
      </form>
      {state.message && (
        <p role="alert" className="text-sm text-red-400">
          {state.message}
        </p>
      )}
    </div>
  );
}
