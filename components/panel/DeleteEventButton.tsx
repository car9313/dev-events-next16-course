'use client';

import { AlertTriangle, Loader2, Trash2 } from 'lucide-react';
import { useActionState, useRef } from 'react';

import { deleteEventAction, type EventFormState } from '@/lib/actions/event.actions';
import { formatBookingsDeletionWarning } from '@/lib/bookings/format';

const initialState: EventFormState = { ok: false };
const dangerButtonClass =
  'inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-red-400/30 px-3 text-sm text-red-200 transition-colors hover:bg-red-400/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300 focus-visible:ring-offset-2 focus-visible:ring-offset-dark-100 disabled:cursor-not-allowed disabled:opacity-60';

export default function DeleteEventButton({
  eventId,
  eventTitle,
  bookingCount = 0,
}: {
  eventId: string;
  eventTitle: string;
  bookingCount?: number;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [state, formAction, isPending] = useActionState(deleteEventAction, initialState);
  const titleId = `delete-title-${eventId}`;
  const deletionWarning = formatBookingsDeletionWarning(bookingCount);

  return (
    <>
      <button
        type="button"
        onClick={() => dialogRef.current?.showModal()}
        aria-label={`Eliminar ${eventTitle}`}
        className={dangerButtonClass}
      >
        <Trash2 aria-hidden="true" className="size-4" />
        Eliminar
      </button>

      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        className="m-auto w-[min(440px,92vw)] rounded-xl border border-white/10 bg-dark-100 p-0 text-light-100 shadow-2xl backdrop:bg-black/60"
      >
        <div className="flex flex-col gap-3 p-5">
          <div className="flex items-start gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-red-400/10 text-red-300">
              <AlertTriangle aria-hidden="true" className="size-5" />
            </span>
            <div className="flex flex-col gap-1">
              <h2 id={titleId} className="font-schibsted-grotesk text-lg font-semibold">
                Eliminar evento
              </h2>
              <p className="text-sm text-light-200">
                ¿Seguro que querés eliminar «{eventTitle}»? Esta acción no se puede deshacer.
              </p>
              {deletionWarning && (
                <p className="text-sm text-red-200">{deletionWarning}</p>
              )}
            </div>
          </div>

          {state.message && (
            <p role="alert" className="text-sm text-red-400">
              {state.message}
            </p>
          )}

          <form action={formAction} className="mt-2 flex justify-end gap-2">
            <input type="hidden" name="eventId" value={eventId} />
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              disabled={isPending}
              className="inline-flex h-10 cursor-pointer items-center justify-center rounded-lg border border-white/10 px-4 text-sm text-light-100 transition-colors hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-dark-100 disabled:cursor-not-allowed disabled:opacity-60"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-lg bg-red-500 px-4 text-sm font-semibold text-black transition-colors hover:bg-red-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300 focus-visible:ring-offset-2 focus-visible:ring-offset-dark-100 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isPending && (
                <Loader2
                  aria-hidden="true"
                  className="size-4 animate-spin motion-reduce:animate-none"
                />
              )}
              {isPending ? 'Eliminando…' : 'Eliminar'}
            </button>
          </form>
        </div>
      </dialog>
    </>
  );
}
