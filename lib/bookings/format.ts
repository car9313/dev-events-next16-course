/** Aviso de reservas que se eliminarán en cascada al borrar un evento (R4). */
export function formatBookingsDeletionWarning(count: number): string | null {
  if (!Number.isFinite(count) || count <= 0) return null;
  return count === 1
    ? 'También se eliminará 1 reserva asociada.'
    : `También se eliminarán ${count} reservas asociadas.`;
}
