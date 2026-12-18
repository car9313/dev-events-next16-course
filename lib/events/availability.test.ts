import { describe, expect, it } from 'vitest';

import { getAvailabilityBadge } from './availability';

describe('getAvailabilityBadge', () => {
  it('sin cupo definido no muestra aviso', () => {
    expect(getAvailabilityBadge(0, null)).toBeNull();
    expect(getAvailabilityBadge(50, null)).toBeNull();
  });

  it('muestra Cupo completo cuando no quedan lugares', () => {
    expect(getAvailabilityBadge(5, 5)).toEqual({ label: 'Cupo completo', tone: 'full' });
    expect(getAvailabilityBadge(7, 5)).toEqual({ label: 'Cupo completo', tone: 'full' });
  });

  it('muestra Últimos lugares cuando quedan 3 o menos plazas', () => {
    expect(getAvailabilityBadge(7, 10)).toEqual({ label: 'Últimos lugares', tone: 'low' });
    expect(getAvailabilityBadge(1, 2)).toEqual({ label: 'Últimos lugares', tone: 'low' });
  });

  it('muestra Últimos lugares cuando queda 10% o menos del cupo', () => {
    expect(getAvailabilityBadge(90, 100)).toEqual({ label: 'Últimos lugares', tone: 'low' });
    expect(getAvailabilityBadge(89, 100)).toBeNull();
  });

  it('no muestra aviso con disponibilidad holgada', () => {
    expect(getAvailabilityBadge(0, 100)).toBeNull();
    expect(getAvailabilityBadge(6, 10)).toBeNull();
  });
});
