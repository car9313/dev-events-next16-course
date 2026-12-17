import { describe, expect, it } from 'vitest';

import {
  formatEventDate,
  formatEventDateInput,
  formatEventTime,
  formatEventTimeInput,
  formatEventTimeRange,
  isEventPast,
} from './datetime';

describe('formatEventDate', () => {
  it('formatea en español y en UTC', () => {
    expect(formatEventDate(new Date('2026-03-15T09:00:00Z'))).toBe('15 de marzo de 2026');
  });

  it('no se corre de día cuando la hora local es anterior a UTC', () => {
    // 23:30 UTC del 31 de diciembre: en UTC-3 ya sería el día siguiente.
    expect(formatEventDate(new Date('2026-12-31T23:30:00Z'))).toBe('31 de diciembre de 2026');
  });

  it('devuelve vacío sin fecha', () => {
    expect(formatEventDate(null)).toBe('');
    expect(formatEventDate(undefined)).toBe('');
  });
});

describe('formatEventTime', () => {
  it('usa dos dígitos', () => {
    expect(formatEventTime(new Date('2026-03-15T09:05:00Z'))).toBe('09:05');
  });

  it('devuelve vacío sin fecha', () => {
    expect(formatEventTime(null)).toBe('');
  });
});

describe('formatEventTimeRange', () => {
  it('muestra el rango completo cuando hay fin', () => {
    expect(
      formatEventTimeRange(new Date('2026-03-15T09:00:00Z'), new Date('2026-03-15T18:00:00Z')),
    ).toBe('09:00 – 18:00');
  });

  it('muestra solo el inicio cuando no hay fin', () => {
    expect(formatEventTimeRange(new Date('2026-03-15T09:00:00Z'), null)).toBe('09:00');
  });

  it('devuelve vacío sin inicio, aunque haya fin', () => {
    expect(formatEventTimeRange(null, new Date('2026-03-15T18:00:00Z'))).toBe('');
  });
});

describe('valores para inputs de fecha y hora (UTC)', () => {
  it('formatea una fecha para <input type="date"> sin corrimiento de huso', () => {
    expect(formatEventDateInput(new Date('2026-03-15T23:30:00Z'))).toBe('2026-03-15');
    expect(formatEventDateInput(null)).toBe('');
  });

  it('formatea una hora para <input type="time"> en UTC', () => {
    expect(formatEventTimeInput(new Date('2026-03-15T09:05:00Z'))).toBe('09:05');
    expect(formatEventTimeInput(null)).toBe('');
  });
});

describe('isEventPast', () => {
  const now = Date.parse('2026-06-01T00:00:00Z');

  it('es true para una fecha anterior y false para una futura', () => {
    expect(isEventPast(new Date('2026-05-31T23:59:59Z'), now)).toBe(true);
    expect(isEventPast(new Date('2026-06-01T00:00:01Z'), now)).toBe(false);
  });

  it('es false sin fecha', () => {
    expect(isEventPast(null, now)).toBe(false);
  });
});
