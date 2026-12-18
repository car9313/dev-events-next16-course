import { describe, expect, it } from 'vitest';

import { getCheckInAvailability, getCheckInWindow } from './window';

const STARTS_AT = new Date('2026-12-18T10:00:00.000Z');
const ENDS_AT = new Date('2026-12-18T12:00:00.000Z');

describe('ventana de check-in (decisión 1A)', () => {
  it('sin endsAt abre en startsAt y cierra al final del día UTC', () => {
    expect(getCheckInWindow(STARTS_AT, null)).toEqual({
      opensAt: STARTS_AT,
      closesAt: new Date('2026-12-18T23:59:59.999Z'),
    });
  });

  it('con endsAt la ventana termina en endsAt aunque cruce la medianoche', () => {
    const endsAt = new Date('2026-12-19T02:00:00.000Z');
    expect(getCheckInWindow(STARTS_AT, endsAt)).toEqual({ opensAt: STARTS_AT, closesAt: endsAt });
    expect(getCheckInAvailability(STARTS_AT, endsAt, new Date('2026-12-19T01:59:59.999Z'))).toBe(
      'open',
    );
    expect(getCheckInAvailability(STARTS_AT, endsAt, new Date('2026-12-19T02:00:00.001Z'))).toBe(
      'closed',
    );
  });

  it('no permite antes de empezar y sí en el instante exacto de inicio', () => {
    expect(
      getCheckInAvailability(STARTS_AT, ENDS_AT, new Date('2026-12-18T09:59:59.999Z')),
    ).toBe('not_started');
    expect(getCheckInAvailability(STARTS_AT, ENDS_AT, STARTS_AT)).toBe('open');
  });

  it('cierra después de endsAt (borde inclusive)', () => {
    expect(getCheckInAvailability(STARTS_AT, ENDS_AT, ENDS_AT)).toBe('open');
    expect(getCheckInAvailability(STARTS_AT, ENDS_AT, new Date(ENDS_AT.getTime() + 1))).toBe(
      'closed',
    );
  });

  it('sin endsAt sigue abierto al final del día UTC y cierra al día siguiente', () => {
    expect(
      getCheckInAvailability(STARTS_AT, null, new Date('2026-12-18T23:59:59.999Z')),
    ).toBe('open');
    expect(
      getCheckInAvailability(STARTS_AT, null, new Date('2026-12-19T00:00:00.000Z')),
    ).toBe('closed');
  });
});
