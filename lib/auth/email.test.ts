import { describe, expect, it } from 'vitest';

import { normalizeEmail } from './email';

describe('normalizeEmail', () => {
  it('quita espacios y pasa a minúsculas', () => {
    expect(normalizeEmail('  Ana.Perez@Example.COM ')).toBe('ana.perez@example.com');
  });

  it('deja intacto un email ya normalizado', () => {
    expect(normalizeEmail('ana@example.com')).toBe('ana@example.com');
  });
});
