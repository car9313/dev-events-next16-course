'use client';

import { CheckCircle2, Clock } from 'lucide-react';
import { useEffect, useState } from 'react';

import MetricCard from '@/components/panel/MetricCard';
import type { EventAttendance } from '@/lib/checkin/attendance';
import { formatEventDate, formatEventTime } from '@/lib/datetime';

type AttendanceBoardProps = {
  eventId: string;
  initial: EventAttendance;
};

type ConnectionState = 'connecting' | 'live' | 'reconnecting';

function formatUtcTime(iso: string): string {
  return `${formatEventTime(new Date(iso))} UTC`;
}

function windowLabel(state: EventAttendance['window']['state'], opensAt: string, closesAt: string) {
  if (state === 'open') return `Check-in abierto · cierra ${formatUtcTime(closesAt)}`;
  if (state === 'not_started') {
    return `El check-in abre el ${formatEventDate(new Date(opensAt))} a las ${formatUtcTime(opensAt)}`;
  }
  return `Check-in cerrado · cerró el ${formatEventDate(new Date(closesAt))} a las ${formatUtcTime(closesAt)}`;
}

export default function AttendanceBoard({ eventId, initial }: AttendanceBoardProps) {
  const [data, setData] = useState<EventAttendance>(initial);
  const [connection, setConnection] = useState<ConnectionState>('connecting');

  useEffect(() => {
    const source = new EventSource(
      `/panel/events/${encodeURIComponent(eventId)}/asistencia/stream`,
    );
    let active = true;

    const onAttendance = (event: Event) => {
      if (!active) return;
      try {
        const next = JSON.parse((event as MessageEvent<string>).data) as EventAttendance;
        if (next && typeof next === 'object' && next.counts && Array.isArray(next.bookings)) {
          setData(next);
        }
      } catch {
        // un evento malformado no debe tumbar el tablero
      }
    };

    source.addEventListener('attendance', onAttendance);
    source.onopen = () => {
      if (active) setConnection('live');
    };
    source.onerror = () => {
      if (active) setConnection('reconnecting');
    };

    return () => {
      active = false;
      source.removeEventListener('attendance', onAttendance);
      source.close();
    };
  }, [eventId]);

  const { counts, bookings } = data;
  const connectionLabel =
    connection === 'live' ? 'En vivo' : connection === 'reconnecting' ? 'Reconectando…' : 'Conectando…';
  const connectionTone =
    connection === 'live'
      ? 'bg-primary/15 text-primary'
      : connection === 'reconnecting'
        ? 'bg-yellow-400/10 text-yellow-300'
        : 'bg-dark-200 text-light-200';

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-schibsted-grotesk text-xl font-semibold">Tablero de asistencia</h2>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ${connectionTone}`}
          aria-live="polite"
        >
          <span
            aria-hidden="true"
            className={`size-1.5 rounded-full ${connection === 'live' ? 'animate-pulse motion-reduce:animate-none' : ''} bg-current`}
          />
          {connectionLabel}
        </span>
      </div>

      <p className="flex items-center gap-2 text-sm text-light-200">
        <Clock aria-hidden="true" className="size-4 shrink-0" />
        {windowLabel(data.window.state, data.window.opensAt, data.window.closesAt)}
      </p>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Reservados"
          value={counts.reserved}
          hint={
            counts.cancelled > 0
              ? `Confirmadas · ${counts.cancelled} canceladas`
              : 'Reservas confirmadas'
          }
        />
        <MetricCard label="Presentes" value={counts.present} hint="Con check-in registrado" />
        <MetricCard label="Ausentes" value={counts.absent} hint="Confirmadas sin check-in" />
        <MetricCard
          label="Asistencia"
          value={counts.attendancePercent === null ? '—' : `${counts.attendancePercent}%`}
          hint={`${counts.present} de ${counts.reserved} presentes`}
        />
      </div>

      <section aria-labelledby="attendance-bookings-title" className="flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <h3 id="attendance-bookings-title" className="font-schibsted-grotesk text-lg font-semibold">
            Reservas del evento
          </h3>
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
            <table className="w-full min-w-[560px] text-left text-sm">
              <caption className="sr-only">Asistencia de {data.event.title}</caption>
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
                    Check-in
                  </th>
                </tr>
              </thead>
              <tbody>
                {bookings.map((booking) => (
                  <tr key={booking.bookingId} className="border-b border-white/5 last:border-b-0">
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
                    <td className="px-4 py-3">
                      {booking.checkedInAt ? (
                        <span className="inline-flex items-center gap-1.5 text-primary">
                          <CheckCircle2 aria-hidden="true" className="size-4" />
                          {formatUtcTime(booking.checkedInAt)}
                        </span>
                      ) : booking.status === 'confirmed' ? (
                        <span className="text-light-200">Ausente</span>
                      ) : (
                        <span className="text-light-200">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
