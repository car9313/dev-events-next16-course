import { describe, expect, it } from 'vitest';

import { buildBookingsCsv } from './csv';

describe('buildBookingsCsv', () => {
  it('incluye BOM, cabecera y una fila con fecha ISO y check_in vacío', () => {
    const csv = buildBookingsCsv([
      {
        attendeeName: 'Ana Pérez',
        attendeeEmail: 'ana@example.com',
        status: 'confirmed',
        createdAt: new Date('2027-03-15T09:00:00.000Z'),
        checkedInAt: null,
      },
    ]);

    expect(csv.startsWith('\uFEFF')).toBe(true);
    const lines = csv.replace('\uFEFF', '').trimEnd().split('\n');
    expect(lines).toEqual([
      'nombre,email,estado,fecha_reserva,check_in',
      'Ana Pérez,ana@example.com,confirmada,2027-03-15T09:00:00.000Z,',
    ]);
  });

  it('escapa comas, comillas y saltos de línea', () => {
    const csv = buildBookingsCsv([
      {
        attendeeName: 'Pérez, Ana "La Jefa"',
        attendeeEmail: 'ana@example.com',
        status: 'cancelled',
        createdAt: new Date('2027-03-15T09:00:00.000Z'),
        checkedInAt: new Date('2027-03-15T10:00:00.000Z'),
      },
    ]);

    const row = csv.replace('\uFEFF', '').split('\n').slice(1).join('\n').trimEnd();
    expect(row).toBe(
      '"Pérez, Ana ""La Jefa""",ana@example.com,cancelada,2027-03-15T09:00:00.000Z,2027-03-15T10:00:00.000Z',
    );
  });

  it('neutraliza fórmulas que empiezan con = + - @', () => {
    const rows = ['=SUM(A1:A2)', '+1+1', '-2', '@cmd'].map((name, index) => ({
      attendeeName: name,
      attendeeEmail: `u${index}@example.com`,
      status: 'confirmed' as const,
      createdAt: new Date('2027-03-15T09:00:00.000Z'),
      checkedInAt: null,
    }));

    const lines = buildBookingsCsv(rows).replace('\uFEFF', '').trimEnd().split('\n').slice(1);
    expect(lines[0].startsWith("'=SUM(A1:A2),")).toBe(true);
    expect(lines[1].startsWith("'+1+1,")).toBe(true);
    expect(lines[2].startsWith("'-2,")).toBe(true);
    expect(lines[3].startsWith("'@cmd,")).toBe(true);
  });

  it('sin filas devuelve solo la cabecera', () => {
    expect(buildBookingsCsv([])).toBe('\uFEFFnombre,email,estado,fecha_reserva,check_in\n');
  });
});
