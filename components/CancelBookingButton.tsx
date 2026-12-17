'use client';

import { Loader2, XCircle } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useActionState, useEffect } from 'react';

import { cancelBookingAction, type BookingFormState } from '@/lib/actions/booking.actions';

const initialState: BookingFormState = { ok: false };
const buttonClass =
  'inline-flex h-9 w-fit cursor-pointer items-center justify-center gap-2 rounded-lg border border-red-400/30 px-3 text-sm text-red-200 transition-colors hover:bg-red-400/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300 focus-visible:ring-offset-2 focus-visible:ring-offset-dark-100 disabled:cursor-not-allowed disabled:opacity-60';

export default function CancelBookingButton({ bookingId }: { bookingId: string }) {
  const router = useRouter();
  const [state, formAction, isPending] = useActionState(cancelBookingAction, initialState);

  useEffect(() => {
    if (state.ok) router.refresh();
  }, [state, router]);

  return (
    <div className="flex flex-col gap-1">
      <form action={formAction}>
        <input type="hidden" name="bookingId" value={bookingId} />
        <button type="submit" disabled={isPending} className={buttonClass}>
          {isPending && (
            <Loader2
              aria-hidden="true"
              className="size-4 animate-spin motion-reduce:animate-none"
            />
          )}
          {isPending ? 'Cancelando…' : <XCircle aria-hidden="true" className="size-4" />}
          {isPending ? null : 'Cancelar reserva'}
        </button>
      </form>
      {state.message && !state.ok && (
        <p role="alert" className="text-sm text-red-400">
          {state.message}
        </p>
      )}
    </div>
  );
}
