import { describe, expect, it } from 'vitest';

import { slugify, slugifyWithSuffix } from './slug';

describe('slugify', () => {
  it('pasa a minúsculas y separa con guiones', () => {
    expect(slugify('React Conf 2026')).toBe('react-conf-2026');
  });

  it('quita acentos', () => {
    expect(slugify('Café y Programación')).toBe('cafe-y-programacion');
  });

  it('colapsa símbolos y recorta guiones de los extremos', () => {
    expect(slugify('  ¡Hola,  Mundo!!!  ')).toBe('hola-mundo');
  });

  it('recorta a 80 caracteres', () => {
    expect(slugify('a'.repeat(120)).length).toBe(80);
  });

  it('devuelve vacío si no queda nada utilizable', () => {
    expect(slugify('!!!')).toBe('');
  });
});

describe('slugifyWithSuffix', () => {
  it('no agrega sufijo en el primer intento', () => {
    expect(slugifyWithSuffix('React Conf', 1)).toBe('react-conf');
  });

  it('agrega el número a partir del segundo intento', () => {
    expect(slugifyWithSuffix('React Conf', 2)).toBe('react-conf-2');
  });
});
