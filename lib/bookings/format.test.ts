import { describe, expect, it } from 'vitest';

import { formatBookingsDeletionWarning } from './format';

describe('formatBookingsDeletionWarning', () => {
  it('devuelve null cuando no hay reservas asociadas', () => {
    expect(formatBookingsDeletionWarning(0)).toBeNull();
    expect(formatBookingsDeletionWarning(-2)).toBeNull();
  });

  it('concuerda singular y plural', () => {
    expect(formatBookingsDeletionWarning(1)).toBe('También se eliminará 1 reserva asociada.');
    expect(formatBookingsDeletionWarning(3)).toBe('También se eliminarán 3 reservas asociadas.');
  });
});
