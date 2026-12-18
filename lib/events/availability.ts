export type AvailabilityTone = 'low' | 'full';

export type AvailabilityBadge = {
  label: string;
  tone: AvailabilityTone;
};

/**
 * Aviso de disponibilidad para tarjetas de eventos próximos. Solo aplica con
 * cupo definido: lleno → «Cupo completo»; quedan ≤3 lugares o ≤10% → «Últimos
 * lugares». Las canceladas no descuentan cupo (se pasa el confirmado).
 */
export function getAvailabilityBadge(
  confirmed: number,
  capacity: number | null,
): AvailabilityBadge | null {
  if (capacity === null || capacity <= 0) return null;

  const available = Math.max(capacity - Math.max(confirmed, 0), 0);
  if (available === 0) return { label: 'Cupo completo', tone: 'full' };
  if (available <= 3 || available <= Math.ceil(capacity * 0.1)) {
    return { label: 'Últimos lugares', tone: 'low' };
  }
  return null;
}
