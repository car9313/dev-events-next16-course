export type BookingCsvRow = {
  attendeeName: string;
  attendeeEmail: string;
  status: 'confirmed' | 'cancelled';
  createdAt: Date;
  checkedInAt: Date | null;
};

const STATUS_LABELS: Record<BookingCsvRow['status'], string> = {
  confirmed: 'confirmada',
  cancelled: 'cancelada',
};

/**
 * Celda CSV segura: neutraliza fórmulas al abrir en Excel/Sheets (celdas que
 * empiezan con = + - @) y escapa comas, comillas y saltos de línea.
 */
function csvCell(value: string): string {
  let text = value;
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  if (/[",\n\r]/.test(text)) text = `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function buildBookingsCsv(rows: readonly BookingCsvRow[]): string {
  const lines = [
    'nombre,email,estado,fecha_reserva,check_in',
    ...rows.map((row) =>
      [
        row.attendeeName,
        row.attendeeEmail,
        STATUS_LABELS[row.status],
        row.createdAt.toISOString(),
        row.checkedInAt ? row.checkedInAt.toISOString() : '',
      ]
        .map(csvCell)
        .join(','),
    ),
  ];
  return `\uFEFF${lines.join('\n')}\n`;
}
