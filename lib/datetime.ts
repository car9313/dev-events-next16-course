/**
 * Formato de fechas para la UI.
 *
 * Se formatea en UTC a propósito: el resultado es determinista entre la máquina
 * de desarrollo, el build y el servidor, y no depende del ICU de Node ni del
 * huso horario del proceso. La zona real del evento la describe `location`.
 */

const MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
] as const;

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/** 2026-03-15T09:00:00Z → "15 de marzo de 2026" */
export function formatEventDate(value: Date | null | undefined): string {
  if (!value) return '';

  const date = new Date(value);
  return `${date.getUTCDate()} de ${MONTHS[date.getUTCMonth()]} de ${date.getUTCFullYear()}`;
}

/** 2026-03-15T09:00:00Z → "09:00" */
export function formatEventTime(value: Date | null | undefined): string {
  if (!value) return '';

  const date = new Date(value);
  return `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`;
}

/** 2026-03-15T09:00:00Z → "2026-03-15" (valor de <input type="date"> en UTC). */
export function formatEventDateInput(value: Date | null | undefined): string {
  if (!value) return '';

  const date = new Date(value);
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

/** 2026-03-15T09:05:00Z → "09:05" (valor de <input type="time"> en UTC). */
export function formatEventTimeInput(value: Date | null | undefined): string {
  return formatEventTime(value);
}

/** `true` si la fecha (inicio del evento) ya pasó respecto de ahora. */
export function isEventPast(value: Date | null | undefined, now: number = Date.now()): boolean {
  if (!value) return false;
  return new Date(value).getTime() < now;
}

/** Rango legible: "09:00 – 18:00" o solo la hora de inicio si no hay fin. */
export function formatEventTimeRange(
  startsAt: Date | null | undefined,
  endsAt: Date | null | undefined,
): string {
  const start = formatEventTime(startsAt);
  const end = formatEventTime(endsAt);

  if (!start) return '';
  return end ? `${start} – ${end}` : start;
}
