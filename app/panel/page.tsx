import { CalendarDays, Clock, Download, MapPin, Pencil, Plus, QrCode, Settings, Users } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';

import DeleteEventButton from '@/components/panel/DeleteEventButton';
import MetricCard from '@/components/panel/MetricCard';
import OccupancyBar from '@/components/panel/OccupancyBar';
import { getOrganizerEventsPage, getOrganizerMetrics } from '@/lib/actions/booking.actions';
import { requireRole } from '@/lib/auth/guards';
import { formatEventDate, formatEventTimeRange } from '@/lib/datetime';

const primaryButtonClass =
  'inline-flex h-11 w-fit items-center justify-center gap-2 rounded-lg bg-primary px-5 text-base font-semibold text-black transition-colors duration-200 hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-dark-100';
const secondaryLinkClass =
  'inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-white/10 px-3 text-sm text-light-100 transition-colors hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-dark-100';

const disabledPageClass =
  'inline-flex h-9 items-center justify-center rounded-lg border border-white/5 px-3 text-sm text-light-200/40';

export default async function PanelPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string | string[] }>;
}) {
  const authz = await requireRole(['organizer', 'admin']);
  if (!authz.ok) {
    if (authz.code === 'UNAUTHENTICATED') redirect('/login?next=/panel');
    return (
      <section className="py-8">
        <h1 className="font-schibsted-grotesk text-2xl font-bold">Acceso denegado</h1>
        <p className="mt-2 text-sm text-light-200">El panel es solo para organizadores.</p>
      </section>
    );
  }

  const params = await searchParams;
  const rawPage = typeof params.page === 'string' ? Number.parseInt(params.page, 10) : Number.NaN;
  const requestedPage = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;
  const [metrics, pageData] = await Promise.all([
    getOrganizerMetrics(),
    getOrganizerEventsPage({ page: requestedPage }),
  ]);
  const events = pageData.events;
  const isAdmin = authz.user.role === 'admin';

  const occupancyHint =
    metrics.occupancy.percent !== null
      ? `${metrics.occupancy.confirmedWithCapacity} de ${metrics.occupancy.capacityTotal} plazas en eventos con cupo${
          metrics.occupancy.unlimitedEvents > 0
            ? ` · ${metrics.occupancy.unlimitedEvents} sin límite`
            : ''
        }`
      : metrics.occupancy.unlimitedEvents > 0
        ? `${metrics.occupancy.unlimitedEvents} eventos sin límite de cupo`
        : 'Sin eventos con cupo';

  return (
    <section className="flex flex-col gap-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1">
          <p className="font-martian-mono text-[11px] tracking-[0.22em] text-primary uppercase">
            Panel
          </p>
          <h1 className="font-schibsted-grotesk text-3xl font-bold">
            {isAdmin ? 'Todos los eventos' : 'Mis eventos'}
          </h1>
          <p className="text-sm text-light-200">
            {isAdmin
              ? 'Gestioná los eventos publicados en la plataforma.'
              : 'Creá, editá o eliminá tus eventos.'}
          </p>
        </div>
        <Link href="/panel/events/new" className={primaryButtonClass}>
          <Plus aria-hidden="true" className="size-5" />
          Nuevo evento
        </Link>
      </header>

      <section
        aria-label="Métricas de los eventos gestionados"
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        <MetricCard
          label="Eventos"
          value={metrics.events.total}
          hint={`${metrics.events.upcoming} próximos · ${metrics.events.past} pasados`}
        />
        <MetricCard
          label="Reservas confirmadas"
          value={metrics.bookings.confirmed}
          hint={`${metrics.bookings.total} en total · ${metrics.bookings.cancelled} canceladas`}
        />
        <MetricCard
          label="Canceladas"
          value={metrics.bookings.cancelled}
          hint="Reservas canceladas"
        />
        <MetricCard
          label="Ocupación media"
          value={metrics.occupancy.percent !== null ? `${metrics.occupancy.percent}%` : '—'}
          hint={occupancyHint}
        />
      </section>

      {events.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-white/10 bg-dark-100/70 px-6 py-14 text-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-dark-200 text-light-200">
            <CalendarDays aria-hidden="true" className="size-6" />
          </span>
          <h2 className="font-schibsted-grotesk text-xl font-semibold">Todavía no hay eventos</h2>
          <p className="max-w-md text-sm text-light-200">
            Cuando publiques tu primer evento va a aparecer acá para editarlo o eliminarlo.
          </p>
          <Link href="/panel/events/new" className={`${primaryButtonClass} mt-2`}>
            <Plus aria-hidden="true" className="size-5" />
            Crear mi primer evento
          </Link>
        </div>
      ) : (
        <ul className="flex flex-col gap-4">
          {events.map((event) => (
            <li
              key={event.id}
              className="flex flex-col gap-4 rounded-xl border border-white/10 bg-dark-100/70 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
            >
              <div className="flex min-w-0 flex-col gap-2">
                <Link
                  href={`/events/${event.slug}`}
                  className="w-fit rounded-sm font-schibsted-grotesk text-lg font-semibold text-light-100 transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  {event.title}
                </Link>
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
                  <span className="inline-flex items-center gap-1.5">
                    <Users aria-hidden="true" className="size-4" />
                    Confirmadas {event.confirmed}
                    {event.capacity !== null ? ` / ${event.capacity}` : ''}
                    {event.cancelled > 0 ? ` · ${event.cancelled} canceladas` : ''}
                  </span>
                </div>
                <OccupancyBar
                  percent={event.occupancyPercent}
                  label={`Ocupación de ${event.title}`}
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={`/panel/events/${event.id}`}
                  aria-label={`Gestionar ${event.title}`}
                  className={secondaryLinkClass}
                >
                  <Settings aria-hidden="true" className="size-4" />
                  Gestionar
                </Link>
                <Link
                  href={`/panel/events/${event.id}/asistencia`}
                  aria-label={`Asistencia en vivo de ${event.title}`}
                  className={secondaryLinkClass}
                >
                  <QrCode aria-hidden="true" className="size-4" />
                  Asistencia
                </Link>
                <Link
                  href={`/events/${event.slug}`}
                  aria-label={`Ver ${event.title}`}
                  className={secondaryLinkClass}
                >
                  Ver
                </Link>
                <Link
                  href={`/panel/events/${event.id}/edit`}
                  aria-label={`Editar ${event.title}`}
                  className={secondaryLinkClass}
                >
                  <Pencil aria-hidden="true" className="size-4" />
                  Editar
                </Link>
                <a
                  href={`/panel/events/${event.id}/export`}
                  aria-label={`Exportar reservas de ${event.title} en CSV`}
                  className={secondaryLinkClass}
                >
                  <Download aria-hidden="true" className="size-4" />
                  Exportar CSV
                </a>
                <DeleteEventButton
                  eventId={event.id}
                  eventTitle={event.title}
                  bookingCount={event.totalBookings}
                />
              </div>
            </li>
          ))}
        </ul>
      )}

      {pageData.totalPages > 1 && (
        <nav aria-label="Paginación de eventos" className="flex items-center justify-between gap-3">
          {pageData.page > 1 ? (
            <Link href={`/panel?page=${pageData.page - 1}`} className={secondaryLinkClass}>
              Anterior
            </Link>
          ) : (
            <span className={disabledPageClass} aria-disabled="true">
              Anterior
            </span>
          )}
          <span className="text-sm text-light-200">
            Página {pageData.page} de {pageData.totalPages} · {pageData.total}{' '}
            {pageData.total === 1 ? 'evento' : 'eventos'}
          </span>
          {pageData.page < pageData.totalPages ? (
            <Link href={`/panel?page=${pageData.page + 1}`} className={secondaryLinkClass}>
              Siguiente
            </Link>
          ) : (
            <span className={disabledPageClass} aria-disabled="true">
              Siguiente
            </span>
          )}
        </nav>
      )}
    </section>
  );
}
