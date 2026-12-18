import Link from 'next/link';
import { redirect } from 'next/navigation';

import RoleRequestPanel from '@/components/account/RoleRequestPanel';
import QrCode from '@/components/QrCode';
import CancelBookingButton from '@/components/CancelBookingButton';
import { getMyPendingRoleRequest } from '@/lib/actions/admin.actions';
import { getMyBookings } from '@/lib/actions/booking.actions';
import { logoutAction } from '@/lib/auth/actions';
import { getCurrentUser, type UserRole } from '@/lib/auth/session';
import { getCheckInAvailability } from '@/lib/checkin/window';
import { signCheckInToken } from '@/lib/checkin/token';
import { formatEventDate, formatEventTime, formatEventTimeRange, isEventPast } from '@/lib/datetime';

const ROLE_LABELS: Record<UserRole, string> = {
  attendee: 'Asistente',
  organizer: 'Organizador',
  admin: 'Administrador',
};

export default async function AccountPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login?next=/account');

  const pending = user.role === 'attendee' ? await getMyPendingRoleRequest() : null;
  const bookings = await getMyBookings();

  return (
    <section className="mx-auto max-w-md px-5 py-16">
      <h1 className="mb-6 text-2xl font-bold">Mi cuenta</h1>
      <dl className="flex flex-col gap-3">
        <div>
          <dt className="text-light-200 text-sm">Nombre</dt>
          <dd>{user.name}</dd>
        </div>
        <div>
          <dt className="text-light-200 text-sm">Email</dt>
          <dd>{user.email}</dd>
        </div>
        <div>
          <dt className="text-light-200 text-sm">Rol</dt>
          <dd>{ROLE_LABELS[user.role]}</dd>
        </div>
      </dl>

      {user.role === 'attendee' && (
        <div className="mt-10 flex flex-col gap-3">
          <h2 className="font-schibsted-grotesk text-xl font-bold">Publicar eventos</h2>
          <RoleRequestPanel pendingDate={pending ? formatEventDate(pending.createdAt) : null} />
        </div>
      )}

      {(bookings.length > 0 || user.role === 'attendee') && (
      <div className="mt-10 flex flex-col gap-3">
        <h2 className="font-schibsted-grotesk text-xl font-bold">Mis reservas</h2>
        {bookings.length === 0 ? (
          <p className="rounded-xl border border-white/10 bg-dark-100/70 p-4 text-sm text-light-200">
            Todavía no reservaste ninguna plaza.{' '}
            <Link href="/events" className="text-primary underline underline-offset-2">
              Explorá los eventos
            </Link>
            .
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {bookings.map((booking) => {
              const confirmed = booking.status === 'confirmed';
              const isPast = isEventPast(booking.eventStartsAt);
              const checkInState = getCheckInAvailability(
                booking.eventStartsAt,
                booking.eventEndsAt,
              );
              const token =
                confirmed && checkInState !== 'closed'
                  ? signCheckInToken({ bookingId: booking.id, eventId: booking.eventId })
                  : null;
              return (
                <li
                  key={booking.id}
                  className="flex flex-col gap-2 rounded-xl border border-white/10 bg-dark-100/70 p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <Link
                      href={`/events/${booking.eventSlug}`}
                      className="rounded-sm font-schibsted-grotesk text-base font-semibold text-light-100 transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      {booking.eventTitle}
                    </Link>
                    <span
                      className={
                        confirmed
                          ? 'rounded-full bg-primary/15 px-2 py-0.5 text-xs text-primary'
                          : 'rounded-full bg-dark-200 px-2 py-0.5 text-xs text-light-200'
                      }
                    >
                      {confirmed ? 'Confirmada' : 'Cancelada'}
                    </span>
                  </div>
                  <p className="text-sm text-light-200">
                    {formatEventDate(booking.eventStartsAt)} ·{' '}
                    {formatEventTimeRange(booking.eventStartsAt, booking.eventEndsAt)} ·{' '}
                    {booking.eventLocation}
                  </p>
                  {confirmed && !isPast && user.role === 'attendee' && (
                    <CancelBookingButton bookingId={booking.id} />
                  )}
                  {confirmed && !isPast && user.role !== 'attendee' && (
                    <p className="text-xs text-light-200">
                      Las cancelaciones se hacen con una cuenta de Asistente.
                    </p>
                  )}
                  {confirmed && token && (
                    <details className="rounded-lg border border-white/10 bg-dark-200/40 p-3">
                      <summary className="w-fit cursor-pointer rounded-sm text-sm font-medium text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                        Ver mi QR
                      </summary>
                      <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center">
                        <div className="w-fit rounded-lg bg-white p-2">
                          <QrCode
                            value={token}
                            label={`Código QR de tu reserva para ${booking.eventTitle}`}
                            className="size-44"
                          />
                        </div>
                        <div className="flex flex-col gap-1 text-sm text-light-200">
                          {checkInState === 'not_started' ? (
                            <p>
                              El check-in abre cuando empiece el evento:{' '}
                              {formatEventDate(booking.eventStartsAt)} a las{' '}
                              {formatEventTime(booking.eventStartsAt)} UTC.
                            </p>
                          ) : (
                            <p className="text-light-100">
                              Mostrá este QR al organizador para registrar tu llegada.
                            </p>
                          )}
                          <p className="text-xs">
                            Se escanea en la pantalla de asistencia del organizador.
                          </p>
                        </div>
                      </div>
                    </details>
                  )}
                  {confirmed && checkInState === 'closed' && (
                    <p className="text-xs text-light-200">Este evento ya pasó.</p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
      )}

      <form action={logoutAction} className="mt-8">
        <button
          type="submit"
          className="bg-dark-200 hover:bg-dark-200/80 cursor-pointer rounded-[6px] px-4 py-2.5"
        >
          Cerrar sesión
        </button>
      </form>
    </section>
  );
}
