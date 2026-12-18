'use client';

import { CheckCircle2, Loader2, LogIn } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useActionState, useEffect } from 'react';

import CancelBookingButton from '@/components/CancelBookingButton';
import { createBookingAction, type BookingFormState } from '@/lib/actions/booking.actions';

const initialState: BookingFormState = { ok: false };
const primaryButtonClass =
  'inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-lg bg-primary px-5 text-base font-semibold text-black transition-colors duration-200 hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-dark-100 disabled:cursor-not-allowed disabled:opacity-60';

type BookEventProps = {
  eventId: string;
  slug: string;
  userEmail: string | null;
  canBook: boolean;
  bookingCount: number;
  capacity: number | null;
  isPast: boolean;
  myBooking: { id: string; status: 'confirmed' | 'cancelled' } | null;
};

export default function BookEvent({
  eventId,
  slug,
  userEmail,
  canBook,
  bookingCount,
  capacity,
  isPast,
  myBooking,
}: BookEventProps) {
  const router = useRouter();
  const [state, formAction, isPending] = useActionState(createBookingAction, initialState);

  useEffect(() => {
    if (state.ok) router.refresh();
  }, [state, router]);

  const confirmed = myBooking?.status === 'confirmed' || state.ok;
  const full = capacity !== null && bookingCount >= capacity;

  if (isPast) {
    return (
      <div id="book-event">
        <p className="text-sm text-light-200">Este evento ya pasó.</p>
      </div>
    );
  }

  if (confirmed) {
    return (
      <div id="book-event" className="flex flex-col gap-3">
        <p className="inline-flex items-center gap-2 text-sm font-medium text-light-100">
          <CheckCircle2 aria-hidden="true" className="size-5 text-primary" />
          Tu reserva está confirmada
        </p>
        <p className="text-sm text-light-200">
          La reserva quedó a nombre de <span className="text-light-100">{userEmail ?? 'tu cuenta'}</span>.
        </p>
        {myBooking?.status === 'confirmed' && canBook && <CancelBookingButton bookingId={myBooking.id} />}
        {myBooking?.status === 'confirmed' && !canBook && (
          <p className="text-xs text-light-200">
            Las cancelaciones se hacen con una cuenta de Asistente.
          </p>
        )}
      </div>
    );
  }

  if (!userEmail) {
    return (
      <div id="book-event" className="flex flex-col gap-3">
        <p className="text-sm text-light-200">
          Ingresá con tu cuenta de Asistente para reservar una plaza.
        </p>
        <Link
          href={`/login?next=${encodeURIComponent(`/events/${slug}`)}`}
          className={primaryButtonClass}
        >
          <LogIn aria-hidden="true" className="size-4" />
          Iniciar sesión para reservar
        </Link>
      </div>
    );
  }

  if (!canBook) {
    return (
      <div id="book-event">
        <p className="text-sm text-light-200">
          Las reservas se hacen con una cuenta de Asistente.
        </p>
      </div>
    );
  }

  return (
    <form id="book-event" action={formAction} aria-busy={isPending} className="flex flex-col gap-3">
      <input type="hidden" name="eventId" value={eventId} />
      <p className="text-sm text-light-200">
        Vas a reservar con <span className="text-light-100">{userEmail}</span>.
      </p>

      {full || state.code === 'EVENT_FULL' ? (
        <p className="text-sm text-light-200">No quedan plazas para este evento.</p>
      ) : (
        <button type="submit" disabled={isPending} className={primaryButtonClass}>
          {isPending && (
            <Loader2
              aria-hidden="true"
              className="size-5 animate-spin motion-reduce:animate-none"
            />
          )}
          {isPending ? 'Reservando…' : 'Reservar plaza'}
        </button>
      )}

      {state.message && !state.ok && state.code !== 'EVENT_FULL' && (
        <p role="alert" className="text-sm text-red-400">
          {state.message}
        </p>
      )}
    </form>
  );
}
