import { ArrowLeft, CalendarDays, Clock, Download, MapPin } from 'lucide-react';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';

import AttendanceBoard from '@/components/panel/AttendanceBoard';
import CheckInScanner from '@/components/panel/CheckInScanner';
import { getEventAttendance } from '@/lib/actions/checkin.actions';
import { requireRole } from '@/lib/auth/guards';
import { formatEventDate, formatEventTimeRange } from '@/lib/datetime';

const secondaryLinkClass =
  'inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-white/10 px-3 text-sm text-light-100 transition-colors hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-dark-100';

type RouteParams = {
  params: Promise<{ id: string }>;
};

export default async function EventAttendancePage({ params }: RouteParams) {
  const { id } = await params;
  const authz = await requireRole(['organizer', 'admin']);
  if (!authz.ok) {
    redirect(
      authz.code === 'UNAUTHENTICATED'
        ? `/login?next=${encodeURIComponent(`/panel/events/${id}/asistencia`)}`
        : '/panel',
    );
  }

  const result = await getEventAttendance(id);
  if (!result.ok) notFound();

  const { event } = result.data;
  const startsAt = new Date(event.startsAt);
  const endsAt = event.endsAt ? new Date(event.endsAt) : null;

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-col gap-4">
        <Link
          href={`/panel/events/${event.id}`}
          className="inline-flex w-fit items-center gap-1.5 rounded-sm text-sm text-light-200 transition-colors hover:text-light-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          Volver a gestión del evento
        </Link>

        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex flex-col gap-2">
            <p className="font-martian-mono text-[11px] tracking-[0.22em] text-primary uppercase">
              Asistencia en vivo
            </p>
            <h1 className="font-schibsted-grotesk text-3xl font-bold">{event.title}</h1>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-light-200">
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays aria-hidden="true" className="size-4" />
                {formatEventDate(startsAt)}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Clock aria-hidden="true" className="size-4" />
                {formatEventTimeRange(startsAt, endsAt)}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <MapPin aria-hidden="true" className="size-4" />
                {event.location}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link href={`/events/${event.slug}`} className={secondaryLinkClass}>
              Ver evento
            </Link>
            <a href={`/panel/events/${event.id}/export`} className={secondaryLinkClass}>
              <Download aria-hidden="true" className="size-4" />
              Exportar CSV
            </a>
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)] lg:items-start">
        <CheckInScanner eventId={event.id} />
        <AttendanceBoard eventId={event.id} initial={result.data} />
      </div>
    </section>
  );
}
