export type CheckInWindow = {
  opensAt: Date;
  closesAt: Date;
};

export type CheckInAvailability = 'not_started' | 'open' | 'closed';

function endOfUtcDay(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 1) - 1,
  );
}

/**
 * Ventana de check-in (decisión 1A): abre en `startsAt`; cierra en `endsAt` o,
 * si no hay fin explícito, al final del día UTC del inicio.
 */
export function getCheckInWindow(startsAt: Date, endsAt: Date | null): CheckInWindow {
  return {
    opensAt: startsAt,
    closesAt: endsAt ?? endOfUtcDay(startsAt),
  };
}

export function getCheckInAvailability(
  startsAt: Date,
  endsAt: Date | null,
  now: Date = new Date(),
): CheckInAvailability {
  const { opensAt, closesAt } = getCheckInWindow(startsAt, endsAt);
  const time = now.getTime();
  if (time < opensAt.getTime()) return 'not_started';
  if (time > closesAt.getTime()) return 'closed';
  return 'open';
}
