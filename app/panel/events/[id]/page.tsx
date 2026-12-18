import {
  ArrowLeft,
  CalendarDays,
  Clock,
  Download,
  MapPin,
  Pencil,
  QrCode,
} from 'lucide-react';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';

import DeleteEventButton from '@/components/panel/DeleteEventButton';
import MetricCard from '@/components/panel/MetricCard';
import OccupancyBar from '@/components/panel/OccupancyBar';
import { getEventManagement } from '@/lib/actions/booking.actions';
import { requireRole } from '@/lib/auth/guards';
import {
  formatEventDate,
  formatEventTime,
  formatEventTimeRange,
  isEventPast,
} from '@/lib/datetime';

const secondaryLinkClass =
  'inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-white/10 px-3 text-sm text-light-100 transition-colors hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-dark-100';

type RouteParams = {
  params: Promise<{ id: string }>;
};

export default async function ManageEventPage({ params }: RouteParams) {
  const { id } = await params;
  const authz = await requireRole(['organizer', 'admin']);
  if (!authz.ok) {
    redirect(
      authz.code === 'UNAUTHENTICATED'
        ? `/login?next=${encodeURIComponent(`/panel/events/${id}`)}`
        : '/panel',
    );
  }

  const detail = await getEventManagement(id);
  if (!detail) notFound();

  const { event, metrics, bookings } = detail;
  const isPast = isEventPast(event.startsAt);
  const present = bookings.filter(
    (booking) => booking.status === 'confirmed' && booking.checkedInAt !== null,
  ).length;

  return (
    <section className="flex flex-col gap-8">
      <div className="flex flex-col gap-4">
        <Link
          href="/panel"
          className="inline-flex w-fit items-center gap-1.5 rounded-sm text-sm text-light-200 transition-colors hover:text-light-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          Volver al panel
        </Link>

        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex flex-col gap-2">
            <p className="font-martian-mono text-[11px] tracking-[0.22em] text-primary uppercase">
              Gestión de evento
            </p>
            <h1 className="font-schibsted-grotesk text-3xl font-bold">{event.title}</h1>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-light-200">
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays aria-hidden="true" className="size-4" />
                {formatEventDate(event.startsAt)}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Clock aria-hidden="true" className="size-4" />
                {formatEventTimeRange(event.startsAt, event.endsAt)}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <MapPin aria-hidden="true" className="size-4" />
                {event.location}
              </span>
              <span
                className={
                  isPast
                    ? 'rounded-full bg-dark-200 px-2 py-0.5 text-xs text-light-200'
                    : 'rounded-full bg-primary/15 px-2 py-0.5 text-xs text-primary'
                }
              >
                {isPast ? 'Pasado' : 'Próximo'}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link href={`/events/${event.slug}`} className={secondaryLinkClass}>
              Ver evento
            </Link>
            <Link href={`/panel/events/${event.id}/edit`} className={secondaryLinkClass}>
              <Pencil aria-hidden="true" className="size-4" />
              Editar
            </Link>
            <Link href={`/panel/events/${event.id}/asistencia`} className={secondaryLinkClass}>
              <QrCode aria-hidden="true" className="size-4" />
              Asistencia en vivo
            </Link>
            <a href={`/panel/events/${event.id}/export`} className={secondaryLinkClass}>
              <Download aria-hidden="true" className="size-4" />
              Exportar CSV
            </a>
            <DeleteEventButton
              eventId={event.id}
              eventTitle={event.title}
              bookingCount={metrics.totalBookings}
            />
          </div>
        </div>
      </div>

      <section aria-label="Métricas del evento" className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Reservas confirmadas"
            value={
              event.capacity !== null ? `${metrics.confirmed} / ${event.capacity}` : metrics.confirmed
            }
            hint={
              event.capacity !== null
                ? `${metrics.occupancyPercent ?? 0}% de ocupación · ${present} presentes`
                : `${present} presentes · sin límite de cupo`
            }
          />
          <MetricCard
            label="Total de reservas"
            value={metrics.totalBookings}
            hint={`${metrics.confirmed} confirmadas · ${metrics.cancelled} canceladas`}
          />
          <MetricCard
            label="Canceladas"
            value={metrics.cancelled}
            hint="No cuentan para el cupo"
          />
          <MetricCard
            label="Disponibles"
            value={metrics.available === null ? 'Sin límite' : metrics.available}
            hint={event.capacity !== null ? 'Plazas libres' : 'Cupo abierto'}
          />
        </div>
        <OccupancyBar percent={metrics.occupancyPercent} label={`Ocupación de ${event.title}`} />
      </section>

      <section aria-labelledby="event-bookings-title" className="flex flex-col gap-4">
        <div className="flex items-center gap-2">
          <h2 id="event-bookings-title" className="font-schibsted-grotesk text-xl font-semibold">
            Reservas
          </h2>
          <span className="rounded-full bg-dark-200 px-2 py-0.5 text-xs text-light-200">
            {bookings.length}
          </span>
        </div>

        {bookings.length === 0 ? (
          <p className="rounded-xl border border-white/10 bg-dark-100/60 p-4 text-sm text-light-200">
            Todavía no hay reservas para este evento.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-white/10 bg-dark-100/70">
            <table className="w-full min-w-[640px] text-left text-sm">
              <caption className="sr-only">Reservas de {event.title}</caption>
              <thead className="border-b border-white/10 text-xs tracking-wide text-light-200 uppercase">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Nombre
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Email
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Estado
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Fecha de reserva
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Check-in
                  </th>
                </tr>
              </thead>
              <tbody>
                {bookings.map((booking) => (
                  <tr key={booking.id} className="border-b border-white/5 last:border-b-0">
                    <td className="px-4 py-3 text-light-100">{booking.attendeeName || '—'}</td>
                    <td className="px-4 py-3 text-light-200">{booking.attendeeEmail}</td>
                    <td className="px-4 py-3">
                      <span
                        className={
                          booking.status === 'confirmed'
                            ? 'rounded-full bg-primary/15 px-2 py-0.5 text-xs text-primary'
                            : 'rounded-full bg-dark-200 px-2 py-0.5 text-xs text-light-200'
                        }
                      >
                        {booking.status === 'confirmed' ? 'Confirmada' : 'Cancelada'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-light-200">
                      {formatEventDate(booking.createdAt)} {formatEventTime(booking.createdAt)} UTC
                    </td>
                    <td className="px-4 py-3 text-light-200">
                      {booking.checkedInAt
                        ? `${formatEventDate(booking.checkedInAt)} ${formatEventTime(booking.checkedInAt)} UTC`
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </section>
  );
}
