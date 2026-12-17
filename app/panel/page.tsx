import { CalendarDays, Clock, Download, MapPin, Pencil, Plus, Users } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';

import DeleteEventButton from '@/components/panel/DeleteEventButton';
import { getConfirmedBookingCounts } from '@/lib/actions/booking.actions';
import { getManagedEvents } from '@/lib/actions/event.actions';
import { requireRole } from '@/lib/auth/guards';
import { formatEventDate, formatEventTimeRange } from '@/lib/datetime';

const primaryButtonClass =
  'inline-flex h-11 w-fit items-center justify-center gap-2 rounded-lg bg-primary px-5 text-base font-semibold text-black transition-colors duration-200 hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-dark-100';
const secondaryLinkClass =
  'inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-white/10 px-3 text-sm text-light-100 transition-colors hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-dark-100';

export default async function PanelPage() {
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

  const events = await getManagedEvents();
  const bookingCounts = await getConfirmedBookingCounts(events.map((event) => event.id));
  const isAdmin = authz.user.role === 'admin';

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
                    {bookingCounts[event.id] ?? 0}
                    {event.capacity !== null ? ` / ${event.capacity}` : ''} reservas
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={`/events/${event.slug}`}
                  aria-label={`Ver ${event.title}`}
                  className={secondaryLinkClass}
                >
                  Ver
                </Link>
                <a
                  href={`/panel/events/${event.id}/export`}
                  aria-label={`Exportar reservas de ${event.title} en CSV`}
                  className={secondaryLinkClass}
                >
                  <Download aria-hidden="true" className="size-4" />
                  Exportar CSV
                </a>
                <Link
                  href={`/panel/events/${event.id}/edit`}
                  aria-label={`Editar ${event.title}`}
                  className={secondaryLinkClass}
                >
                  <Pencil aria-hidden="true" className="size-4" />
                  Editar
                </Link>
                <DeleteEventButton eventId={event.id} eventTitle={event.title} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
